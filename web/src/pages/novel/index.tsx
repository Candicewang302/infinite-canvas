import { BrowserStudio } from "./browser-studio";
import { CloudStudio } from "./cloud-studio";
import { analyzeChapter } from "@/services/api/studio";
import { useEffect, useRef, useState } from "react";
import { App, Button, Input, Modal } from "antd";
import { BookOpen, FilePenLine } from "lucide-react";
import localforage from "localforage";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { buildGenerationConfig } from "@/lib/canvas/canvas-generation-helpers";
import { createCanvasNode } from "@/lib/canvas/canvas-node-factory";
import { requestImageQuestion } from "@/services/api/image";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import { CanvasNodeType } from "@/types/canvas";
import { getOriginalNovelPage } from "./original-navigation";

const stages = [
    { key: "plan", label: "改编大纲", instruction: "输出项目档案与分场大纲。列出改编范围、类型、目标受众、核心冲突、人物目标和场次。短视频项目附平台节奏档案，写明前三秒任务、留白的叙事功能与结尾钩子。标注暂定信息。" },
    { key: "script", label: "剧本", instruction: "继承用户确认的大纲和平台节奏。输出完整可编辑剧本，逐场写明场次、内外景、时间、地点、出场人物、可见动作和对白。保留小说人物与关键情节。改稿时仅采纳用户明确指定的意见，输出修改后的完整剧本。" },
    { key: "review", label: "剧本会诊", instruction: "诊断最新剧本，按优先级列出问题、对应场次与修改建议，不改写正文。" },
    { key: "dialogue", label: "台词精修", instruction: "提出可逐句采纳的对白精修建议，列出原句、建议及按角色区分的语气，不改变故事情节。" },
    { key: "assets", label: "项目资产", instruction: "从确认剧本提取角色、场景、道具，编制资产编号，注明参考图用途与待补素材。" },
    { key: "shots", label: "分镜", instruction: "用确认剧本及资产拆解可执行镜头，写明时长、构图、动作、对白、光影、焦点、运镜、首帧与衔接。保留剧本台词。" },
] as const;

type Stage = (typeof stages)[number]["key"];
type Chapter = { chapterId: string; title: string; source: string };
type Project = { chapterId?: string; title: string; source: string; premise?: string; novelOutline?: string; outputs: Partial<Record<Stage, string>>; confirmed: boolean };
const emptyProject: Project = { title: "", source: "", outputs: {}, confirmed: false };
const storage = localforage.createInstance({ name: "infinite-canvas", storeName: "novel_adaptation" });

export default function NovelPage() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const [search] = useSearchParams();
    const requestedView = search.get("view");
    const storageKey = search.get("chapter") ? "chapter:" + search.get("chapter") : "project";
    const originalPage = requestedView === "adaptation" ? null : getOriginalNovelPage(requestedView ?? "/");
    const config = useEffectiveConfig();
    const iframe = useRef<HTMLIFrameElement>(null);
    const [chapter, setChapter] = useState<Chapter | null>(null);
    const [chapterProgress, setChapterProgress] = useState("");
    const [license,setLicense] = useState("");
    const [report,setReport] = useState("");
    const browserStudio = !getOriginalNovelPage("/") && requestedView !== "adaptation";
    function selectChapter(value:Chapter) {
        setReport("");
        setChapter(value);
    }
    async function analyze() {
        if(!chapter || busy)return;
        setBusy(true);
        setChapterProgress("正在分析章节");
        try { setReport(await analyzeChapter(chapter.source)); }
        catch(error){ message.error(error instanceof Error ? error.message : "分析失败"); }
        finally {setBusy(false);setChapterProgress("");}
    }
    const originalOrigin = originalPage ? new URL(originalPage.url).origin : "";

    useEffect(() => {
        if (!originalOrigin) return;
        const receiveChapter = (event: MessageEvent) => {
            if (event.origin !== originalOrigin || event.source !== iframe.current?.contentWindow) return;
            const data = event.data;
            if (data?.type !== "ideal:adapt-chapter" || typeof data.chapterId !== "string"
                || typeof data.title !== "string" || typeof data.source !== "string" || !data.source.trim()) return;
            selectChapter({ chapterId: data.chapterId, title: data.title, source: data.source });
        };
        window.addEventListener("message", receiveChapter);
        return () => window.removeEventListener("message", receiveChapter);
    }, [originalOrigin]);
    const [project, setProject] = useState(emptyProject);
    const [active, setActive] = useState<Stage>("plan");
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState("");
    const hydrated = useCanvasStore((state) => state.hydrated);
    const stage = stages.find((item) => item.key === active)!;

    useEffect(() => {
        let mounted = true;
        setReady(false);
        storage.getItem<Project>(storageKey).then((saved) => {
            if (!mounted) return;
            setProject(saved ?? emptyProject);
            if (saved?.chapterId && saved.outputs.script) setActive("script");
            setReady(true);
        }).catch(() => { if (mounted) message.error("无法读取本地小说项目。"); });
        return () => { mounted = false; };
    }, [message, storageKey]);

    const save = async (next: Project) => {
        try {
            await storage.setItem(storageKey, next);
            setProject(next);
            return true;
        } catch {
            message.error("保存失败，请检查浏览器存储。");
            return false;
        }
    };

    const edit = (key: Stage, value: string) => {
        setProject((current) => ({
            ...current,
            outputs: { ...current.outputs, ...(key === "plan" || key === "script" ? { assets: undefined, shots: undefined } : key === "assets" ? { shots: undefined } : {}), [key]: value },
            confirmed: key === "plan" || key === "script" ? false : current.confirmed,
        }));
    };

    const generate = async (action: "adapt" | "outline" | "chapter" | "revise") => {
        const textConfig = buildGenerationConfig(config, undefined, "text");
        const settings = useConfigStore.getState();
        if (!settings.isAiConfigReady(textConfig, textConfig.model)) {
            settings.openConfigDialog(true);
            message.warning("请先配置文字模型。");
            return;
        }
        setBusy(true);
        try {
            const novelWriting = action === "outline" || action === "chapter";
            const task = action === "outline"
                ? "根据故事灵感建立可逐章执行的小说大纲，列出题材、人物、世界规则、主线冲突、各章节事件与伏笔。明确标注暂定设定。"
                : action === "chapter"
                    ? "结合小说大纲、已有正文末尾和用户灵感，自动判定接下来的未写情节，只写下一章完整中文小说正文。首行写章节标题，从上文断点继续，保留人物设定和叙事视角，避免重复已写内容。"
                    : stage.instruction;
            const input = novelWriting
                ? { task, title: project.title, premise: project.premise, novelOutline: project.novelOutline, recentProse: project.source.slice(-16000) }
                : { task, title: project.title, source: project.source, plan: project.outputs.plan, script: project.outputs.script, revision: action === "revise" ? revision.trim() : undefined, assets: active === "shots" ? project.outputs.assets : undefined };
            const output = await requestImageQuestion(textConfig, [
                { role: "system", content: novelWriting ? "你是 Ideal 中文小说写作助手。把用户提供的素材作为创作背景，按当前任务输出，不附加操作说明。" : "你是 Ideal 中文剧本创作助手。以用户提供的稿件为创作材料，按当前阶段要求输出中文正文。" },
                { role: "user", content: JSON.stringify(input) },
            ], () => undefined);
            if (!output.trim()) throw new Error("文字模型没有返回内容，请重试。");
            if (action === "outline") {
                await save({ ...project, novelOutline: output });
            } else if (action === "chapter") {
                await save({ ...project, source: [project.source.trimEnd(), output.trim()].filter(Boolean).join("\n\n"), outputs: { ...project.outputs, assets: undefined, shots: undefined }, confirmed: false });
            } else if (await save({
                ...project,
                outputs: { ...project.outputs, ...(active === "plan" || active === "script" ? { assets: undefined, shots: undefined } : active === "assets" ? { shots: undefined } : {}), [active]: output },
                confirmed: active === "script" || active === "plan" ? false : project.confirmed,
            }) && action === "revise") {
                setRevision("");
            }
        } catch (error) {
            message.error(error instanceof Error ? error.message : "生成失败，请重试。");
        } finally {
            setBusy(false);
        }
    };

    const adaptChapter = async () => {
        if (!chapter || !ready || busy) return;
        const textConfig = buildGenerationConfig(config, undefined, "text");
        const settings = useConfigStore.getState();
        if (!settings.isAiConfigReady(textConfig, textConfig.model)) {
            settings.openConfigDialog(true);
            message.warning("请先配置文字模型，再生成剧本。");
            return;
        }
        setBusy(true);
        try {
            const write = async (instruction: string, plan?: string) => {
                const output = await requestImageQuestion(textConfig, [
                    { role: "system", content: instruction },
                    { role: "user", content: JSON.stringify({ ...chapter, plan, analysis: report || undefined }) },
                ], () => undefined);
                if (!output.trim()) throw new Error("文字模型未返回内容。");
                return output;
            };
            setChapterProgress("正在整理改编大纲");
            const plan = await write(stages[0].instruction + " 按剧本创作工作室的项目开发流程改编单章，明确保留的原文情节、改编范围和每场的叙事功能。");
            setChapterProgress("正在编写剧本");
            const script = await write(stages[1].instruction + " 按分场顺序写出可拍摄的中文剧本，区分动作与对白，保留人物动机与因果关系。只输出剧本正文。", plan);
            const key = "chapter:" + chapter.chapterId;
            const previous = await storage.getItem<Project>(key);
            if (previous) await storage.setItem(key + ":previous", previous);
            await storage.setItem(key, { ...chapter, outputs: { plan, script }, confirmed: false });
            setActive("script");
            setChapter(null);
            navigate("/novel?" + new URLSearchParams({ view: "adaptation", chapter: chapter.chapterId }));
        } catch (error) {
            message.error(error instanceof Error ? error.message : "章节改编失败，请重试。");
        } finally {
            setBusy(false);
            setChapterProgress("");
        }
    };

    const openCanvas = async () => {
        if (!hydrated || !project.confirmed || !project.outputs.shots?.trim()) return;
        if (!await save(project)) return;
        const store = useCanvasStore.getState();
        const id = store.createProject(project.title.trim() || "小说分镜");
        const node = createCanvasNode(CanvasNodeType.Text, { x: 360, y: 220 }, { content: project.outputs.shots });
        store.updateProject(id, { nodes: [{ ...node, title: "剧本分镜" }] });
        navigate(`/canvas/${id}`);
    };

    const needsScript = active === "review" || active === "dialogue";
    const needsConfirmation = active === "assets" || active === "shots";
    const canGenerate = ready && !busy && Boolean(project.source.trim())
        && (active !== "script" || Boolean(project.outputs.plan?.trim()))
        && (!needsScript || Boolean(project.outputs.script?.trim()))
        && (!needsConfirmation || project.confirmed)
        && (active !== "shots" || Boolean(project.outputs.assets?.trim()));

    return (
        <section className="flex h-full min-h-0 flex-col bg-background">
            <div className="flex max-h-[50vh] shrink-0 flex-wrap items-start gap-3 overflow-auto border-b border-border px-3 py-2 sm:px-6">
                <nav aria-label="小说工作区" className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm font-medium">
                    <Link to="/novel" aria-current={(originalPage || browserStudio) ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 ${(originalPage || browserStudio) ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground"}`}><BookOpen aria-hidden="true" className="size-4" />小说工作台</Link>
                    <Link to="/novel?view=adaptation" aria-current={!(originalPage || browserStudio) ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 ${!(originalPage || browserStudio) ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground"}`}><FilePenLine aria-hidden="true" className="size-4" />剧本改编</Link>
                </nav>
                <CloudStudio active={Boolean(license)} onChange={setLicense} />
            </div>
            <Modal title="转成剧本" open={Boolean(chapter)} onCancel={() => setChapter(null)}
                onOk={() => void adaptChapter()} okText="生成剧本" cancelText={busy ? "生成中" : "取消"}
                confirmLoading={busy} cancelButtonProps={{ disabled: busy }} closable={!busy} maskClosable={!busy} keyboard={!busy}>
                <p>来源章节：{chapter?.title}</p>
                <p>编剧方案：剧本创作工作室</p>
                {license && <div className="my-3 rounded-lg bg-muted p-3">
                    <button disabled={busy} className="text-sky-300" onClick={()=>void analyze()}>发送章节到云端 · 五维分析</button>
                    {report && <p className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap">{report}</p>}
                    <p className="mt-2 text-xs text-muted-foreground">生成时将正文和已有分析交给你配置的文字模型，可能产生费用。</p>
                </div>}
                {chapterProgress && <p role="status">{chapterProgress}</p>}
            </Modal>
            {browserStudio ? <BrowserStudio view={requestedView ?? "/"} onAdapt={selectChapter}/> : originalPage ? (
                <iframe ref={iframe} title={originalPage.title} src={originalPage.url} className="min-h-0 w-full flex-1 border-0 bg-card" />
            ) : (
        <main className="min-h-0 flex-1 overflow-auto bg-muted/25 px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-6xl">
                <h1 className="text-2xl font-semibold tracking-tight">剧本改编</h1>
                {!getOriginalNovelPage("/") && <p className="mt-2 text-sm text-muted-foreground">浏览器版 · 在这里导入正文或使用文字模型写作。</p>}
                {project.chapterId && <p className="mt-2 text-sm text-muted-foreground">来源章节：{project.title}</p>}
                <p className="mt-2 text-sm text-muted-foreground">从灵感写小说，或导入已有正文。改编并确认剧本后，再做资产和分镜。</p>
                <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                    <section className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="font-semibold">小说原文</h2>
                            <label className="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm">
                                导入 TXT
                                <input type="file" accept=".txt,text/plain" disabled={!ready || busy} className="sr-only" onChange={async (event) => {
                                    const input = event.currentTarget;
                                    const file = input.files?.[0];
                                    input.value = "";
                                    if (!file) return;
                                    try {
                                        const source = await file.text();
                                        setProject({ ...emptyProject, title: file.name.replace(/\.txt$/i, ""), source });
                                    } catch {
                                        message.error("无法读取 TXT 文件。");
                                    }
                                }} />
                            </label>
                        </div>
                        <Input aria-label="作品名称" placeholder="作品名称" value={project.title} disabled={!ready || busy} onChange={(event) => setProject({ ...project, title: event.target.value })} />
                        <Input.TextArea aria-label="故事灵感" rows={2} placeholder="输入故事灵感、题材或人物设定" value={project.premise || ""} disabled={!ready || busy} onChange={(event) => setProject({ ...project, premise: event.target.value })} />
                        <div className="flex flex-wrap gap-2">
                            <Button disabled={!ready || busy || !project.premise?.trim()} onClick={() => void generate("outline")}>AI 生成小说大纲</Button>
                            <Button type="primary" disabled={!ready || busy || !project.novelOutline?.trim()} onClick={() => void generate("chapter")}>{project.source.trim() ? "AI 续写下一章" : "AI 写第一章"}</Button>
                        </div>
                        <Input.TextArea aria-label="小说大纲" rows={4} placeholder="生成或粘贴小说大纲，确认后开始写第一章" value={project.novelOutline || ""} disabled={!ready || busy} onChange={(event) => setProject({ ...project, novelOutline: event.target.value })} />
                        <Input.TextArea aria-label="小说原文" rows={18} placeholder="粘贴原文章节或选段" value={project.source} disabled={!ready || busy} onChange={(event) => setProject({ ...project, source: event.target.value, outputs: { ...project.outputs, assets: undefined, shots: undefined }, confirmed: false })} />
                    </section>
                    <section className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
                        <nav aria-label="改编阶段" className="mb-4 flex flex-wrap gap-2 border-b border-border pb-4">
                            {stages.map((item) => <Button key={item.key} type={active === item.key ? "primary" : "default"} disabled={busy} onClick={() => setActive(item.key)}>{item.label}</Button>)}
                        </nav>
                        <Input.TextArea aria-label={stage.label} rows={18} value={project.outputs[active] || ""} disabled={!ready || busy} placeholder={stage.instruction} onChange={(event) => edit(active, event.target.value)} />
                        <div className="mt-4 flex flex-wrap gap-2">
                            <Button disabled={!ready || busy || !project.source.trim()} onClick={()=>selectChapter({chapterId:project.chapterId || crypto.randomUUID(),title:project.title||"未命名章节",source:project.source})}>转成剧本</Button>
                            <Button type="primary" loading={busy} disabled={!canGenerate} onClick={() => void generate("adapt")}>生成{stage.label}</Button>
                            <Button disabled={!ready || busy} onClick={async () => { if (await save(project)) message.success("已保存到本机"); }}>保存</Button>
                            {active === "script" && <Button disabled={!ready || busy || !project.outputs.script?.trim() || project.confirmed} onClick={() => void save({ ...project, confirmed: true })}>{project.confirmed ? "剧本已确认" : "确认剧本"}</Button>}
                            {active === "shots" && <Button disabled={!hydrated || busy || !project.confirmed || !project.outputs.shots?.trim()} onClick={() => void openCanvas()}>送入新画布</Button>}
                        </div>
                        {active === "script" && Boolean(project.outputs.script?.trim()) && (
                            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
                                <Input.TextArea aria-label="采纳的改稿意见" rows={2} placeholder="从会诊或台词精修中选取意见，粘贴到这里" value={revision} disabled={busy} onChange={(event) => setRevision(event.target.value)} />
                                <Button className="self-start" disabled={!ready || busy || !revision.trim()} onClick={() => void generate("revise")}>按采纳意见改稿</Button>
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </main>
            )}
        </section>
    );
}

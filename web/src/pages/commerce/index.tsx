import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowUpRight, BookImage, History, Languages, ListChecks, Boxes, Clapperboard, Copy, Film, Folder, Images, Layers, MessageSquare, Package, Settings2, Sparkles, Users, Video } from "lucide-react";
import { buildGenerationConfig } from "@/lib/canvas/canvas-generation-helpers";
import { requestImageQuestion } from "@/services/api/image";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";

const groups = [
    ["策划", [["brief", "带货脚本", Sparkles]]],
    ["电商图片 · MxPage", [
        ["projects/new", "主图与详情页", BookImage], ["batch-create", "批量出图", Layers],
        ["translate", "图片翻译", Languages], ["xiaohongshu", "小红书图文", Images],
        ["history", "图片历史", History], ["tasks", "出图任务", ListChecks], ["settings/providers", "图片模型配置", Settings2],
    ]],
    ["商品与视频 · ClipForge", [
        ["start", "商品成片", Clapperboard], ["products", "商品库", Package], ["presenters", "出镜人物", Users],
        ["media-lab", "素材实验室", Images], ["batch", "批量制作", Layers], ["projects", "视频项目", Folder], ["settings", "模型设置", Settings2],
    ]],
    ["广告 · Atlas", [
        ["marketing-studio", "真人种草", Video], ["ad-reference", "参考广告改编", Film],
        ["drama-studio", "剧情广告", Boxes], ["ad-skit", "双人短剧", MessageSquare],
    ]],
] as const;

export default function CommercePage() {
    const [params, setParams] = useSearchParams();
    const active = params.get("tool") || "brief";
    const tools = groups.flatMap(([group, items]) => [...items].map(([id, label, Icon]) => ({ group, id, label, Icon })));
    const selected = tools.find(t => t.id === active) ?? tools[0];
    const atlas = selected.group.endsWith("Atlas");
    const local = ["127.0.0.1", "localhost"].includes(window.location.hostname);
    const imageStudio = selected.group.endsWith("MxPage");
    const url = "http://127.0.0.1:" + (imageStudio ? 3213 : atlas ? 3212 : 3211) + "/" + selected.id;
    const config = useEffectiveConfig();
    const [brief, setBrief] = useState("");
    const [script, setScript] = useState("");
    const [status, setStatus] = useState("");
    const [busy, setBusy] = useState(false);
    async function generate() {
        const settings = useConfigStore.getState();
        const model = buildGenerationConfig(config, undefined, "text");
        if (!settings.isAiConfigReady(model, model.model)) {
            settings.openConfigDialog(true);
            setStatus("请先在 Ideal 配置文字模型。");
            return;
        }
        setBusy(true);
        setStatus("正在编写脚本…");
        try {
            const result = await requestImageQuestion(model, [
                { role: "system", content: "你是电商广告编导。严格依据用户提供的商品事实写中文短视频脚本。列出受众、核心卖点、前三秒开场和逐镜时长、画面、运镜、口播、字幕与结尾行动提示。不要虚构功效、价格、评价或使用经历。缺失事实标注待确认。" },
                { role: "user", content: brief },
            ], () => undefined);
            if (!result.trim()) throw new Error("模型未返回脚本。");
            setScript(result);
            setStatus("脚本已生成，可编辑后复制到商品成片。");
        } catch (e) {
            setStatus(e instanceof Error ? e.message : "生成失败，请检查模型配置。");
        } finally { setBusy(false); }
    }
    return <div className="flex h-full bg-[#0f172a] text-slate-100">
        <aside className="w-36 shrink-0 overflow-y-auto border-r border-slate-700 bg-[#131d31] p-2 sm:w-56 sm:p-4">
            <h1 className="px-2 py-3 font-semibold">电商创作台</h1>
            {groups.map(([group]) => <section key={group} className="mt-4">
                <h2 className="mb-2 px-2 text-xs text-slate-400">{group}</h2>
                {tools.filter(t => t.group === group).map(({id, label, Icon}) =>
                    <button type="button" key={id} aria-current={id === selected.id ? "page" : undefined}
                        onClick={() => setParams({tool:id})}
                        className="mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm text-slate-300 hover:bg-slate-800 aria-[current=page]:bg-[#263752] aria-[current=page]:text-sky-200">
                        <Icon size={17}/>{label}
                    </button>)}
            </section>)}
        </aside>
        {selected.id === "brief" ? <main className="min-w-0 flex-1 overflow-auto p-4 md:p-9">
            <div className="mx-auto max-w-4xl space-y-5">
                <div className="text-sm text-sky-300">Ideal / 电商创作台</div>
                <h2 className="text-2xl font-semibold">带货脚本</h2>
                <p className="text-sm leading-6 text-slate-400">已有商品图片？直接进入「商品成片」。也可以先用 Ideal 的文字模型规划分镜。</p>
                <label className="block text-sm">商品与拍摄要求
                    <textarea className="mt-3 block min-h-36 w-full rounded-xl border border-slate-700 bg-[#151f35] p-4 leading-6 outline-sky-500" value={brief} disabled={busy} onChange={e => setBrief(e.target.value)} placeholder="例如：通勤保温杯，单手开盖，适合地铁通勤。拍一条 15 秒竖屏视频，突出开盖动作。" />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                    <button className="rounded-lg bg-sky-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50" disabled={busy || !brief.trim()} onClick={generate}>生成分镜脚本</button>
                    <span role="status" className="text-sm text-slate-300">{status}</span>
                </div>
                <textarea aria-label="可编辑脚本" className="min-h-48 w-full rounded-xl border border-slate-700 bg-[#151f35] p-4 text-sm leading-7" value={script} disabled={busy} onChange={e => setScript(e.target.value)} placeholder="生成结果会显示在这里，也可以粘贴已有脚本。"/>
                <div className="flex flex-wrap gap-4 text-sm text-sky-200">
                    <button disabled={!script.trim()} className="flex items-center gap-2 disabled:opacity-40" onClick={async()=>{try{await navigator.clipboard.writeText(script);setStatus("已复制脚本。")}catch{setStatus("请选中脚本手动复制。")}}}><Copy size={16}/>复制脚本</button>
                    <button onClick={()=>setParams({tool:"start"})}>进入商品成片 →</button>
                </div>
                <p className="text-xs text-slate-400">草稿仅在当前页面保留。生成时会向所选模型发送输入内容，可能产生费用。各工具单独配置密钥。</p>
            </div>
        </main> : <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 p-3 text-sm">
                <strong>{selected.label}</strong>
                {local && <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sky-300">独立打开 <ArrowUpRight size={16}/></a>}
            </div>
            {atlas && <p className="px-4 py-2 text-xs text-slate-300">Atlas 本地预览 · 云端生成需要另行配置 Atlas Cloud 和相关服务。</p>}
            {local ? <iframe key={url} src={url} title={selected.label} className="min-h-0 w-full flex-1 border-0"/> : <p className="p-6">请从本机 Ideal 打开电商工具。</p>}
        </main>}
    </div>;
}

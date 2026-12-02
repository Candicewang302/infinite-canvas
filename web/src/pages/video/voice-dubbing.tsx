import { useEffect, useState } from "react";
import { Alert, Button, Modal, Select } from "antd";

export function VoiceDubbing() {
    const [open, setOpen] = useState(false);
    const [models, setModels] = useState<string[]>([]);
    const [model, setModel] = useState("");
    const [file, setFile] = useState<File>();
    const [audio, setAudio] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => () => { if (audio) URL.revokeObjectURL(audio); }, [audio]);

    async function load() {
        setOpen(true);
        setError("");
        try {
            const response = await fetch("/api/local-rvc/models");
            if (!response.ok) throw new Error();
            const voices: string[] = await response.json();
            setModels(voices);
            setModel((current) => voices.includes(current) ? current : voices[0] ?? "");
            if (!voices.length) setError("RVC 已连接，请先在服务端配置音色模型。");
        } catch {
            setModels([]);
            setModel("");
            setError("本地 RVC 服务未连接。");
        }
    }

    async function convert() {
        if (!file || !model || busy) return;
        setBusy(true);
        setError("");
        setAudio("");
        try {
            const response = await fetch("/api/local-rvc/convert", {
                method: "POST",
                headers: { "X-RVC-Model": encodeURIComponent(model) },
                body: file,
            });
            if (!response.ok || !response.headers.get("Content-Type")?.startsWith("audio/")) {
                throw new Error("转换失败，请检查本地 RVC 服务、音频和音色模型。");
            }
            setAudio(URL.createObjectURL(await response.blob()));
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "转换失败。");
        } finally {
            setBusy(false);
        }
    }

    return <>
        <Button onClick={() => void load()}>角色配音</Button>
        <Modal title="角色配音" open={open} onCancel={() => setOpen(false)} footer={null}>
            <div className="flex flex-col gap-4">
                <label>台词音频 <input type="file" accept="audio/*" disabled={busy} onChange={(event) => setFile(event.target.files?.[0])} /></label>
                <Select aria-label="角色音色" placeholder="选择角色音色" value={model || undefined}
                    options={models.map((voice) => ({ label: voice.replace(/\.pth$/, ""), value: voice }))} onChange={setModel} disabled={busy} />
                {error && <Alert type="warning" message={error} />}
                <Button type="primary" loading={busy} disabled={!file || !model} onClick={() => void convert()}>转换音色</Button>
                {audio && <><audio controls src={audio} className="w-full" /><a href={audio} download="角色配音.wav">下载音频</a></>}
            </div>
        </Modal>
    </>;
}

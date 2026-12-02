import { AudioLines, Mic } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { VoiceDubbing } from "@/pages/video/voice-dubbing";

export default function VoicePage() {
    const [search] = useSearchParams();
    const quick = search.get("view") === "dubbing";
    const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    const configuredUrl = import.meta.env.VITE_RVC_WEBUI_URL?.trim() || (local ? "http://127.0.0.1:7865" : "");
    let workspaceUrl: string | undefined;
    if (configuredUrl) {
        try {
            const url = new URL(configuredUrl);
            if (url.protocol === "http:" || url.protocol === "https:") {
                url.searchParams.set("__theme", "dark");
                workspaceUrl = url.href;
            }
        } catch {
            // An invalid deployment URL leaves the workspace unavailable.
        }
    }

    return (
        <section className="flex h-full min-h-0 flex-col bg-background text-foreground">
            <nav aria-label="声音工作区" className="flex flex-wrap gap-2 border-b border-border px-3 py-2 sm:px-6">
                <Link to="/voice" aria-current={!quick ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 ${!quick ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                    <AudioLines className="size-4" aria-hidden="true" />RVC 工作台
                </Link>
                <Link to="/voice?view=dubbing" aria-current={quick ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 ${quick ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                    <Mic className="size-4" aria-hidden="true" />角色配音
                </Link>
            </nav>
            {quick ? (
                <main className="p-6"><VoiceDubbing /></main>
            ) : workspaceUrl ? (
                <>
                    <p className="border-b border-border px-4 py-2 text-sm text-muted-foreground">
                        工作台空白或连接失败时，请启动 RVC WebUI。
                        <a className="ml-2 underline" href={workspaceUrl} target="_blank" rel="noreferrer">单独打开 RVC</a>
                    </p>
                    <iframe title="RVC 工作台" src={workspaceUrl} className="min-h-0 w-full flex-1 border-0 bg-card" />
                </>
            ) : (
                <p className="p-6 text-muted-foreground">此部署尚未配置 RVC 工作台地址。</p>
            )}
        </section>
    );
}

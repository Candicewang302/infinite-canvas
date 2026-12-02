import authenticate from "../middleware.js";

const referenceLimits = { image: 30, video: 10, audio: 10 };

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const auth = await authenticate(new Request("https://canvas.invalid", {
        headers: { authorization: req.headers.authorization || "" },
    }));
    if (auth.headers.get("x-middleware-next") !== "1") {
        return res.status(auth.status).json({ error: await auth.text() });
    }
    if (req.headers["x-canvas-request"] !== "seedance") {
        return res.status(403).json({ error: "请从画布提交视频任务。" });
    }

    const { ARK_API_KEY: key, ARK_API_MODE: mode } = process.env;
    if (!key) return res.status(503).json({ error: "服务端尚未配置火山方舟 API Key。" });
    const base = mode === "plan"
        ? "https://ark.cn-beijing.volces.com/api/plan/v3"
        : "https://ark.cn-beijing.volces.com/api/v3";
    const path = `${base}/contents/generations/tasks`;
    const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    try {
        if (req.method === "POST") {
            const version = req.body?.version ?? "2.5";
            if (version !== "2.0" && version !== "2.5") {
                return res.status(400).json({ error: "不支持的 Seedance 版本。" });
            }
            const model = (version === "2.0" ? process.env.ARK_SEEDANCE_20_MODEL : process.env.ARK_SEEDANCE_MODEL)?.trim();
            if (!model) return res.status(503).json({ error: `服务端尚未配置 Seedance ${version} 模型。` });
            const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
            if (!prompt || prompt.length > 4000) {
                return res.status(400).json({ error: "请输入 1 至 4000 字符的提示词。" });
            }
            const references = req.body?.references ?? [];
            if (!Array.isArray(references)) {
                return res.status(400).json({ error: "参考素材必须是数组。" });
            }
            if (version === "2.0" && references.length) {
                return res.status(400).json({ error: "当前接入的 Seedance 2.0 仅支持文生视频。" });
            }
            const content = [{ type: "text", text: prompt }];
            const counts = { image: 0, video: 0, audio: 0 };
            const allowedOrigin = process.env.ARK_REFERENCE_MEDIA_ORIGIN?.trim();
            for (const reference of references) {
                const kind = reference?.type;
                if (kind !== "image" && kind !== "video" && kind !== "audio") {
                    return res.status(400).json({ error: "参考素材类型必须是 image、video 或 audio。" });
                }
                if (++counts[kind] > referenceLimits[kind]) {
                    return res.status(400).json({ error: `参考素材类型 ${kind} 最多可提交 ${referenceLimits[kind]} 个。` });
                }
                const url = reference.url;
                if (!isReferenceUrlAllowed(url, allowedOrigin)) {
                    return res.status(400).json({ error: "参考素材必须使用方舟素材 ID，或已配置存储域名下的 HTTPS 地址。" });
                }
                const type = `${kind}_url`;
                content.push({ type, [type]: { url }, role: `reference_${kind}` });
            }
            const response = await fetch(path, {
                method: "POST",
                headers,
                body: JSON.stringify({ model, content, duration: 5, resolution: "720p" }),
                signal: AbortSignal.timeout(15000),
            });
            const task = await response.json();
            if (!response.ok || typeof task.id !== "string") return upstreamError(res, response);
            return res.status(200).json({ id: task.id });
        }

        if (req.method === "GET") {
            const id = req.query.id;
            if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
                return res.status(400).json({ error: "任务 ID 无效。" });
            }
            const response = await fetch(`${path}/${id}`, { headers, signal: AbortSignal.timeout(15000) });
            const task = await response.json();
            if (!response.ok) return upstreamError(res, response);
            if (task.status === "queued" || task.status === "running") return res.status(200).json({ status: "pending" });
            if (task.status === "succeeded" && task.content?.video_url?.startsWith("https://")) {
                return res.status(200).json({ status: "completed", result: { url: task.content.video_url, mimeType: "video/mp4" } });
            }
            return res.status(200).json({ status: "failed", error: `Seedance 任务未生成视频（${task.error?.code || task.status || "未知状态"}）。` });
        }

        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "请求方法不受支持。" });
    } catch {
        return res.status(502).json({ error: "无法连接火山方舟或读取响应，请稍后重试。" });
    }
}

function isReferenceUrlAllowed(value, allowedOrigin) {
    if (typeof value !== "string" || value.length > 4096) return false;
    if (/^asset:\/\/[a-zA-Z0-9_-]+$/.test(value)) return true;
    if (!allowedOrigin) return false;
    try {
        const url = new URL(value);
        return url.protocol === "https:" && url.origin === allowedOrigin && !url.username && !url.password && !url.hash;
    } catch {
        return false;
    }
}

function upstreamError(res, response) {
    return res.status(response.status === 429 ? 429 : 502).json({
        error: `火山方舟请求失败（HTTP ${response.status}），请检查模型权限、API 模式和额度。`,
    });
}

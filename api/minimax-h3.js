import authenticate from "../middleware.js";

const baseUrl = "https://api.minimax.cn/v2";

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const auth = await authenticate(new Request("https://canvas.invalid", {
        headers: { authorization: req.headers.authorization || "" },
    }));
    if (auth.headers.get("x-middleware-next") !== "1") {
        return res.status(auth.status).json({ error: await auth.text() });
    }
    if (req.headers["x-canvas-request"] !== "minimax-h3") {
        return res.status(403).json({ error: "请从画布提交视频任务。" });
    }
    const key = process.env.MINIMAX_CN_API_KEY?.trim();
    if (!key) return res.status(503).json({ error: "服务端尚未配置 MiniMax 国内站 API Key。" });

    const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    try {
        if (req.method === "POST") {
            const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
            if (!prompt || prompt.length > 4000) {
                return res.status(400).json({ error: "请输入 1 至 4000 字符的提示词。" });
            }
            const firstFrame = req.body.firstFrame;
            if (firstFrame !== undefined && !isFirstFrameDataUrl(firstFrame)) {
                return res.status(400).json({ error: "H3 首帧请使用不超过 3 MB 的 JPG 或 PNG 图片。" });
            }
            const ratio = firstFrame ? "adaptive" : req.body.ratio === "9:16" ? "9:16" : "16:9";
            const content = [{ type: "text", text: prompt }];
            if (firstFrame) {
                content.push({ type: "image_url", image_url: { url: firstFrame }, role: "first_frame" });
            }
            const response = await fetch(`${baseUrl}/video_generation`, {
                method: "POST",
                headers,
                signal: AbortSignal.timeout(15000),
                body: JSON.stringify({
                    model: "MiniMax-H3",
                    content,
                    duration: 5,
                    resolution: "768P",
                    ratio,
                    generate_audio: true,
                }),
            });
            const data = await response.json();
            if (!response.ok || data.base_resp?.status_code || typeof data.task_id !== "string" || !data.task_id) {
                return upstreamError(res, response, data);
            }
            return res.status(200).json({ id: data.task_id });
        }
        if (req.method === "GET") {
            const id = req.query.id;
            if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
                return res.status(400).json({ error: "任务 ID 无效。" });
            }
            const response = await fetch(`${baseUrl}/query/video_generation/${id}`, {
                headers,
                signal: AbortSignal.timeout(15000),
            });
            const data = await response.json();
            const task = data.task;
            if (!response.ok || data.base_resp?.status_code || !task?.status) return upstreamError(res, response, data);
            if (task.status === "succeeded") {
                const url = task.content?.url;
                return res.status(200).json(typeof url === "string" && url.startsWith("https://")
                    ? { status: "completed", result: { url, mimeType: "video/mp4" } }
                    : { status: "failed", error: "MiniMax 未返回可播放的视频。" });
            }
            if (["failed", "cancelled", "expired"].includes(task.status)) {
                return res.status(200).json({ status: "failed", error: `MiniMax H3 任务未完成（${task.status}）。` });
            }
            return res.status(200).json({ status: "pending" });
        }
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "请求方法不受支持。" });
    } catch {
        return res.status(502).json({ error: "无法连接 MiniMax 国内站或读取响应，请稍后重试。" });
    }
}

function isFirstFrameDataUrl(url) {
    if (typeof url !== "string" || url.length > 4 * 1024 * 1024 + 32) return false;
    const match = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
    return Boolean(match && match[1].length % 4 === 0 && Buffer.byteLength(match[1], "base64") <= 3 * 1024 * 1024);
}

function upstreamError(res, response, data) {
    const code = data.base_resp?.status_code || response.status;
    return res.status(response.status === 429 ? 429 : 502).json({
        error: `MiniMax H3 请求失败（${code}），请检查国内站密钥、模型权限和账户额度。`,
    });
}

// Menu labels and order follow the original novel workspace sidebar.
export const groups = [
    { title: "创作", items: [
        ["首页", "/"], ["创作向导", "/help"], ["热门题材雷达", "/market-radar"],
        ["小说列表", "/novels"], ["大纲", "/outlines"], ["短剧工作台", "/drama"],
        ["漫画工作台", "/comic"], ["创作中枢", "/creative-hub"], ["拆书", "/book-analysis"],
    ] },
    { title: "资产", items: [
        ["题材基底库", "/genres"], ["推进模式库", "/story-modes"], ["标题工坊", "/titles"],
        ["知识库", "/knowledge"], ["世界样本库", "/worlds"], ["写法引擎", "/style-engine"],
        ["反 AI 规则", "/anti-ai-rules"], ["基础角色库", "/base-characters"], ["视觉资源库", "/?visualAssets=1"],
    ] },
    { title: "系统", items: [
        ["运行记录", "/tasks"], ["导演跟进", "/auto-director/follow-ups"],
        ["提示词管理", "/prompt-workbench"], ["系统设置", "/settings"],
    ] },
] as const;

export function getOriginalNovelPage(path: string | null) {
    const local = !import.meta.env.VITE_BROWSER_STUDIO && ["127.0.0.1", "localhost"].includes(window.location.hostname);
    const upstream = import.meta.env.VITE_NOVEL_STUDIO_URL?.trim().replace(/\/+$/, "") || (local ? "http://127.0.0.1:5173" : "");
    const entry = groups.flatMap(({ items }) => [...items]).find(([, route]) => route === path);
    if (!upstream || !entry) return null;
    const url = new URL(upstream + entry[1], window.location.origin);
    if (local && ["127.0.0.1", "localhost"].includes(url.hostname)) {
        url.searchParams.set("idealLayoutPreview", "1");
        url.searchParams.set("idealTheme", "navy");
    }
    return { title: entry[0], url: url.toString() };
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, FileText, Home, Settings, Library, PencilLine, Plus } from "lucide-react";
import localforage from "localforage";
import { groups } from "./original-navigation";

type Chapter = {chapterId:string;title:string;source:string};
const db = localforage.createInstance({name:"ideal-browser-chapters"});
const blank = () => ({chapterId:crypto.randomUUID(),title:"",source:""});

export function BrowserStudio({view,onAdapt}:{view:string;onAdapt:(chapter:Chapter)=>void}){
    const [items,setItems]=useState<Chapter[]>([]);
    const [current,setCurrent]=useState(blank);
    const [status,setStatus]=useState("");
    const [ready,setReady]=useState(false);
    const page=groups.flatMap(g=>[...g.items]).find(i=>i[1]===view);
    const editor=view==="/" || view==="/novels";
    useEffect(()=>{
        db.iterate<Chapter,void>((entry)=>{setItems(rows=>rows.some(r=>r.chapterId===entry.chapterId)?rows:[...rows,entry]);})
            .then(()=>setReady(true)).catch(()=>setStatus("浏览器存储不可用，请检查权限"));
    },[]);
    async function save(adapt=false){
        if(!current.source.trim())return setStatus("请先填写章节正文");
        const row={...current,title:current.title.trim()||"未命名章节"};
        try{
            await db.setItem(row.chapterId,row);
            setItems(rows=>[row,...rows.filter(r=>r.chapterId!==row.chapterId)]);
            setCurrent(row);
            setStatus("已保存到当前浏览器");
            if(adapt)onAdapt(row);
        }catch{setStatus("保存失败，请先复制正文备份");}
    }
    function select(row:Chapter){
        const last=items.find(i=>i.chapterId===current.chapterId);
        if((current.source!==(last?.source??"") || current.title!==(last?.title??"")) && !window.confirm("放弃当前未保存的修改？"))return;
        setCurrent(row);setStatus("");
    }
    return <div className="flex min-h-0 flex-1">
        <aside aria-label="小说菜单" className="w-[35%] max-w-60 shrink-0 overflow-y-auto border-r border-border bg-card px-1 py-3 sm:px-3">
            {groups.map(({title,items:links})=><section key={title}>
                <h3 className="mb-1 mt-3 px-2 text-xs font-semibold text-muted-foreground">{title}</h3>
                {links.map(([name,path])=>{
                    const Icon=path==="/"?Home:path==="/novels"?BookOpen:title==="系统"?Settings:title==="资产"?Library:FileText;
                    return <Link key={path} aria-current={view===path?"page":undefined} to={"/novel?view="+encodeURIComponent(path)}
                        className="my-1 flex items-center gap-2 rounded-md border-l-4 border-transparent px-1 py-2 text-sm hover:bg-muted aria-[current=page]:border-sky-300 aria-[current=page]:bg-muted sm:px-3">
                        <Icon className="size-4 shrink-0"/>{name}
                    </Link>;
                })}
            </section>)}
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
            <div className="mx-auto max-w-4xl space-y-4">
                <div className="text-xs text-sky-300">Ideal 快捷创作 · 浏览器版</div>
                <h1 className="text-2xl font-semibold">{view==="/"?"开始第一本小说":page?.[0]}</h1>
                {editor?<><p className="text-sm text-muted-foreground">每章单独保存到当前浏览器。确认剧本后，再制作资产与分镜。</p>
                    <div className="flex flex-wrap gap-2">
                        <button className="flex items-center gap-1 rounded-md bg-muted px-3 py-2" onClick={()=>select(blank())}><Plus size={16}/>新建章节</button>
                        {items.map(row=><button key={row.chapterId} onClick={()=>select(row)} className="max-w-full truncate rounded-md border border-border px-3 py-2 hover:bg-muted">{row.title}</button>)}
                    </div>
                    <input aria-label="章节标题" placeholder="书名 · 章节标题" className="w-full rounded-lg border border-border bg-card p-3" value={current.title} onChange={e=>{setCurrent({...current,title:e.target.value});setStatus("未保存");}}/>
                    <textarea aria-label="章节正文" placeholder="在这里写作或粘贴章节正文…" className="min-h-52 w-full rounded-lg border border-border bg-card p-4 leading-7" value={current.source} onChange={e=>{setCurrent({...current,source:e.target.value});setStatus("未保存");}}/>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                        <button disabled={!ready} className="rounded-lg bg-muted px-4 py-2" onClick={()=>void save()}>保存章节</button>
                        <button disabled={!ready} className="flex items-center gap-2 rounded-lg bg-sky-300 px-4 py-2 font-semibold text-slate-950" onClick={()=>void save(true)}><PencilLine size={16}/>转成剧本</button>
                        <span role="status">{status}</span>
                    </div>
                </>:<><p className="text-muted-foreground">此功能需要原版小说工作台服务，当前站点尚未连接。已保存的浏览器章节可在小说列表打开。</p>
                    <Link className="inline-block text-sky-300" to="/novel?view=/novels">打开小说列表 →</Link></>}
                <Link className="inline-block text-sm text-sky-300" to="/novel?view=adaptation">AI 写作、导入 TXT 与剧本改编 →</Link>
            </div>
        </main>
    </div>;
}

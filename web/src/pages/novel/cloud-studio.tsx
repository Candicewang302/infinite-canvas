import { useState } from "react";
import { checkLicense, connectStudio, deviceCode } from "@/services/api/studio";

export function CloudStudio({active,onChange}:{active:boolean;onChange:(status:string)=>void}){
    const [open,setOpen]=useState(false);
    const [device,setDevice]=useState("");
    const [code,setCode]=useState("");
    const [info,setInfo]=useState("");
    const [busy,setBusy]=useState(false);
    async function verify(activate=false){
        setBusy(true);setInfo("正在连接…");onChange("");
        try{
            await connectStudio();
            setDevice(await deviceCode());
            const status=await checkLicense(activate?code.trim():undefined);
            setInfo(status||"MCP 已连接 · 等待激活");
            onChange(status);setCode("");
        }catch(error){setInfo(error instanceof Error?error.message:"连接失败");}
        finally{setBusy(false);}
    }
    return <div className="min-w-0 text-sm">
        <button disabled={busy} className="rounded-lg border border-border bg-card px-3 py-2 text-sky-300" onClick={()=>{setOpen(!open);if(!open&&!active)void verify();}}>
            云端编剧 {active?"· 已授权":"· 连接与授权"}
        </button>
        {open&&<div className="mt-2 space-y-2 rounded-lg border border-border bg-card p-3">
            <p role="status">{info}</p>
            {device&&!active&&<>
                <p>将设备码交给授权管理员。每份授权支持两个浏览器，清除网站数据会丢失绑定密钥。</p>
                <input readOnly aria-label="设备码" onFocus={e=>e.target.select()} value={device} className="w-full rounded bg-muted p-2"/>
                <input type="password" autoComplete="off" aria-label="授权码" placeholder="粘贴签发的授权码" className="w-full rounded bg-muted p-2" value={code} onChange={e=>setCode(e.target.value)}/>
                <button disabled={busy||!code.trim()} className="rounded bg-sky-300 px-3 py-1 text-slate-950 disabled:opacity-50" onClick={()=>void verify(true)}>激活授权</button>
            </>}
            {!active&&<button disabled={busy} className="ml-2 text-sky-300" onClick={()=>void verify()}>重新连接</button>}
            {active&&<p>进入「转成剧本」可选择五维分析，仅在你点击分析时向 Ideal 发送章节正文。</p>}
        </div>}
    </div>;
}

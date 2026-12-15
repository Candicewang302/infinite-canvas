import localforage from "localforage";

const db = localforage.createInstance({name:"ideal-studio"});
const encode = (data: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
async function loadKeys() {
    const stored = await db.getItem<CryptoKeyPair>("device");
    if (stored) return stored;
    const pair = await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},false,["sign","verify"]);
    return db.setItem("device",pair);
}
let keys: Promise<CryptoKeyPair> | undefined;
const device = () => keys ??= loadKeys();
export async function deviceCode() {
    return encode(await crypto.subtle.exportKey("raw",(await device()).publicKey));
}
async function rpc(method:string, params:object, code?:string) {
    const headers:Record<string,string> = {"Content-Type":"application/json","Accept":"application/json, text/event-stream"};
    if(code) {
        headers["x-ideal-license"] = code;
        headers["x-ideal-proof"] = encode(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},(await device()).privateKey,new TextEncoder().encode(JSON.stringify(params))));
    }
    const notification = method.startsWith("notifications/");
    const id = notification ? undefined : crypto.randomUUID();
    const response = await fetch("/api/studio",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id,method,params})});
    if(notification && response.status===202)return;
    if(!response.ok || !response.headers.get("content-type")?.includes("application/json"))throw Error("云端编剧服务不可用，请检查登录或服务配置");
    const data = await response.json();
    if(data.id!==id || data.jsonrpc!=="2.0")throw Error("编剧服务响应异常");
    if(data.error)throw Error(data.error.message);
    return data.result;
}
export async function connectStudio(){
    const info = await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"Ideal",version:"1"}});
    if(info?.serverInfo?.name!=="ideal-script")throw Error("未找到编剧引擎");
    await rpc("notifications/initialized",{});
    const list=await rpc("tools/list",{});
    if(!list.tools.some((t:{name:string})=>t.name==="analyze_chapter"))throw Error("未找到章节分析工具");
}
export async function checkLicense(code?:string):Promise<string> {
    const license=code ?? await db.getItem<string>("license");
    if(!license)return "";
    const status=await rpc("tools/call",{name:"check_license",arguments:{}},license);
    if(code)await db.setItem("license",code);
    return status.content[0].text;
}
export async function analyzeChapter(source:string):Promise<string> {
    const license=await db.getItem<string>("license");
    if(!license)throw Error("请先激活编剧授权");
    const report=await rpc("tools/call",{name:"analyze_chapter",arguments:{source}},license);
    return report.content[0].text;
}

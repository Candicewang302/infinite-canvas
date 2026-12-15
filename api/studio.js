import {verify} from "node:crypto";
import authenticate from "../middleware.js";

function authorize(req, params, agent=false) {
    try {
        const [payload, signature] = (agent ? req.headers.authorization.slice(7) : req.headers["x-ideal-license"]).split(".");
        const key = {key: Buffer.from(process.env.IDEAL_ISSUER_PUBLIC_KEY, "base64"), type:"spki", format:"der"};
        if (!verify(null, Buffer.from(payload), key, Buffer.from(signature,"base64url"))) return;
        const {device,slot,order} = JSON.parse(Buffer.from(payload,"base64url"));
        if ((process.env.IDEAL_REVOKED_ORDERS || "").split(",").includes(order)) return;
        if(agent)return device==="agent" ? slot : undefined;
        const point = Buffer.from(device,"base64url");
        const pub = {kty:"EC",crv:"P-256",x:point.subarray(1,33).toString("base64url"),y:point.subarray(33).toString("base64url")};
        if (verify("sha256",Buffer.from(JSON.stringify(params)),{key:pub,format:"jwk",dsaEncoding:"ieee-p1363"},Buffer.from(req.headers["x-ideal-proof"],"base64url"))) return slot;
    } catch { return; }
}

function analyze(source) {
    const lines = source.trim().split(/[\r\n]+|(?<=[。！？])(?=[^”」])/u).map(s=>s.trim()).filter(Boolean);
    const find = pattern => lines.find(s=>pattern.test(s)) || "未识别，请在大纲中补充";
    return [
        "开场画面 · " + lines[0],
        "人物目标 · " + find(/想要|必须|为了|决定|一定要|希望/),
        "阻碍与冲突 · " + find(/却|但是|阻止|拒绝|无法|拦住|不许/),
        "转折线索 · " + find(/突然|原来|竟然|发现|没想到|这时/),
        "结尾落点 · " + lines.at(-1),
    ].join("\n");
}

export default async function handler(req,res) {
    res.setHeader("Cache-Control","private, no-store");
    if(req.headers.authorization?.startsWith("Bearer ")){
        if(!authorize(req,null,true))return res.status(401).end();
        return handleStudio(req,res,true);
    }
    const auth=await authenticate(new Request("https://ideal.invalid",{headers:{authorization:req.headers.authorization||""}}));
    if(auth.headers.get("x-middleware-next")!=="1")return res.status(auth.status).end();
    return handleStudio(req,res,false);
}

export function handleStudio(req,res,agent=false) {
    res.setHeader("Cache-Control","private, no-store");
    if(req.method!=="POST")return res.status(405).end();
    if(req.headers.origin && ![`https://${req.headers.host}`,`http://${req.headers.host}`].includes(req.headers.origin))return res.status(403).end();
    if(!req.headers["content-type"]?.startsWith("application/json"))return res.status(415).end();
    const {id,method,params,jsonrpc}=req.body||{};
    const reply=data=>res.status(200).json({jsonrpc:"2.0",id:id??null,...data});
    const fail=(code,message)=>reply({error:{code,message}});
    if(jsonrpc!=="2.0" || typeof method!=="string")return fail(-32600,"无效请求");
    if(id===undefined)return res.status(202).end();
    if(method==="initialize")return reply({result:{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"ideal-script",version:"1.0.0"}}});
    if(method==="ping")return reply({result:{}});
    if(method==="tools/list")return reply({result:{tools:[
        {name:"check_license",description:"核验当前浏览器授权",inputSchema:{type:"object",properties:{}}},
        {name:"analyze_chapter",description:"按五个编剧维度提取章节原文线索",inputSchema:{type:"object",properties:{source:{type:"string"}},required:["source"]}}
    ]}});
    if(method!=="tools/call")return fail(-32601,"未知方法");
    const slot=authorize(req,params,agent);
    if(!slot)return fail(-32001,"授权码无效、已撤销或属于其他浏览器");
    const result=text=>reply({result:{content:[{type:"text",text}]}});
    if(params.name==="check_license")return result("已授权 · 席位 "+slot+"/2");
    if(params.name!=="analyze_chapter" || typeof params.arguments?.source!=="string" || !params.arguments.source.trim())return fail(-32602,"需要有效章节正文");
    return result(analyze(params.arguments.source));
}

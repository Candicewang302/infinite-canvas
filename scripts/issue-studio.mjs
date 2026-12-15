import {generateKeyPairSync,createPublicKey,sign} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';

const root=join(homedir(),'.ideal-issuer');
mkdirSync(root,{recursive:true,mode:0o700});
const file=join(root,'issuer.pem');
const [, , order, device]=process.argv;
if(order==='--init'){
    if(!existsSync(file)){
        const {privateKey}=generateKeyPairSync('ed25519');
        writeFileSync(file,privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
    }
    const publicKey=createPublicKey(readFileSync(file)).export({type:'spki',format:'der'}).toString('base64');
    writeFileSync(join(root,'public.txt'),publicKey);
    console.log(publicKey);
}else{
    if(!order || !/^[a-zA-Z0-9_-]+$/.test(order) || device!=='agent' && !/^B[\w-]{86}$/.test(device||'')) throw Error('请输入订单编号和工作台显示的设备码');
    if(device!=="agent")createPublicKey({key:{kty:'EC',crv:'P-256',x:Buffer.from(device,'base64url').subarray(1,33).toString('base64url'),y:Buffer.from(device,'base64url').subarray(33).toString('base64url')},format:'jwk'});
    const key=readFileSync(file);
    for(const slot of [1,2]){
        const record=join(root,order+'-'+slot+'.txt');
        try {writeFileSync(record,device,{flag:'wx'});} catch(err){if(err.code!=='EEXIST')throw err;}
        if(readFileSync(record,'utf8')!==device)continue;
        const payload=Buffer.from(JSON.stringify({order,slot,device})).toString('base64url');
        console.log(payload+'.'+sign(null,Buffer.from(payload),key).toString('base64url'));
        process.exit(0);
    }
    throw Error('该订单已绑定两个浏览器');
}

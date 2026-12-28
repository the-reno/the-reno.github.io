// The scheduled task only reads directories. No connections to individual tuners.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {parseReceivers,setReceiverAtlas} from './normalize-radio.mjs';

const [dest='receivers.json',map='docs/radio/atlas.js']=process.argv.slice(2);
const sources=[
  ['fm-dx','https://servers.fmdx.org/api/',40],
  ['kiwi','https://cdn.aethersdr.com/kiwi.json',50],
  ['openwebrx','https://www.receiverbook.de/map?type=openwebrx&band=fmbroadcast',4]
];
const previous=existsSync(dest)?JSON.parse(readFileSync(dest,'utf8')):{receivers:[]};
const updatedAt=new Date().toISOString(), sourceDates={}, receivers=[];
setReceiverAtlas(readFileSync(map,'utf8'));

async function fetchList(url){
  const res=await fetch(url,{headers:{'User-Agent':'Ronu-Radio/1.0 (+https://ronu.one/radio/)'},signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const chunks=[];
  let length=0;
  for await(const chunk of res.body){
    length+=chunk.length;
    if(length>12*1024*1024)throw Error('oversized response');
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
const next=await Promise.all(sources.map(async ([kind,url,min])=>{
  const prior=previous.receivers.filter(r=>r.kind===kind);
  try{
    const body=await fetchList(url);
    const list=parseReceivers(kind,body);
    if(list.length<Math.max(min,prior.length*.5)||list.length>5000)throw Error('incomplete list');
    sourceDates[kind]=updatedAt;
    console.log(kind,list.length,'receivers');
    return list
  }catch(e){
    console.warn('::warning::'+kind+' update failed ('+String(e.message).replace(/[\r\n%]/g,' ').slice(0,80)+'). Kept '+prior.length+' entries.');
    if(prior.length)sourceDates[kind]=previous.sourceDates?.[kind]||previous.updatedAt;
    return prior
  }
}));
if(!Object.values(sourceDates).includes(updatedAt))throw Error('No current source. Keeping last directory.');
const seen=new Set();
for(const r of next.flat()){
  const key=new URL(r.url).href.replace(/\/$/,'');
  if(!seen.has(key)){seen.add(key);receivers.push(r)}
}
if(receivers.length<30)throw Error('Insufficient data to update');
const result={schema:1,updatedAt,sourceDates,receivers};
writeFileSync(dest,JSON.stringify(result)+'\n');
console.log('Published directory size:',receivers.length);

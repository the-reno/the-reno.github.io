// One regional check for all visitors. Use only public tuner telemetry, never audio.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const stations=JSON.parse(readFileSync('docs/radio/dxdata.js','utf8').split('const saoStations=')[1].trim().replace(/;$/,''));
const catalog=JSON.parse(readFileSync('receivers.json','utf8'));
const last=existsSync('signals.json')?JSON.parse(readFileSync('signals.json','utf8')):{sites:[]};
const alpha=stations.find(s=>s.key==='alpha-fm');
const targets=[alpha,...stations.filter(s=>s!==alpha)];
const sites=[
  {id:'br-sp-capital',url:'https://fmdxspo.duckdns.org:8000'},
  {id:'br-sp-valinhos',url:'https://valinhosdx.mochileiroti.com'}
];
if(targets.length!==14||alpha.hz!==101700000||alpha.checkPI!=='C5F4'||
   !targets.every(s=>Number.isSafeInteger(s.hz)&&s.hz%100000===0&&s.hz>=87500000&&s.hz<=108000000&&/^[A-F0-9]{4}$/.test(s.checkPI)))throw Error('Check the São Paulo presets');

function packet(data){
  const hz=Math.round(Number(data?.freq)*1e6);
  if(!Number.isSafeInteger(hz)||hz<76000000||hz>108000000||hz%1000)return null;
  return {hz,pi:typeof data.pi==='string'?data.pi.trim().toUpperCase():'',sig:data.sig,rds:data.rds===true,
    users:Number.isInteger(data.users)?data.users:null,
    locked:data.publicTuner===false||data.lockToAdmin===true||data.locked===true||data.tunerLock===true};
}
function matches(p,t){
  return p&&t&&p.hz===t.hz&&p.pi===t.checkPI&&p.rds&&Number.isFinite(p.sig)&&p.sig>0&&p.sig<160;
}
function record(out,t,a,b){
  if(!matches(a,t)||!matches(b,t))return;
  const sig=Math.round(Math.min(a.sig,b.sig)*10)/10;
  out.results.push({hz:t.hz,pi:t.checkPI,sig,at:new Date().toISOString()});
  console.log(out.id,t.hz/1e6,'MHz',t.checkPI,'confirmed',sig,'dBf');
}
async function status(site){
  const res=await fetch(site.url+'/api',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000),
    headers:{'User-Agent':'Ronu-Radio/1.0 (+https://ronu.one/radio/)','Cache-Control':'no-cache'}});
  if(!res.ok||Number(res.headers.get('age'))>1)throw Error('Status unavailable');
  const data=await res.text();
  if(data.length>65536)throw Error('Invalid status');
  const p=packet(JSON.parse(data));
  if(!p)throw Error('Missing frequency');
  return p;
}

// A second guard after the passive /api check. Only send a frequency on a
// stable, idle public tuner that counts exactly this one /text connection.
function measure(site,out,first,queue){
  return new Promise(resolve=>{
    const ws=new WebSocket(site.url.replace(/^https:/,'wss:')+'/text');
    const start=Date.now();
    let closed=false,joined=0,seen=0,stable=0,previous=first.hz,target=null;
    let sent=0,arrived=0,good=null,restoring=false,changed=false,idx=0;
    function finish(state){
      if(closed)return;
      closed=true;clearInterval(watch);
      out.state=state;
      if(state!=='free')out.results=[];
      try{ws.close()}catch{}
      resolve();
    }
    const watch=setInterval(()=>{
      const now=Date.now();
      if(!target&&now-start>9000||now-start>63000||now-(seen||start)>6500)finish('unknown');
    },400);
    function advance(p,now){
      if(idx>=queue.length||now-start>55000){
        if(!changed||p.hz===first.hz)return finish('free');
        restoring=true;target={hz:first.hz};
      }else target=queue[idx++];
      previous=p.hz;sent=now;arrived=0;good=null;
      if(target.hz!==p.hz){
        changed=true;
        try{ws.send('T'+target.hz/1000)}catch{finish('unknown')}
      }
    }
    ws.onerror=ws.onclose=e=>{
      if(closed)return;
      if(e.code===1008)out.passive=true;
      console.log(site.id,'Telemetry connection ended',e.type,Number(e.code)||0,seen?'after data':'before data');
      finish('unknown');
    };
    ws.onopen=()=>console.log(site.id,'Telemetry channel ready');
    ws.onmessage=event=>{
      if(closed||typeof event.data!=='string')return;
      if(event.data.startsWith('KICK')){out.passive=true;return finish('unknown')}
      if(event.data.length>65536)return finish('unknown');
      let p;
      try{p=packet(JSON.parse(event.data))}catch{return}
      if(!p)return;
      const now=Date.now();
      if(p.locked)return finish('locked');
      if(p.users>1)return finish('busy');
      if(target&&p.users!==1)return finish('unknown');
      if(seen&&now-seen>2500)return finish('unknown');
      seen=now;
      if(!target){
        if(p.hz!==first.hz)return finish('busy');
        if(p.users!==1){stable=joined=0;return}
        if(!joined)joined=now;
        if(++stable>=3&&now-joined>=2100)advance(p,now);
        return;
      }
      if(p.hz!==target.hz){
        // Do not override a manual change, including when restoring the dial.
        if(arrived||p.hz!==previous||now-sent>2400)finish('busy');
        return;
      }
      if(restoring)return finish('free');
      if(!arrived)arrived=now;
      if(now-arrived<500)return;
      if(!matches(p,target))good=null;
      else if(!good)good={p,time:now};
      else if(now-good.time>=800){
        record(out,target,good.p,p);advance(p,now);return;
      }
      if(now-arrived>=(target===alpha?5600:3000)){
        const pi=/^[A-F0-9]{4}$/.test(p.pi)?p.pi:'none';
        console.log(site.id,target.hz/1e6,'MHz unconfirmed; PI',pi,'RDS',p.rds,'signal',Number.isFinite(p.sig)?p.sig:'unknown');
        advance(p,now);
      }
    };
  });
}

async function check(site,queue){
  const passive=site.id!=='br-sp-capital'||last.sites.some(s=>s.id===site.id&&s.passive===true);
  const out={id:site.id,state:'unknown',passive,results:[]};
  const listing=catalog.receivers.find(r=>r.kind==='fm-dx'&&r.url===site.url);
  const age=Date.now()-Date.parse(catalog.sourceDates?.['fm-dx']);
  try{
    const a=await status(site);
    const publicList=listing?.status===1&&age>=0&&age<12*3600000;
    console.log(site.id,'Public:',publicList,'Idle:',a.users===0,'Current MHz:',a.hz/1e6,
      'RDS:',a.rds,'PI:',/^[A-F0-9]{4}$/.test(a.pi)?a.pi:'none','Signal:',Number.isFinite(a.sig)?a.sig:'none');
    if(!passive&&publicList&&a.users===0&&!a.locked){
      const allowed=queue.filter(s=>s.hz>=listing.low*1e6&&s.hz<=listing.high*1e6);
      if(allowed.length)await measure(site,out,a,allowed);
      else out.state='free';
    }else{
      // Shared and read-only paths can only confirm the current frequency.
      const t=targets.find(s=>s.hz===a.hz);
      out.state=a.locked||listing?.status===2?'locked':a.users>0?'busy':a.users===0?'free':'unknown';
      if(matches(a,t)){
        await delay(1200);
        const b=await status(site);
        record(out,t,a,b);
      }
    }
  }catch{console.log(site.id,'Telemetry unavailable')}
  console.log(out.id,out.state,out.results.length,'confirmed');
  return out;
}
const [capital,backup]=await Promise.all([check(sites[0],targets),check(sites[1],[])]);
const result={schema:1,checkedAt:new Date().toISOString(),sites:[capital,backup]};
writeFileSync('signals.json',JSON.stringify(result)+'\n');

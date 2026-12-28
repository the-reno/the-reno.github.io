'use strict';
// The browser reads a small shared report. Opening the list never operates a tuner.
function signalReport(){
  const url='https://raw.githubusercontent.com/the-reno/the-reno.github.io/radio-signals/signals.json';
  const minute=60000,ttl=60*minute;
  let latest=0,attempt=0,failed=false,busy=false,entries=[],change=()=>{},expiry;
  const fresh=time=>Number.isFinite(time)&&time>0&&time>Date.now()-ttl&&time<=Date.now()+30000;
  function apply(report){
    const checked=Date.parse(report?.checkedAt);
    if(report?.schema!==1||!Array.isArray(report.sites)||report.sites.length!==2||
       !Number.isFinite(checked)||checked<latest||checked>Date.now()+30000)throw Error('Invalid signal report');
    const next=[];
    for(const id of alphaFM.receivers){
      const site=report.sites.find(s=>s?.id===id);
      if(!site||!Array.isArray(site.results)||site.results.length>14)throw Error('Invalid site');
      if(!['free','busy','locked'].includes(site.state))continue;
      for(const m of site.results){
        const station=saoStations.find(s=>s.hz===m?.hz),time=Date.parse(m?.at);
        if(!station||!fresh(time)||time>checked+1000||!fresh(checked)||m.pi!==station.checkPI||
          !Number.isFinite(m.sig)||m.sig<=0||m.sig>=160)continue;
        next.push({hz:m.hz,id,time,sig:Math.round(m.sig),pi:m.pi});
      }
    }
    entries=next;latest=checked;
    expire();
  }
  function expire(){
    clearTimeout(expiry);
    entries=entries.filter(m=>fresh(m.time));
    const next=Math.min(...entries.map(m=>m.time),latest);
    if(fresh(next))expiry=setTimeout(()=>{expire();change(true)},next+ttl-Date.now()+100);
  }
  let local=null,localExpiry;
  function keepLocal(m){
    if(!m||m.hz!==alphaHz||!Number.isFinite(m.time)||m.time>Date.now()||Date.now()-m.time>=10*minute)return;
    if(m.failed!==true&&(!alphaFM.receivers.includes(m.id)||m.pi!==alphaFM.pi||!Number.isFinite(m.sig)||m.sig<=0||m.sig>=160))return;
    local=m;
    clearTimeout(localExpiry);
    localExpiry=setTimeout(()=>{local=null;change(true)},m.time+10*minute-Date.now()+100);
  }
  function get(hz){
    const remote=entries.find(m=>m.hz===hz&&fresh(m.time));
    if(local?.hz===hz&&local.time>=(remote?.time||0)&&Date.now()-local.time<10*minute)return local.failed?null:local;
    return remote
  }
  function observed(hz,reading){
    const st=saoStations.find(s=>s.hz===hz);
    if(!st)return;
    const time=Date.now();
    if(reading&&reading.pi===st.checkPI&&reading.hz===hz&&alphaFM.receivers.includes(reading.site.id)){
      keepLocal({hz,id:reading.site.id,pi:reading.pi,sig:Math.round(reading.sig),time})
    }else keepLocal({hz,failed:true,time});
    try{localStorage.setItem('ronu.sdr.alphaCheck',JSON.stringify(local))}catch{}
    change(true);
  }
  async function refresh(force=false){
    if(busy||!force&&Date.now()-attempt<5*minute)return;
    busy=true;attempt=Date.now();change(false);
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),11000);
    let changed=false;
    try{
      const res=await fetch(url,{signal:controller.signal,cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer'});
      if(!res.ok)throw Error('No report');
      const raw=await res.text();
      if(raw.length>24000)throw Error('Large report');
      const report=JSON.parse(raw);
      apply(report);changed=true;failed=false;
      try{localStorage.setItem('ronu.sdr.signals',raw)}catch{}
    }catch{failed=true}
    finally{clearTimeout(timeout);busy=false;change(changed)}
  }
  function start(fn){
    change=fn;
    addEventListener('online',()=>refresh(failed));
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){expire();change(true);refresh()}
    });
    setInterval(()=>{if(!document.hidden)refresh()},5*minute);
    refresh();
  }
  function status(){
    if(busy)return 'Checking signals…';
    if(local&&local.time>latest&&!local.failed)return 'Alpha checked '+new Date(local.time).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
    if(!fresh(latest))return failed?'Check unavailable':'No recent check';
    return (failed?'Saved · ':'Checked ')+new Date(latest).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  }
  try{apply(read('signals',null))}catch{}
  keepLocal(read('alphaCheck',null));
  return {start,get,observed,refresh,status,get busy(){return busy}};
}

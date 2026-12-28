'use strict';
// One small, read-only snapshot for all visitors. Only the radio controls may tune.
function receiverCatalog(base,prepare,pinned,read){
  const url='https://raw.githubusercontent.com/the-reno/the-reno.github.io/radio-directory/receivers.json';
  const hour=3600000,cacheKey='ronu.sdr.directory';
  const address=s=>s.replace(/\/+$/,'');
  const key=r=>r.kind==='kiwi'?r.id:address(r.url);
  const builtIn=new Map(base.map(r=>[key(r),r]));
  const byId=new Map();
  const sites=base.slice();
  for(const r of base){byId.set(r.id,r);byId.set(r.url,r)}
  let current=null,busy=false,failed=false,attempt=0,change=()=>{};
  function normalize(r){
    if(!r||!['fm-dx','kiwi','openwebrx'].includes(r.kind)||![1,2].includes(r.status)||
      !Number.isFinite(r.lat)||!Number.isFinite(r.lon)||Math.abs(r.lat)>90||Math.abs(r.lon)>180||
      !/^[A-Z]{2}$/.test(r.country)||![r.city,r.name].every(v=>typeof v==='string'&&v.length&&v.length<=120)||
      typeof r.url!=='string'||r.url.length>512||!/^[a-z]+:\/\/[^/]/.test(r.url)||/[\s\\?#@]/.test(r.url))return;
    let u;
    try{u=new URL(r.url)}catch{return}
    if(!/^https?:$/.test(u.protocol)||u.username||u.password||
       !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(u.hostname)||
       /\.(?:localhost|local|home|lan|internal|intranet|corp|test|invalid|onion|arpa|nip\.io|sslip\.io|xip\.io|localtest\.me)$/.test(u.hostname)||
       !/^\/[a-zA-Z0-9_./~-]*$/.test(u.pathname))return;
    const {kind,city,country,name,lat,lon,status}=r;
    const out={kind,city,country,name,lat,lon,status,url:address(u.href)};
    if(kind==='fm-dx'){
      if(!(Number.isFinite(r.low)&&Number.isFinite(r.high)&&r.low>=64&&r.high<=108&&r.low<r.high))return;
      Object.assign(out,{low:r.low,high:r.high})
    }else if(kind==='kiwi'){
      if(!Number.isInteger(r.ext_api)||r.ext_api<=0||!Array.isArray(r.bands)||r.bands.length!==2||
        !r.bands.every(Number.isFinite)||r.bands[0]<0||r.bands[1]<=r.bands[0]||r.bands[1]>1e10||
        typeof r.id!=='string'||!/^[a-zA-Z0-9_-]{6,64}$/.test(r.id)||pinned.includes(r.id))return;
      Object.assign(out,{bands:r.bands,ext_api:r.ext_api,id:r.id})
    }
    return out
  }
  function apply(data,checkedAt,keep){
    const stamp=Date.parse(data?.updatedAt);
    if(data?.schema!==1||!Number.isFinite(stamp)||!Array.isArray(data.receivers)||data.receivers.length>6000||
      (current&&stamp<Date.parse(current.updatedAt)))throw Error('Invalid snapshot');
    const entries=new Map(),urls=new Set();
    for(const raw of data.receivers){
      const r=normalize(raw);
      if(!r||urls.has(r.url)||entries.has(key(r)))continue;
      entries.set(key(r),r);urls.add(r.url)
    }
    if(entries.size<25||entries.size<data.receivers.length*.8)throw Error('Incomplete snapshot');
    const receivers=[...entries.values()],kinds=new Set(receivers.map(r=>r.kind));
    const wanted=new Set(keep),retained=[];
    // Keep bookmarked radios across temporary absences from the public directory.
    for(const raw of [...(current?.receivers||[]),...(current?.retained||data.retained||[])]){
      const r=normalize(raw);
      if(!r||entries.has(key(r))||urls.has(r.url)||!wanted.has(r.id||r.url))continue;
      entries.set(key(r),r);retained.push(r);urls.add(r.url)
    }
    const merged=[];
    for(const seed of base){
      const id=key(seed),record=entries.get(id);
      if(!record&&kinds.has(seed.kind)&&!pinned.includes(seed.id)&&!wanted.has(seed.id))continue;
      entries.delete(id);
      // Keep hand-checked labels, band limits and stable IDs for the local presets.
      if(record&&seed.kind==='kiwi'&&record.url!==seed.url){
        merged.push(prepare({...seed,url:record.url,ext_api:record.ext_api,bands:record.bands}));
        continue
      }
      seed.locked=record?.status===2;
      seed.previous=!record&&kinds.has(seed.kind)&&!pinned.includes(seed.id);
      if(seed.kind==='kiwi'&&kinds.has(seed.kind)){
        seed.direct=!!record&&!seed.previous&&seed.url.startsWith('https:');
        if(record){seed.ext_api=record.ext_api;seed.bands=record.bands}
      }
      merged.push(seed)
    }
    for(const r of entries.values()){
      const previous=retained.includes(r);
      const site=prepare({...r,dx:r.kind==='fm-dx',types:r.kind==='kiwi'?['AM','SW']:['FM'],
        previous,unlisted:previous,locked:r.status===2});
      merged.push(site)
    }
    sites.splice(0,sites.length,...merged);
    for(const r of merged){byId.set(r.id,r);byId.set(r.url,r)}
    current={schema:1,updatedAt:data.updatedAt,sourceDates:data.sourceDates||{},checkedAt,receivers,retained};
    failed=false
  }
  function restore(data){
    try{
      if(!data||current&&data.checkedAt<=current.checkedAt)return;
      const t=Number(data.checkedAt);
      apply(data,t>0&&t<=Date.now()?t:0,savedIds());
      change(true)
    }catch{}
  }
  function savedIds(){
    const fav=read('saved',[]);
    return [read('last',{})?.id,...(Array.isArray(fav)?fav.map(p=>p?.id):[])]
  }
  async function refresh(force=false){
    const now=Date.now();
    if(busy||!force&&(now-(current?.checkedAt||0)<hour||now-attempt<5*60000))return;
    busy=true;attempt=now;change(false);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    let changed=false;
    try{
      const response=await fetch(url,{cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
      if(!response.ok)throw Error('Directory unavailable');
      const body=await response.text();
      if(body.length>3000000)throw Error('Invalid directory size');
      apply(JSON.parse(body),Date.now(),savedIds());
      changed=true;
      try{localStorage.setItem(cacheKey,JSON.stringify(current))}catch{}
    }catch{failed=true}
    finally{clearTimeout(timer);busy=false;change(changed)}
  }
  function start(fn){
    change=fn;
    addEventListener('storage',e=>{if(e.key===cacheKey)restore(read('directory',null))});
    addEventListener('online',()=>{if(failed)refresh(true)});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
    setInterval(()=>refresh(),15*60000);
    refresh()
  }
  function status(kind='all'){
    if(busy)return 'Checking for updates…';
    if(!current)return failed?'Offline · built-in list':'Built-in list';
    const stamp=Date.parse(current.sourceDates[kind]||current.updatedAt);
    const date=new Date(stamp).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    return (failed||Date.now()-stamp>12*hour?'Saved · ':'Updated ')+date
  }
  restore(read('directory',null));
  return {sites,find:id=>byId.get(id),get busy(){return busy},start,refresh,status}
}

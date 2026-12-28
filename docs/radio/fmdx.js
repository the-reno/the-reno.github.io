'use strict';
// The dial belongs to the station. Only the active connection moves between antennas.
function fmPaths(rx,hz){
  const station=stationAt(rx,hz),best=station&&signals.get(hz)?.id;
  const ids=station?.receivers||(best?[best]:[]);
  const paths=[rx,...ids.map(findRx).filter(r=>r&&r!==rx&&r.direct&&r.dx&&hz>=r.low*1e6&&hz<=r.high*1e6)];
  return paths.sort((a,b)=>Number(b.id===best)-Number(a.id===best));
}
function connectFM(rx,hz,hooks){
  let target=hz,paths=fmPaths(rx,hz),index=0,tuner,closed=false;
  let results=[],played=false,retry=0,tries=0;
  const optedOut=new Set(),listening=!hooks.probe&&!hooks.test;
  let waiting=false;
  function candidates(f){return fmPaths(rx,f).filter(r=>!optedOut.has(r.id))}
  function cancelRetry(){clearTimeout(retry);retry=0;waiting=false}
  function close(){
    closed=true;cancelRetry();tuner?.close();
    removeEventListener('offline',offline);removeEventListener('online',resume);
    removeEventListener('pageshow',wake);document.removeEventListener('visibilitychange',wake)
  }
  function offline(){
    if(closed||navigator.onLine!==false)return;
    tuner?.close();cancelRetry();waiting=true;hooks.recovering()
  }
  // Mobile browsers can miss the online event while a tab is suspended.
  function wake(){if(waiting&&!retry&&!document.hidden)resume()}
  function resume(){
    if(closed||!waiting)return;
    if(navigator.onLine===false)return offline();
    cancelRetry();
    index=0;results=[];paths=candidates(target);
    if(!paths.length){close();return hooks.fail('No available receiver.')}
    open();
  }
  function recover(){
    if(closed||waiting)return;
    if(navigator.onLine===false)return offline();
    waiting=true;hooks.recovering();
    retry=setTimeout(resume,Math.min(60000,3500*2**Math.min(tries++,5)));
  }
  function next(result){
    if(closed)return;
    results.push({site:paths[index],...result});
    if(result.denied)optedOut.add(paths[index].id);
    if(index+1<paths.length){
      index++;
      if(!hooks.probe&&!hooks.test)(played?hooks.recovering:hooks.tuning)();
      open();
    }else if(hooks.probe){
      hooks.probe({results})
    }else if(listening&&(played||navigator.onLine===false)&&paths.some(r=>!optedOut.has(r.id))){
      recover()
    }else{
      close();
      hooks.fail(result.error,results)
    }
  }
  function open(){
    if(listening&&navigator.onLine===false)return offline();
    const site=paths[index];
    const st=stationAt(rx,target);
    let healthySince=0;
    if(!hooks.probe&&!hooks.test)hooks.antenna(site,target);
    tuner=connectFMTuner(site,target,{
      ...hooks,
      audio(samples,sr){
        if(!healthySince)healthySince=Date.now();
        if(Date.now()-healthySince>15000){
          tries=0;
          // After sustained reception the other antenna is again a candidate.
          if(index>0){
            paths=[site,...paths.filter(r=>r!==site&&!optedOut.has(r.id))];
            index=0;results=[];
          }
        }
        played=true;hooks.audio(samples,sr)
      },
      test:hooks.test?m=>hooks.test({...m,site}):null,
      probe:hooks.probe?data=>next(data):null,
      fail:(error,denied=false)=>next({error,denied})
    },st?.pi||(st&&(hooks.test||signals.get(target)||site!==rx)?st.checkPI:null))
  }
  function tune(f){
    if(closed||hooks.probe||hooks.test||!Number.isSafeInteger(f)||f%1000||f<rx.low*1e6||f>rx.high*1e6)return false;
    if(target===f)return true;
    const options=candidates(f);
    if(!options.length)return false;
    // Return to the selected receiver when leaving a station with a backup.
    if(waiting||paths[index]!==rx||options[0]!==rx){
      cancelRetry();played=false;tries=0;
      tuner?.close();target=f;paths=options;index=0;results=[];
      hooks.tuning();open();return true
    }
    const st=stationAt(rx,f);
    if(!tuner.tune(f,st?.pi||(st&&signals.get(f)?st.checkPI:null),options.length>1)){
      if(options.length<2)return false;
      played=false;tries=0;
      tuner.close();target=f;paths=options;index=0;results=[];
      next({error:'Receiver in use.'});return true
    }
    played=false;tries=0;target=f;paths=options;index=0;results=[];return true
  }
  if(listening){
    addEventListener('offline',offline);addEventListener('online',resume);
    addEventListener('pageshow',wake);document.addEventListener('visibilitychange',wake)
  }
  open();
  return {close,tune}
}

// A public FM-DX tuner serves one physical frequency to all listeners.
function connectFMTuner(rx,hz,hooks,expectedPI){
  const api={tune,close};
  let textSocket,audioSocket,timer,dispatch,closed=false,joined=0,heard=0;
  let target=hz,current=0,users=null,restricted=false,matched=false,changed=0,sent=false;
  let checked=0,session=0,waitingPI=0,confirmed=0,lost=0;
  const mhz=n=>(n/1e6).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:3});
  function socket(path){
    const u=new URL(rx.url);
    if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPS');
    u.protocol='wss:';u.search=u.hash='';u.pathname=u.pathname.replace(/\/*$/,'/')+path;
    return new WebSocket(u.href)
  }
  function release(s){
    if(!s)return;
    s.onopen=s.onmessage=s.onerror=s.onclose=null;
    try{s.close()}catch{}
  }
  function close(){
    if(closed)return;
    closed=true;session++;clearInterval(timer);clearTimeout(dispatch);
    release(audioSocket);release(textSocket)
  }
  function fail(reason,denied=false){
    if(closed)return;
    close();hooks.fail(reason,denied)
  }
  function play(){
    if(closed||!matched||hooks.probe||hooks.test)return;
    const tag=++session;
    let decoded=false;
    const decode=mp3Frames(hooks.decode,buf=>{
      if(!closed&&matched&&tag===session){decoded=true;heard=Date.now();hooks.audio(buf,buf.sampleRate)}
    },()=>{if(tag===session&&!closed)fail(decoded?'Audio decoding stopped.':'This browser doesn’t support the receiver’s audio format.',!decoded)});
    heard=Date.now();
    if(!audioSocket){
      try{audioSocket=socket('audio')}catch{return fail('No audio channel available.')}
      audioSocket.binaryType='arraybuffer';
      audioSocket.onopen=()=>audioSocket.send(JSON.stringify({type:'fallback',data:'mp3'}));
      // WebSocket error precedes close. Only close carries the policy code.
      audioSocket.onclose=e=>fail('The receiver closed the audio channel.',e?.code===1008);
    }
    audioSocket.onmessage=e=>{
      if(matched&&tag===session&&e.data instanceof ArrayBuffer)decode(e.data)
    }
  }
  function busy(){
    const v=mhz(current)+' MHz';
    fail(restricted?'The operator has locked the receiver to '+v+'.':
      users>1?'Another listener is tuned to '+v+'. The frequency is unchanged.':
      'We couldn’t confirm whether the receiver is free. It’s tuned to '+v+'.')
  }
  // The first status packet can predate registration of our own connection.
  // Never treat a missing count as an idle antenna. Wait for a fresh packet.
  function pendingCount(){
    return !restricted&&users<=1&&checked-joined<(users===null?3500:1800)
  }
  function request(){
    if(closed||hooks.probe||matched||sent||!current||textSocket.readyState!==1)return;
    if(current===target||pendingCount())return;
    if(restricted||users!==1)return busy();
    sent=true;changed=Date.now();textSocket.send('T'+Math.round(target/1000));
  }
  function tune(f,pi,hasBackup){
    if(closed||hooks.probe||!Number.isSafeInteger(f)||f%1000||f<rx.low*1e6||f>rx.high*1e6)return false;
    if(target===f)return true;
    if(current&&current!==f&&(restricted||users!==1)){
      if(!hasBackup)hooks.notice('Shared receiver. Still tuned to '+mhz(current)+' MHz.');
      return false;
    }
    target=f;session++;matched=false;sent=false;changed=Date.now();
    expectedPI=pi;waitingPI=confirmed=lost=0;
    release(audioSocket);audioSocket=null;
    hooks.tuning();clearTimeout(dispatch);
    dispatch=setTimeout(request,500);
    return true
  }
  function update(event){
    if(closed||typeof event.data!=='string'||event.data.length>64000)return;
    if(event.data.startsWith('KICK'))return fail('The receiver isn’t accepting connections.',true);
    let data;
    try{data=JSON.parse(event.data)}catch{return}
    if(!data||!Number.isFinite(+data.freq)||+data.freq<=0||+data.freq>120)return;
    const now=Date.now();
    current=Math.round(Number(data.freq)*1e6);
    users=Number.isInteger(data.users)&&data.users>=1?data.users:null;
    restricted=data.publicTuner===false||data.lockToAdmin===true||data.locked===true||
      (rx.locked===true&&data.publicTuner!==true);
    checked=now;
    if(!joined){joined=now;changed=now}
    const pi=typeof data.pi==='string'?data.pi.trim().toUpperCase():'';
    if(hooks.probe){
      if(pendingCount()||(expectedPI&&current===target&&pi!==expectedPI&&now-joined<3500))return;
      close();hooks.probe({frequency:mhz(current),hz:current,pi,ps:typeof data.ps==='string'?data.ps.trim().slice(0,12):'',users,restricted});return
    }
    if(current!==target){
      if(matched)return fail('The receiver switched to '+mhz(current)+' MHz. Ronu disconnected to keep your selected frequency.');
      if(waitingPI)return fail('The frequency changed during station identification.');
      if(!sent&&now-joined>650&&now-changed>480)request();
      return
    }
    // PS and RadioText can change or linger from a previous frequency.
    // Only accept the live PI supplied by the tuner, never a directory match.
    if(expectedPI&&(pi!==expectedPI||data.rds===false||data.sig===0)){
      confirmed=0;
      if(matched&&pi!==expectedPI&&/^[0-9A-F]{4}$/.test(pi))return fail('The station ID changed.');
      if(matched&&!lost)lost=now;
      if(!matched&&!waitingPI)waitingPI=now;
      return
    }
    lost=0;
    if(hooks.test){
      if(!expectedPI||data.rds!==true||!Number.isFinite(data.sig)||data.sig<=0||data.sig>=160){
        confirmed=0;return
      }
      if(!confirmed)confirmed=now;
      if(now-confirmed<800)return;
      close();hooks.test({hz:current,pi,sig:data.sig});return
    }
    if(!matched){
      waitingPI=0;matched=true;clearTimeout(dispatch);play()
    }
    if(Number.isFinite(+data.sig))hooks.signal(+data.sig);
  }
  try{
    textSocket=socket('text');textSocket.onmessage=update;
    textSocket.onclose=e=>fail('Couldn’t reach the FM-DX receiver.',e?.code===1008);
  }catch{queueMicrotask(()=>fail('FM-DX connection unavailable.'));return api}
  checked=Date.now();
  timer=setInterval(()=>{
    const now=Date.now();
    if(now-checked>10000)fail('The receiver timed out.');
    else if(matched&&lost&&now-lost>4500)fail('Lost station identification.');
    else if(matched&&now-heard>(expectedPI?3600:9000))fail('The receiver confirmed the frequency but sent no compatible audio.');
    else if(waitingPI){
      if(now-waitingPI>6500)fail('Could not confirm RDS '+expectedPI+' on '+mhz(target)+' MHz.')
    }else if(joined&&!matched&&now-changed>5700)fail('The receiver didn’t confirm '+mhz(target)+' MHz. Tuning may be locked.');
  },500);
  return api
}

// 3LAS sends a continuous MPEG Layer III byte stream. Group complete frames,
// including two frames of decoder history, and queue only new decoded samples.
function mp3Frames(decode,play,fail){
  const rates=[44100,48000,32000],bitrates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
  let pending=new Uint8Array(),batch=[],history=[],chain=Promise.resolve(),errors=0,queued=0;
  function emit(){
    const n=batch.length,frames=history.concat(batch);
    history=batch.slice(-2);batch=[];
    if(queued>7)return;
    const data=new Uint8Array(frames.reduce((a,f)=>a+f.length,0));
    let off=0;
    for(const frame of frames){data.set(frame,off);off+=frame.length}
    queued++;
    chain=chain.then(async()=>{
      const buffer=await decode(data.buffer);
      const start=Math.round((frames.length-n)/frames.length*buffer.length);
      play({buffer,start,sampleRate:buffer.sampleRate});errors=0;
    }).catch(()=>{if(++errors>=4)fail()}).finally(()=>queued--)
  }
  return chunk=>{
    if(!chunk.byteLength||chunk.byteLength>512000)return;
    const bytes=new Uint8Array(pending.length+chunk.byteLength);
    bytes.set(pending);bytes.set(new Uint8Array(chunk),pending.length);
    let i=0;
    while(i+4<=bytes.length){
      const b=bytes[i+1],c=bytes[i+2],version=(b>>3)&3,rate=rates[(c>>2)&3];
      const bitrate=(version===3?bitrates:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[c>>4];
      if(bytes[i]!==255||(b&0xe6)!==0xe2||version===1||!bitrate||!rate){i++;continue}
      const size=Math.floor((version===0?288000:144000)*bitrate/rate)+((c>>1)&1);
      if(i+size>bytes.length)break;
      batch.push(bytes.slice(i,i+size));i+=size;
      if(batch.length===9)emit()
    }
    pending=bytes.slice(i)
  }
}

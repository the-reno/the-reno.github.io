'use strict';
// A public FM-DX tuner serves one physical frequency to all listeners.
// Opening a station preset changes only the local dial. A connection begins on Ligar.
function connectFM(rx,hz,hooks){
  const api={tune,close};
  let textSocket,audioSocket,timer,dispatch,closed=false,joined=0,heard=0;
  let target=hz,current=0,users=null,restricted=false,matched=false,changed=0,sent=false;
  let checked=0,session=0;
  const mhz=n=>(n/1e6).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:3});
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
  function fail(reason){
    if(closed)return;
    close();hooks.fail(reason)
  }
  function play(){
    if(closed||!matched||hooks.probe)return;
    const tag=++session;
    const decode=mp3Frames(hooks.decode,buf=>{
      if(!closed&&matched&&tag===session){heard=Date.now();hooks.audio(buf,buf.sampleRate)}
    },()=>{if(tag===session&&!closed)fail('Formato de áudio indisponível neste navegador.')});
    heard=Date.now();
    if(!audioSocket){
      try{audioSocket=socket('audio')}catch{return fail('Sem canal de áudio disponível.')}
      audioSocket.binaryType='arraybuffer';
      audioSocket.onopen=()=>audioSocket.send(JSON.stringify({type:'fallback',data:'mp3'}));
      audioSocket.onerror=audioSocket.onclose=()=>fail('O receptor encerrou o canal de áudio.');
    }
    audioSocket.onmessage=e=>{
      if(matched&&tag===session&&e.data instanceof ArrayBuffer)decode(e.data)
    }
  }
  function busy(){
    const v=mhz(current)+' MHz';
    fail(restricted?'O operador bloqueou a sintonia. A antena está em '+v+'.':
      users>1?'Outro ouvinte está usando a antena em '+v+'. Mantivemos a sintonia dele.':
      'Não foi possível confirmar se a antena está livre. A sintonia atual é '+v+'.')
  }
  function request(){
    if(closed||hooks.probe||matched||sent||!current||textSocket.readyState!==1)return;
    if(current===target)return;
    if(restricted||users!==1)return busy();
    sent=true;changed=Date.now();textSocket.send('T'+Math.round(target/1000));
  }
  function tune(f){
    if(closed||hooks.probe||!Number.isSafeInteger(f)||f%1000||f<rx.low*1e6||f>rx.high*1e6)return false;
    if(target===f)return true;
    if(current&&current!==f&&(restricted||users!==1)){
      hooks.notice('Receptor compartilhado. A sintonia permanece em '+mhz(current)+' MHz.');return false;
    }
    target=f;session++;matched=false;sent=false;changed=Date.now();
    hooks.tuning();clearTimeout(dispatch);
    dispatch=setTimeout(request,500);
    return true
  }
  function update(event){
    if(closed||typeof event.data!=='string'||event.data.length>64000)return;
    if(event.data.startsWith('KICK'))return fail('O receptor não está aceitando conexões.');
    let data;
    try{data=JSON.parse(event.data)}catch{return}
    if(!data||!Number.isFinite(+data.freq)||+data.freq<=0||+data.freq>120)return;
    const now=Date.now();
    current=Math.round(Number(data.freq)*1e6);
    users=Number.isInteger(data.users)&&data.users>=1?data.users:null;
    restricted=data.publicTuner===false||data.lockToAdmin===true||data.locked===true;
    checked=now;
    if(!joined){joined=now;changed=now}
    if(hooks.probe){
      close();hooks.probe({frequency:mhz(current),ps:typeof data.ps==='string'?data.ps.trim().slice(0,12):'',users,restricted});return
    }
    if(current!==target){
      if(matched)return fail('A antena mudou para '+mhz(current)+' MHz. Desconectamos para manter a frequência escolhida.');
      if(!sent&&now-joined>650&&now-changed>480)request();
      return
    }
    if(!matched){
      matched=true;clearTimeout(dispatch);play()
    }
    if(Number.isFinite(+data.sig))hooks.signal(+data.sig);
  }
  try{
    textSocket=socket('text');textSocket.onmessage=update;
    textSocket.onclose=textSocket.onerror=()=>fail('Não foi possível acessar o receptor FM-DX.');
  }catch{queueMicrotask(()=>fail('Conexão FM-DX indisponível.'));return api}
  checked=Date.now();
  timer=setInterval(()=>{
    const now=Date.now();
    if(now-checked>10000)fail('O receptor não respondeu a tempo.');
    else if(matched&&now-heard>9000)fail('A antena confirmou a frequência, mas não enviou áudio compatível.');
    else if(joined&&!matched&&now-changed>5700)fail('O receptor não confirmou '+mhz(target)+' MHz. A sintonia pode estar bloqueada.');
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

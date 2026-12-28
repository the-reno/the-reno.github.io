// Receive-only public KiwiSDR external-client channel. No automatic connections.
function connectKiwi(rx,hz,hooks){
  let ws,started=false,active=true,rate=12000,auth=false,ar=false,keep,last=Date.now();
  function send(str){if(active&&ws.readyState===1)ws.send(str)}
  function tune(f){
    if(!Number.isFinite(f)||f<rx.bands[0]||f>rx.bands[1])return false;
    hz=f;
    if(started)send('SET mod=am low_cut=-4400 high_cut=4400 freq='+(hz/1000).toFixed(3));
    return true;
  }
  function close(){
    active=false;clearInterval(keep);
    if(ws){ws.onopen=ws.onmessage=ws.onclose=ws.onerror=null;ws.close()}
  }
  function fail(s,transient=false){if(!active)return;close();hooks.fail(s,transient)}
  function status(msg){
    const parts=new URLSearchParams(msg.slice(4).trim().replaceAll(' ','&'));
    if(parts.has('badp')){
      if(parts.get('badp')!=='0')return fail('The receiver denied access.');
      auth=true;
    }
    for(const k of ['too_busy','monitor','redirect','down','inactivity_timeout','ip_limit','camp_disconnect','kiwi_kick','disabled','limit'])
      if(parts.has(k))return fail('Receiver busy or unavailable.');
    const n=Number(parts.get('sample_rate'));
    if(n>=8000&&n<=24000)rate=Math.round(n);
    const declared=Number(parts.get('audio_rate'));
    if(declared>=8000&&declared<=24000&&!ar){
      ar=true;send('SET AR OK in='+Math.round(declared)+' out=44100')
    }
    if(ar&&auth&&!started){
      started=true;
      send('SET ident_user=RonuRadio%20(ronu.one)');
      send('SET squelch=0 max=0');send('SET compression=0');
      tune(hz);send('SET agc=1 hang=0 thresh=-100 slope=6 decay=1000 manGain=50');send('SET keepalive');
    }
  }
  const api={close,tune},utf=new TextDecoder();
  try{
    const url=new URL(rx.url);
    if(url.protocol!=='https:'||!(rx.ext_api>0)||!rx.bands)throw new Error();
    ws=new WebSocket('wss://'+url.host+'/'+Date.now()+'/SND');
    ws.binaryType='arraybuffer';
    ws.onopen=()=>send('SET auth t=kiwi p=');
    ws.onmessage=e=>{
      if(!active)return;
      if(typeof e.data==='string'){if(e.data.startsWith('MSG '))status(e.data);return}
      if(!e.data||e.data.byteLength<4||e.data.byteLength>512000)return;
      const tag=utf.decode(new Uint8Array(e.data,0,3));
      if(tag==='MSG'){status(utf.decode(e.data));return}
      if(!started||tag!=='SND'||e.data.byteLength<12)return;
      const view=new DataView(e.data),flags=view.getUint8(3);
      if(flags&0x18)return;
      const out=new Float32Array((e.data.byteLength-10)>>1);
      for(let n=0;n<out.length;n++)out[n]=view.getInt16(10+n*2,!!(flags&128))/32768;
      last=Date.now();hooks.signal(view.getUint16(8,false)/10-127);hooks.audio(out,rate);
    };
    ws.onclose=e=>fail('Couldn’t connect directly to the receiver.',[1001,1005,1006,1011,1012,1013].includes(e.code));
    keep=setInterval(()=>{
      if(Date.now()-last>14000)return fail('The receiver didn’t respond.',true);
      if(started)send('SET keepalive')
    },2500);
  }catch{queueMicrotask(()=>fail('A secure connection is unavailable.'))}
  return api;
}

// OpenWebRX and KiwiSDR share transport recovery. A rejected session, a full
// receiver or an explicit Stop must never trigger a new connection.
function connectSDR(rx,hz,hooks){
  const connect=rx.open?connectOpen:connectKiwi;
  if(hooks.probe)return connect(rx,hz,hooks);
  let current,closed=false,played=false,waiting=false,tries=0,timer,healthy=0;
  function clearRetry(){clearTimeout(timer);timer=null;waiting=false}
  function recover(){
    if(closed)return;
    clearRetry();current?.close();current=null;healthy=0;
    waiting=true;hooks.recovering();
    if(navigator.onLine)timer=setTimeout(open,Math.min(60000,3000*2**Math.min(tries++,5)))
  }
  function wake(){if(waiting&&!timer&&navigator.onLine)open()}
  function offline(){if(!navigator.onLine)recover()}
  function open(){
    if(closed)return;
    if(!navigator.onLine)return recover();
    clearRetry();
    current=connect(rx,hz,{...hooks,
      audio(samples,sr){
        if(closed)return;
        if(!healthy)healthy=Date.now();
        if(Date.now()-healthy>15000)tries=0;
        played=true;hooks.audio(samples,sr)
      },
      fail(reason,transient){
        if(closed)return;
        if(transient&&(played||!navigator.onLine))recover();
        else hooks.fail(reason)
      }
    })
  }
  addEventListener('online',wake);addEventListener('offline',offline);
  addEventListener('pageshow',wake);document.addEventListener('visibilitychange',wake);
  open();
  return {
    tune(f){
      if(closed||(!waiting&&!current?.tune(f)))return false;
      hz=f;return true
    },
    close(){
      closed=true;clearRetry();current?.close();current=null;
      removeEventListener('online',wake);removeEventListener('offline',offline);
      removeEventListener('pageshow',wake);document.removeEventListener('visibilitychange',wake)
    }
  }
}

// Schedule incoming radio frames in order, leaving a small jitter buffer.
function radioOutput(volume){
  const ctx=new (window.AudioContext||window.webkitAudioContext)(),gain=ctx.createGain();
  let end=0,queue=new Set(),closed=false;
  gain.gain.value=volume;gain.connect(ctx.destination);
  const ready=ctx.resume();
  function clear(){
    for(const node of queue){try{node.stop()}catch{}}
    end=0;queue.clear();
  }
  // Safari can interrupt an AudioContext during a call or app switch.
  function resume(){
    if(!closed&&!document.hidden&&['suspended','interrupted'].includes(ctx.state))ctx.resume().catch(()=>{})
  }
  function interrupted(){
    if(closed||ctx.state==='running')return;
    clear();resume()
  }
  ctx.onstatechange=interrupted;
  addEventListener('pageshow',resume);addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  document.addEventListener('click',resume,true);
  document.addEventListener('keydown',resume,true);
  return {ready,level(v){gain.gain.setTargetAtTime(v,ctx.currentTime,.015)},clear,
    decode(bytes){return ctx.decodeAudioData(bytes)},
    play(samples,sr,buffered=false){
      const decoded=samples.buffer instanceof AudioBuffer;
      if(ctx.state!=='running')return false;
      if((!decoded&&!samples.length)||sr<8000||sr>96000)return;
      // Preserve a short queue across same-station antenna changes. Only a
      // deliberate retune clears it. Drop late bursts rather than stopping it.
      if(end-ctx.currentTime>(buffered?4.5:1.3)){
        if(buffered)return;
        clear()
      }
      const buf=decoded?samples.buffer:ctx.createBuffer(1,samples.length,sr);
      if(!decoded)buf.copyToChannel(samples,0);
      const skip=decoded?samples.start/sr:0;
      const src=ctx.createBufferSource();src.buffer=buf;src.connect(gain);
      if(end<ctx.currentTime+.005)end=ctx.currentTime+(buffered?2.6:decoded?.37:.16);
      src.start(end,skip);end+=buf.duration-skip;
      queue.add(src);src.onended=()=>queue.delete(src);
    },close(){
      if(closed)return;
      closed=true;ctx.onstatechange=null;clear();
      removeEventListener('pageshow',resume);removeEventListener('online',resume);
      document.removeEventListener('visibilitychange',resume);
      document.removeEventListener('click',resume,true);
      document.removeEventListener('keydown',resume,true);
      ctx.close().catch(()=>{})
    }};
}

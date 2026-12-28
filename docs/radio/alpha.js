'use strict';
// Keep the official, cross-origin player in exactly one browsing context.
// Its own controls handle volume and playback. The dash can unload it.
function createAlphaPanel(){
  const panel=$('alphaPanel'),slot=$('alphaSlot'),mini=$('alphaRestore');
  const source=$('officialAlpha'),minimize=$('alphaMinimize'),off=$('alphaStop');
  const auto=$('alphaAuto'),hint=$('alphaHint');
  const url='https://aovivo.alphafm.com.br/';
  let frame=null,timer,watch,request,pending=false,failures=0,reachable=false;
  const active=()=>!!frame;
  auto.checked=read('alphaAuto',true)!==false;
  // The remote player owns its audio. Only recover from an observed network
  // failure. A hidden panel, a quiet program and a manual pause are not errors.
  function cancelWatch(){
    clearTimeout(watch);request?.abort();request=null;
  }
  function schedule(ms){
    cancelWatch();
    if(frame&&auto.checked)watch=setTimeout(check,ms)
  }
  function lost(){
    if(!frame||!auto.checked)return;
    clearTimeout(timer);cancelWatch();
    pending=true;hint.textContent='Offline';
    state('Offline','wait');
    schedule(6000)
  }
  function online(){
    if(!frame||!auto.checked)return;
    if(pending){
      hint.textContent='Reconnecting…';state('Reconnecting…','wait');
      schedule(1200)
    }else if(!request)schedule(1200)
  }
  async function check(){
    if(!frame||!auto.checked)return;
    if(!navigator.onLine)return lost();
    if(document.hidden&&!pending)return;
    const controller=request=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),6000);
    let ok=false;
    try{
      // Only request headers for the player page. Never probe the audio stream.
      await fetch(url,{method:'HEAD',mode:'no-cors',cache:'no-store',credentials:'omit',
        referrerPolicy:'no-referrer',signal:controller.signal});
      ok=true
    }catch{}finally{clearTimeout(timeout)}
    if(request!==controller)return;
    request=null;
    if(ok){
      reachable=true;failures=0;
      if(pending)return load(true);
      schedule(60000)
    }else{
      failures++;
      if(!navigator.onLine||(reachable&&failures>=2)||pending){
        lost();schedule(Math.min(60000,3000*2**Math.min(failures,5)))
      }else schedule(failures===1?6000:60000)
    }
  }
  addEventListener('offline',lost);
  addEventListener('online',online);
  addEventListener('pageshow',online);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)online()});
  auto.onchange=()=>{
    save('alphaAuto',auto.checked);cancelWatch();
    if(!frame)return;
    if(auto.checked){
      if(!navigator.onLine)lost();else online()
    }else{
      pending=false;failures=0;hint.textContent='';state('Player','on')
    }
  };
  function expand(){
    if(!frame)return;
    if(form.open)form.close();
    panel.inert=false;panel.classList.remove('stowed');mini.hidden=true;
    minimize.focus({preventScroll:true})
  }
  function fold(){
    if(!frame||!mini.hidden)return;
    mini.hidden=false;
    panel.inert=true;
    panel.classList.add('stowed');
    mini.focus({preventScroll:true})
  }
  function update(){
    source.querySelector('small').textContent=frame?'Show player':'Open in dash';
    $('modeText').textContent=frame?'WEB':rx.dx?'FM-DX':'SDR';
    const knob=$('volume');
    if(frame){
      $('volLabel').textContent='Player';
      knob.setAttribute('role','button');
      knob.setAttribute('aria-label','Show Alpha FM volume controls');
      knob.removeAttribute('aria-valuenow');
      knob.title='Volume in the Alpha FM player';
    }else{
      knob.setAttribute('role','slider');knob.setAttribute('aria-label','Volume');
      knob.setAttribute('aria-valuenow',vol);knob.title=vol+'%';
      $('volLabel').textContent=vol?'Vol '+vol:'Mute';
    }
  }
  function destroy(){
    if(!frame)return;
    clearTimeout(timer);cancelWatch();frame.remove();frame=null;
    reachable=pending=false;failures=0;
    panel.hidden=mini.hidden=true;
    update()
  }
  function load(recovered=false){
    clearTimeout(timer);cancelWatch();slot.replaceChildren();
    pending=false;failures=0;
    const node=document.createElement('iframe');
    node.id='alphaFrame';node.title='Alpha FM São Paulo · Official player';
    node.referrerPolicy='no-referrer';
    node.setAttribute('sandbox','allow-scripts allow-same-origin');
    node.allow="autoplay 'none'; camera 'none'; microphone 'none'; geolocation 'none'";
    node.src=url;
    frame=node;
    hint.textContent=recovered?'Reconnecting…':'Loading…';
    node.addEventListener('load',()=>{
      if(node!==frame||pending)return;
      clearTimeout(timer);
      state('Player','on');hint.textContent=recovered?'Tap Play if needed':'';
      if(recovered&&!mini.hidden)notify('Alpha FM reloaded. Tap Play if needed.')
    },{once:true});
    timer=setTimeout(()=>{hint.textContent='Try Reload'},12000);
    slot.append(node);
    if(!navigator.onLine)lost();else schedule(4000)
  }
  function open(){
    if(frame)return expand();
    if(form.open)form.close();
    selectRx(paulista,alphaHz);
    panel.hidden=false;
    load();update();state(pending?'Offline':'Player',pending?'wait':'on');expand()
  }
  source.onclick=open;
  mini.onclick=expand;
  minimize.onclick=fold;
  $('alphaReload').onclick=()=>{if(frame)load()};
  off.onclick=()=>{stop();$('power').focus({preventScroll:true})};
  document.addEventListener('keydown',e=>{
    if(!form.open&&frame&&mini.hidden&&e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();fold()
    }
  },true);
  return {active,expand,fold,destroy}
}

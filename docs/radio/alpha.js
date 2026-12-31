'use strict';
// The station owns its player. The dash only manages the lifetime of the frame.
function createAlphaPanel(){
  const panel=$('alphaPanel'),slot=$('alphaSlot');
  const minimize=$('alphaMinimize'),auto=$('alphaAuto'),hint=$('alphaHint');
  const url='https://aovivo.alphafm.com.br/';
  let opener=null,frame=null,pending=false,retry=0,deadline=0,attempt=0;
  auto.checked=read('alphaAuto',true)!==false;

  function cancel(){
    clearTimeout(retry);clearTimeout(deadline);
    retry=deadline=0
  }
  const expanded=()=>!!frame&&!panel.classList.contains('stowed');
  function expand(){
    if(!frame||expanded())return;
    panel.inert=false;
    panel.classList.remove('stowed');
    minimize.focus({preventScroll:true})
  }
  function fold(){
    if(!expanded())return;
    panel.inert=true;
    panel.classList.add('stowed');
    const station=$('roadPlayer').hidden?'officialAlpha':'rideStation';
    const target=opener?.getClientRects().length?opener:$(station);
    target.focus({preventScroll:true});
    opener=null
  }
  function destroy(){
    if(!frame)return;
    cancel();pending=false;attempt=0;
    fold();
    frame.remove();frame=null;
    panel.hidden=true;
    hint.textContent='';
    state('Stopped')
  }
  function offline(){
    if(!frame)return;
    cancel();pending=true;attempt=0;
    hint.textContent='Offline';state('Offline','wait')
  }
  function resume(){
    if(!frame||!pending||!auto.checked||retry||navigator.onLine===false)return;
    hint.textContent='Reconnecting…';state('Retrying','wait');
    // Coalesce coming online, resuming the app and restoring a cached page.
    retry=setTimeout(()=>{
      retry=0;
      if(navigator.onLine===false)return offline();
      if(frame&&pending&&auto.checked)load(true)
    },attempt?Math.min(30000,1500*2**Math.min(attempt-1,5)):700)
  }
  function failed(node){
    if(node!==frame||pending)return;
    cancel();pending=true;
    if(navigator.onLine===false)return offline();
    attempt++;
    state('Offline','wait');hint.textContent='Try Reload';
    resume()
  }
  function load(recovered=false){
    cancel();pending=false;
    const node=document.createElement('iframe');
    node.id='alphaFrame';
    node.title='Alpha FM São Paulo · Official player';
    node.referrerPolicy='no-referrer';
    node.setAttribute('sandbox','allow-scripts allow-same-origin');
    // The station controls playback and the browser decides whether it may autoplay.
    node.allow="autoplay 'src'; camera 'none'; microphone 'none'; geolocation 'none'";
    node.src=url;
    frame=node;
    hint.textContent=recovered?'Reconnecting…':'Loading…';
    state(recovered?'Retrying':'Loading','wait');
    node.addEventListener('load',()=>{
      if(node!==frame||pending)return;
      cancel();attempt=0;
      // A cross-origin load event says nothing about actual audio playback.
      state('Ready','on');hint.textContent='Tap Play if needed';
      if(recovered&&!expanded())notify('Alpha FM reloaded. Tap Play if needed.')
    },{once:true});
    node.addEventListener('error',()=>failed(node),{once:true});
    deadline=setTimeout(()=>failed(node),25000);
    slot.replaceChildren(node);
    if(navigator.onLine===false)offline()
  }
  // Load the player once without moving focus or covering the road. Reopening
  // the panel reuses the same player, including a playing broadcast.
  function connect(){
    if(frame)return;
    panel.hidden=false;
    load()
  }
  function open(trigger){
    if(!expanded())opener=trigger;
    connect();
    expand()
  }
  function reconnect(){
    if(!frame)return;
    attempt=0;load(true);expand()
  }
  function wake(){
    if(!frame)return;
    if(navigator.onLine===false)offline();
    else if(!document.hidden)resume()
  }
  addEventListener('offline',offline);
  addEventListener('online',resume);
  addEventListener('pageshow',wake);
  document.addEventListener('visibilitychange',wake);
  auto.onchange=()=>{
    save('alphaAuto',auto.checked);
    if(auto.checked)resume();
    else if(pending){
      cancel();state('Offline','wait');hint.textContent='Tap Reload'
    }
  };
  minimize.onclick=fold;
  $('alphaReload').onclick=reconnect;
  document.addEventListener('keydown',e=>{
    if(expanded()&&e.key==='Escape'&&!$('snapshot').open){
      e.preventDefault();e.stopImmediatePropagation();fold()
    }
  },true);
  return {active:()=>!!frame,expanded,connect,open,fold,destroy,reconnect}
}

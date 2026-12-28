'use strict';
// Keep the official, cross-origin player in exactly one browsing context.
// Its own controls handle volume and playback. The dash can unload it.
function createAlphaPanel(){
  const panel=$('alphaPanel'),slot=$('alphaSlot'),mini=$('alphaRestore');
  const source=$('officialAlpha'),minimize=$('alphaMinimize'),off=$('alphaStop');
  let frame=null,timer;
  const active=()=>!!frame;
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
    clearTimeout(timer);frame.remove();frame=null;
    panel.hidden=mini.hidden=true;
    update()
  }
  function load(){
    clearTimeout(timer);slot.replaceChildren();
    const node=document.createElement('iframe');
    node.id='alphaFrame';node.title='Alpha FM São Paulo · Official player';
    node.referrerPolicy='no-referrer';
    node.setAttribute('sandbox','allow-scripts allow-same-origin');
    node.allow="autoplay 'none'; camera 'none'; microphone 'none'; geolocation 'none'";
    node.src='https://aovivo.alphafm.com.br/';
    frame=node;
    $('alphaHint').textContent='Loading player…';
    node.addEventListener('load',()=>{
      if(node!==frame)return;
      clearTimeout(timer);
      $('alphaHint').textContent='Play and adjust volume here.'
    },{once:true});
    timer=setTimeout(()=>{$('alphaHint').textContent='Still waiting? Try Reload.'},12000);
    slot.append(node)
  }
  function open(){
    if(frame)return expand();
    if(form.open)form.close();
    selectRx(paulista,alphaHz);
    panel.hidden=false;
    load();update();state('Player','on');expand()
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

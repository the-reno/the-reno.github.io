'use strict';
const $=id=>document.getElementById(id);
const paths={
 play:'M6 4 19 12 6 20Z',reload:'M20 5v6h-6M20 11a8 8 0 1 0-2 7',
 heart:'M20.5 5.2C18.1 2.8 14.5 3.4 12 6.1 9.5 3.4 5.9 2.8 3.5 5.2-1.3 10.5 6.5 17.1 12 21c5.5-3.9 13.3-10.5 8.5-15.8Z',
 search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 16l5 5',
 pin:'M19.4 10C19.4 15 12 22 12 22S4.6 15 4.6 10a7.4 7.4 0 1 1 14.8 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 info:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 11v5M12 7.4v.45',
 down:'M6 9l6 6 6-6',x:'M5 5l14 14M19 5 5 19',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
 fit:'M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5',
 world:'M21.6 12a9.6 9.6 0 1 1-19.2 0 9.6 9.6 0 1 1 19.2 0ZM2.4 12h19.2M12 2.4c-5 5-5 14.2 0 19.2 5-5 5-14.2 0-19.2Z',
 prev:'M5 5v14M19 5 9 12l10 7Z',next:'M19 5v14M5 5l10 7-10 7Z',
 power:'M12 2v10M6.3 5.5a8.7 8.7 0 1 0 11.4 0',external:'M9 5H4v15h15v-5M13 4h7v7M20 4 10 14'
};
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(name==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'}
document.querySelectorAll('[data-ic]').forEach(x=>x.innerHTML=icon(x.dataset.ic));
const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
let alertTimer;
function notify(s){
  clearTimeout(alertTimer);$('toast').textContent=s;$('toast').hidden=false;
  alertTimer=setTimeout(()=>$('toast').hidden=true,4100);
}
function read(key,d){try{return JSON.parse(localStorage.getItem('ronu.sdr.'+key))??d}catch{return d}}
function save(key,val){try{localStorage.setItem('ronu.sdr.'+key,JSON.stringify(val))}catch{notify('Your browser blocked local storage.')}}

const hz=101700000,band={low:87500000,high:108000000,step:100000};
const station={city:'São Paulo',country:'BR',lat:-23.55,lon:-46.633,direct:true};
const official=createAlphaPanel();
function state(text,light=''){
  $('state').textContent=text;
  $('lamp').className=light;
  const active=official.active();
  const power=$('power');
  power.classList.toggle('play',active);
  power.querySelector('span').textContent=active?'Off':'On';
  power.title=active?'Stop Alpha FM':'Listen to Alpha FM';
  power.setAttribute('aria-label',power.title);
  $('officialAlpha').title=active?'Show player':'Listen to Alpha FM';
  $('officialAlpha').setAttribute('aria-label',$('officialAlpha').title)
}
$('power').onclick=()=>official.active()?official.destroy():official.open();
for(const id of ['officialAlpha','volume','read','station','mapStation','notebookStation']){
  $(id).onclick=official.open
}
$('reconnect').onclick=$('tune').onclick=official.reconnect;
state('Off');
const map=createMap($('world'),official.open,official.open,(_area,_count,zoom)=>{
  $('minus').disabled=zoom<=1.001;$('plus').disabled=zoom>=89.9
});
map.update([station],station,'all');
function notebook(open){
  const label=open?'Hide notebook':'Show map and notes';
  $('fold').setAttribute('aria-expanded',String(open));
  $('fold').setAttribute('aria-label',label);
  $('fold').title=label;
  $('book').hidden=!open
}
$('fold').onclick=()=>notebook($('book').hidden);
$('home').onclick=()=>{notebook(true);map.world()};
$('overview').onclick=$('fit').onclick=()=>map.world();
$('plus').onclick=()=>map.zoom(2);$('minus').onclick=()=>map.zoom(.5);
$('pin').onclick=$('locate').onclick=()=>{notebook(true);map.focus(station)};

// Retain every previously saved station. Only Alpha is shown on this dial.
const saved=read('saved',[]);
let favorite=read('favoriteAlpha',Array.isArray(saved)&&saved.some(s=>s?.station==='alpha-fm'));
function renderFavorite(){
  for(const button of [$('love'),$('saveStation')]){
    button.setAttribute('aria-pressed',String(favorite));
    button.title=favorite?'Remove Alpha FM from favorites':'Save Alpha FM';
    button.setAttribute('aria-label',button.title)
  }
  $('savedList').firstElementChild.classList.toggle('active',favorite)
}
$('love').onclick=$('saveStation').onclick=()=>{
  favorite=!favorite;save('favoriteAlpha',favorite);renderFavorite()
};
renderFavorite();
$('today').textContent=new Date().toLocaleDateString('en-US',{day:'2-digit',month:'short',year:'numeric'}).replace(',','').toUpperCase();
$('notes').value=read('notes','');
$('notes').oninput=()=>save('notes',$('notes').value);
addEventListener('pagehide',e=>{if(!e.persisted)official.destroy()});

function drawDial(){
  const c=$('dial'),w=c.clientWidth,h=c.clientHeight,dpr=Math.min(2,devicePixelRatio||1);
  if(!w||!h)return;
  c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);
  const ctx=c.getContext('2d');ctx.scale(dpr,dpr);
  const p=limit((hz-band.low)/(band.high-band.low),0,1),pos=6+(w-12)*p;
  $('needle').style.left=pos+'px';
  const count=(band.high-band.low)/band.step;
  const choices=[1,2,5,10,20,25,50,100,200,500,1000,2000,5000,10000,20000,50000,1e5,2e5,5e5,1e6];
  const major=choices.find(n=>n>=count*(w<340?49:61)/w)||1e7;
  const minor=major%10===0?major/10:major%5===0?major/5:major%2===0?major/2:1;
  const gap=(w-12)/count;
  const x0=band.low/band.step;
  const size=Math.max(9,Math.min(Math.floor(h*.46),w<320?11:w<510?12:14));
  ctx.font='650 '+size+'px DM, sans-serif';ctx.textAlign='center';
  ctx.shadowColor='#d39a5860';ctx.shadowBlur=2;
  for(let a=Math.ceil(x0/minor)*minor;a<=x0+count;a+=minor){
    const x=6+(a-x0)*gap;
    const tall=a%major===0,mid=!tall&&a%(major/2)===0;
    ctx.fillStyle=tall?'#f1dab5':mid?'#ddbc8d':'#b9976b';
    ctx.fillRect(Math.round(x),h*.065,tall?1.6:1,h*(tall?.41:mid?.29:.18));
    if(tall){
      const label=(a*band.step/1e6).toFixed(1).replace(/\.0$/,''),lw=ctx.measureText(label).width;
      if(x>lw/2&&x<w-lw/2)ctx.fillText(label,x,h*.91)
    }
  }
}
new ResizeObserver(drawDial).observe($('scale'));
document.fonts.ready.then(drawDial);

'use strict';
const $=id=>document.getElementById(id);
const paths={
 play:'M6 4 19 12 6 20Z',reload:'M20 5v6h-6M20 11a8 8 0 1 0-2 7',
 pin:'M19.4 10C19.4 15 12 22 12 22S4.6 15 4.6 10a7.4 7.4 0 1 1 14.8 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 next:'M19 5v14M5 5l10 7-10 7Z'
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
const official=createAlphaPanel();
function state(text,light=''){
  $('state').textContent=text;
  $('lamp').className=light;
  $('alphaPanel').dataset.signal=light||'off';
  $('dashboard').classList.toggle('powered',official.active());
  $('reconnect').disabled=!official.active()
}
for(const id of ['officialAlpha','read','station','rideStation','volume','tune']){
  const trigger=$(id);
  trigger.setAttribute('aria-controls','alphaPanel');
  trigger.onclick=()=>official.open(trigger);
}
$('reconnect').onclick=official.reconnect;
$('alphaStop').onclick=official.destroy;
official.connect();

const journal=$('journal'),fold=$('fold'),spread=$('spread'),book=$('book');
const gentle=matchMedia('(prefers-reduced-motion: reduce)');
function notebook(open){
  if(open===journal.open)return;
  const label=open?'Close notebook':'Open driver’s notebook';
  const trigger=$('driveTools').hidden?fold:$('driveNotes');
  const cover=open?trigger.getBoundingClientRect():null;
  $('driveNotes').setAttribute('aria-expanded',String(open));
  fold.title=label;
  fold.setAttribute('aria-expanded',String(open));
  fold.setAttribute('aria-label',label);
  if(open){
    // A real modal keeps tab navigation on the two pages and leaves the player running.
    official.fold();
    fold.removeAttribute('aria-haspopup');
    spread.prepend(fold);
    book.hidden=false;
    journal.showModal();
    journal.scrollTop=0;
    if(!gentle.matches){
      const r=book.getBoundingClientRect();
      const x=cover.x+cover.width/2-r.x-r.width/2;
      const y=cover.y+cover.height/2-r.y-r.height/2;
      const scale=Math.min(.66,cover.width/r.width);
      book.animate([
        {transform:`translate(${x}px,${y}px) perspective(1100px) rotateX(36deg) scale(${scale})`,opacity:.45},
        {transform:'none',opacity:1}
      ],{duration:380,easing:'cubic-bezier(.2,.76,.24,1)'});
    }
  }else{
    journal.close();
    book.hidden=true;
    document.querySelector('.notebook').append(fold);
    fold.setAttribute('aria-haspopup','dialog');
    trigger.focus({preventScroll:true});
  }
}
fold.onclick=()=>notebook(!journal.open);
$('driveNotes').onclick=()=>notebook(true);
journal.oncancel=e=>{e.preventDefault();notebook(false)};
journal.onclick=e=>{if(e.target===journal)notebook(false)};
$('notebookStation').onclick=()=>{notebook(false);official.open()};
const snapshot=$('snapshot'),prints=[$('rubaiyat'),$('dinhos')];
let photograph=0;
function showPhoto(i){
  photograph=i;
  const image=prints[i].querySelector('img');
  $('enlargement').src=image.src;
  $('enlargement').alt=image.alt;
  if(!snapshot.open)snapshot.showModal()
}
prints.forEach((button,i)=>button.onclick=()=>showPhoto(i));
$('otherPhoto').onclick=()=>showPhoto(1-photograph);
$('closePhoto').onclick=()=>snapshot.close();
snapshot.onclick=e=>{if(e.target===snapshot)snapshot.close()};
snapshot.onkeydown=e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();showPhoto(1-photograph)
  }
};
$('notes').value=read('notes','');
$('notes').oninput=()=>save('notes',$('notes').value);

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

'use strict';
const $=id=>document.getElementById(id);
const paths={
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
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(['prev','next'].includes(name)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'}
document.querySelectorAll('[data-ic]').forEach(x=>x.innerHTML=icon(x.dataset.ic));
const nfc=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const locales=new Intl.DisplayNames(['en-US'],{type:'region'});
const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
let alertTimer;
function notify(s){
  clearTimeout(alertTimer);$('toast').textContent=s;$('toast').hidden=false;
  alertTimer=setTimeout(()=>$('toast').hidden=true,4100);
}
function read(key,d){try{return JSON.parse(localStorage.getItem('ronu.sdr.'+key))??d}catch{return d}}
function save(key,val){try{localStorage.setItem('ronu.sdr.'+key,JSON.stringify(val))}catch{notify('Your browser blocked local storage.')}}
// Older favorites used the operator URL. New ones can survive a host change.
const findRx=id=>catalog.find(id);
const alphaFM=saoStations.find(s=>s.key==='alpha-fm'),alphaHz=alphaFM.hz;
const paulista=dxSites.find(r=>r.id===alphaFM.receivers[0]);
const stationAt=(r,h)=>r===paulista?saoStations.find(s=>s.hz===h):
  h===alphaHz&&alphaFM.receivers.includes(r?.id)?alphaFM:null;
const localLabel=(r,h)=>stationAt(r,h)?.name||'';
const service=r=>r.dx?'FM-DX':r.open?'OpenWebRX':'KiwiSDR';
for(const r of dxSites){r.dx=true;r.types=['FM'];directory.push(r)}
function prepareReceiver(r){
  r.kind??=r.dx?'fm-dx':r.types?'openwebrx':'kiwi';
  r.open=r.kind==='openwebrx';r.types??=['AM','SW'];r.id??=r.url;r.region=locales.of(r.country);
  r.direct=r.url.startsWith('https:')&&!r.unlisted;r.term=nfc([r.city,r.region,r.country,r.name,r.types.join(' '),r.types.includes('SW')?'shortwave short wave OC ondas curtas':'',r.country==='BR'?'brasil':'',service(r),r.dx?'fmdx':'',r===paulista?'sp paulista':'' ].join(' '));
  return r
}
const catalog=receiverCatalog(directory.map(prepareReceiver),prepareReceiver,alphaFM.receivers,read);
const signals=signalReport();
const receivers=catalog.sites;
// Keep presets saved by earlier versions of the dial.
function localizePreset(p){
  if(!p||typeof p!=='object')return {};
  const site=findRx(p.id);
  if(p.station===alphaFM.key||stationAt(site,p.hz)===alphaFM){
    return {...p,id:paulista.id,station:alphaFM.key,hz:alphaHz,label:'101.7 MHz',profile:null}
  }
  if(site)p.id=site.id;
  if(p.profile?.name==='OC')p.profile.name='SW';
  if(typeof p.label==='string')p.label=p.label.replace(',','.');
  return p
}
const savedFreq=read('saved',[]);
let fav=Array.isArray(savedFreq)?savedFreq.map(localizePreset)
  .filter((p,i,list)=>findRx(p.id)&&Number.isFinite(p.hz)&&
    (!p.station||list.findIndex(other=>other.station===p.station)===i)):[];
function slots(){
  const used=new Set(fav.map(p=>p.slot));
  for(const p of fav)if(p.slot==null){
    for(let k=0;k<6;k++)if(!used.has(k)){p.slot=k;used.add(k);break}
  }
  fav.sort((a,b)=>(a.slot??7)-(b.slot??7))
}
slots();
const initial=location.hash==='#alpha-fm'?{id:paulista.id,hz:alphaHz}:localizePreset(read('last',{}));
let rx=findRx(initial.id)||paulista, hz=0, band, directFilter='all', vol=limit(+read('volume',55)||0,0,100);
let client=null,output=null,live=false,activeProfile=false,meter=null,scanning=null,checking=false,antenna=null;
const btns=[],form=$('drawer'),search=$('query');
const official=createAlphaPanel();
const map=createMap($('world'),r=>selectRx(r),items=>showReceivers(items,'Nearby receivers'),(area,n,z)=>{
  $('where').textContent=area;$('total').textContent=n+(n===1?' receiver':' receivers');
  $('minus').disabled=z<=1.001;$('plus').disabled=z>=89.9;
});
function pins(){map.update(receivers,antenna||rx,directFilter)}
function filterPins(style){
  directFilter=style;
  for(let key of ['all','direct','outside'])$(key+'Pins').setAttribute('aria-pressed',String(style===key));
  pins()
}
for(let key of ['all','direct','outside'])$(key+'Pins').onclick=()=>{filterPins(key);map.world()};
function notebook(open){
  const label=open?'Hide notebook':'Show map, favorites and notes';
  $('fold').setAttribute('aria-expanded',String(open));
  $('fold').setAttribute('aria-label',label);
  $('fold').title=label;
  $('book').hidden=!open;
}
$('fold').onclick=()=>notebook($('book').hidden);
$('home').onclick=()=>{notebook(true);filterPins('all');map.world()};
$('overview').onclick=$('fit').onclick=()=>map.world();
$('plus').onclick=()=>map.zoom(2);$('minus').onclick=()=>map.zoom(.5);
$('list').onclick=()=>showReceivers(receivers,'Receiver list');
$('pin').onclick=()=>{notebook(true);filterPins('all');map.focus(antenna||rx)};
$('choose').onclick=()=>showReceivers([rx,...receivers.filter(r=>r.id!==rx.id).sort((a,b)=>dist(a)-dist(b))],'Switch receiver',false);
function dist(r){return Math.hypot((r.lon-rx.lon)*Math.cos(rx.lat*Math.PI/180),r.lat-rx.lat)}
function presetBand(type){
  const amer=rx.lon<-31&&rx.country!=='IS';
  if(rx.dx)return {name:'FM',mode:'wfm',low:Math.round(rx.low*1e6),high:Math.round(rx.high*1e6),step:100000,start:stationAt(rx,alphaHz)?alphaHz:Math.round(limit(98.5,rx.low,rx.high)*1e6)};
  if(type==='FM')return {name:'FM',mode:'wfm',low:87500000,high:108000000,step:100000,start:rx.city==='Ulft'?89100000:98500000};
  if(type==='AM')return {name:'AM',mode:'am',low:amer?530000:531000,high:amer?1700000:1602000,step:amer?10000:9000,start:amer?1000000:999000};
  return {name:'SW',mode:'am',low:2300000,high:Math.min(26100000,rx.bands?.[1]||26100000),step:5000,start:6000000}
}
function typeOf(f){return f>=87500000&&f<=108000000?'FM':f<1800000?'AM':'SW'}
function decimals(b){return b.step>=100000?1:b.step>=10000?2:b.step>=1000?3:4}
function format(f,b=band){
  const mhz=b.name==='FM'||f>=30000000;
  const number=(f/(mhz?1e6:1e3)).toLocaleString('en-US',{minimumFractionDigits:mhz?1:0,maximumFractionDigits:mhz?decimals(b):2,useGrouping:false});
  return [number,mhz?'MHz':'kHz'];
}
function chooseBand(f,profile){
  if(rx.open&&profile&&Number.isInteger(f)&&Number.isInteger(profile.low)&&Number.isInteger(profile.high)&&
     profile.low>0&&profile.low<profile.high&&profile.high<1e10&&profile.low<=f&&f<=profile.high&&
     profile.step>0&&Number.isFinite(profile.step)&&/^(am|nfm|wfm|usb|lsb)$/.test(profile.mode)){
    band=profile;hz=f;activeProfile=false;return;
  }
  const type=rx.types.includes(typeOf(f))&&f?typeOf(f):rx.types[0];
  band=presetBand(type);hz=f&&f>=band.low&&f<=band.high?f:band.start;activeProfile=false;
}
function configure(low,high,f,mode){
  const old=hz, oldMode=band.mode, before=format(old).join(' ');
  stopSeek();activeProfile=true;
  const fm=mode==='wfm',am=mode==='am'&&f<=1800000;
  let step=fm?100000:am?presetBand('AM').step:mode==='nfm'?12500:mode==='am'?5000:1000;
  while(step>(high-low)/3&&step>100)step=Math.round(step/5);
  band={low,high,name:fm?'FM':am?'AM':mode==='am'?'SW':mode.toUpperCase(),mode,step};
  hz=Math.round(f);render();
  if(!checking&&(old!==hz||oldMode!==mode)){
    stop();openDialog('Different band in use');
    note('The receiver in '+rx.city+' can’t tune to '+before+' right now. Its current '+band.name+' range is '+format(low).join(' ')+' to '+format(high).join(' ')+'.');
    tools([['Tune to '+format(hz).join(' '),()=>{form.close();start()}],['Switch receiver',()=>showReceivers(receivers.filter(r=>r.direct&&r.id!==rx.id),'Direct receivers')]]);
  }
}
function state(label,light=''){
  $('state').textContent=label;$('lamp').className=light;
  const connected=!!client||official.active();
  $('power').classList.toggle('play',connected);
  $('power').innerHTML='<i>'+icon(rx.direct?'power':'external')+'</i><span>'+(connected?'Off':rx.direct?'On':'Open')+'</span>';
  $('power').title=official.active()?'Stop Alpha FM player':rx.direct?'Direct connection to '+(antenna||rx).name:'Open '+rx.name+' in a new tab';
  $('power').setAttribute('aria-label',rx.direct?(connected?'Power off':'Power on'):$('power').title);
  $('signal').textContent=live&&meter!==null?Math.round(meter)+(rx.dx?' dBf':rx.open?' dB':' dBm'):'';
}
function standby(){if(official.active())state('Player','on');else state(rx.direct?(activeProfile?'Band ready':'Off'):'Receiver site')}
function sameFreq(p){return !!p&&p.hz===hz&&(p.id===rx.id||!!p.station&&p.station===stationAt(rx,hz)?.key)}
function renderFav(){
  const saved=fav.some(sameFreq);
  drawNotebook(saved);
  $('love').setAttribute('aria-pressed',String(saved));$('love').title=saved?'Remove from favorites':'Add to favorites';
  $('love').setAttribute('aria-label',$('love').title);
  $('count').hidden=!fav.length;$('count').textContent=fav.length;
  btns.forEach((el,i)=>{
    const p=fav.find(p=>p.slot===i);
    el.classList.toggle('saved',!!p);el.classList.toggle('active',sameFreq(p));
    el.title=p?(localLabel(findRx(p.id),p.hz)||findRx(p.id).city)+' · '+p.label:'Save to preset '+(i+1);
    el.setAttribute('aria-label','Preset '+(i+1)+' · '+el.title)
  })
}
function showAntenna(){
  const site=antenna||rx;
  $('city').textContent=site.city;$('country').textContent=site.region;$('choose').title=site.name+' · Switch receiver';
}
function render(){
  showAntenna();
  $('bandText').textContent=band.name;$('band').textContent=band.name;
  $('modeText').textContent=official.active()?'WEB':rx.dx?'FM-DX':'SDR';
  $('station').hidden=rx!==paulista&&!stationAt(rx,hz);$('station').textContent=localLabel(rx,hz)||'Stations';
  $('alpha').setAttribute('aria-pressed',String(stationAt(rx,hz)===alphaFM));
  $('band').title=rx===paulista?'São Paulo stations':'Change band';
  $('band').setAttribute('aria-label',$('band').title);
  $('next').title=rx===paulista?'Next São Paulo station':'Next frequency';
  $('prev').title=rx===paulista?'Previous São Paulo station':'Previous frequency';
  const [s,u]=format(hz);$('number').textContent=s;$('unit').textContent=u;
  $('tune').style.setProperty('--angle',(((hz-band.low)/band.step)*10%360)+'deg');
  for(const el of [$('scale'),$('tune')]){
    el.setAttribute('aria-valuemin',band.low);el.setAttribute('aria-valuemax',band.high);
    el.setAttribute('aria-valuenow',hz);el.setAttribute('aria-valuetext',s+' '+u)
  }
  drawDial();renderFav();
}
function preset(){
  return localizePreset({id:rx.id,hz,profile:rx.open?band:null})
}
function remember(){
  if(location.hash==='#alpha-fm'&&(rx!==paulista||hz!==alphaHz))history.replaceState(null,'',location.pathname+location.search);
  save('last',preset())
}
function selectRx(r,f=0,profile=null){
  stop();rx=r;chooseBand(f,profile);render();standby();
  if(directFilter!=='all'&&(directFilter==='direct')!==r.direct)filterPins('all');
  else pins();
  map.focus(rx);
  remember()
}
function stop(){
  official.destroy();
  cancelTest();
  stopSeek();client?.close();client=null;output?.close();output=null;
  if(antenna){antenna=null;showAntenna();pins()}
  meter=null;checking=false;live=false;standby()
}
function external(){
  const u=new URL(rx.url);
  if(rx.dx)return u.href;
  if(rx.open)u.hash='freq='+hz+',mod='+band.mode;
  else u.searchParams.set('f',hz/1000+'am');
  return u.href;
}
function fail(reason,attempts){
  if(attempts&&stationAt(rx,hz)===alphaFM){
    stop();state('No signal');openDialog('No signal');
    $('officialAlpha').hidden=false;
    for(const a of attempts)note(a.site.city+' · '+a.error);
    tools([['Try again',()=>{form.close();start()}],['Check antennas',()=>{form.close();start(true)}]]);
    return
  }
  stop();state('Offline');openDialog('Receiver unavailable');
  note(reason+' '+rx.city+' · '+rx.name);
  if(rx.dx){
    note('This receiver is shared. You can also try '+(hz/1e6).toFixed(1)+' MHz on the operator’s site.');
  }
  tools([['Try another receiver',()=>showReceivers(receivers.filter(r=>r.direct&&r.id!==rx.id),'Direct receivers')],['Operator’s site',external()]])
}
function start(probe=false){
  cancelTest();
  if(client||official.active()){stop();return}
  if(!rx.direct){window.open(external(),'_blank','noopener,noreferrer');return}
  checking=probe;live=false;
  if(!probe){
    try{output=radioOutput(vol/100);const out=output;out.ready.catch(()=>{if(output===out)fail('Enable audio in your browser.')})}
    catch{return fail('This browser doesn’t support audio playback.')}
  }
  const hooks={
    fail,band:configure,
    antenna(site,target){
      antenna=site;showAntenna();pins();
      if(site!==rx)notify('Trying '+site.city+' · '+format(target).join(' '))
    },
    notice:notify,decode:buf=>output.decode(buf),
    recovering(){live=false;meter=null;state('Reconnecting…','wait')},
    tuning(){live=false;meter=null;output?.clear();state('Tuning…','wait')},
    signal(v){if(!Number.isFinite(v))return;meter=v;if(live)state(scanning?'Seeking…':'Receiving','on')},
    audio(samples,sr){
      if(!output||!client||checking)return;
      if(output.play(samples,sr,!!stationAt(rx,hz))===false){
        if(live||$('state').textContent!=='Tap to resume'){
          live=false;state('Tap to resume','wait')
        }
        return
      }
      if(!live){live=true;state('Receiving','on');remember()}
    },
    probe:probe?data=>{
      stop();
      if(rx.dx){
        if(data.results.length>1&&stationAt(rx,hz)===alphaFM){
          state('Checked');openDialog('Alpha FM · Antennas');
          for(const a of data.results){
            if(a.error){note(a.site.city+' · '+a.error);continue}
            const status=a.hz===hz?(a.pi===alphaFM.pi?'Alpha FM confirmed':'Station ID unconfirmed'):
              a.restricted?'Locked':a.users>1?'In use':a.users===1?'Available':'Online, listener count unavailable';
            note(a.site.city+' · '+a.frequency+' MHz · '+status)
          }
          note('Checked without changing either frequency.');
          tools([['Tune Alpha FM',()=>{form.close();start()}]]);
          return
        }
        data=data.results[0];
        if(data.error)return fail(data.error);
        const availability=data.restricted?'Locked':data.users>1?'In use':data.users===1?'No other listeners':'Shared';
        state('Checked');notify(rx.city+' · '+data.frequency+' MHz'+(data.ps?' · '+data.ps:'')+' · '+availability);return
      }
      state('Band confirmed');notify('Receiver available · '+rx.city+' · '+band.name)
    }:null
  };
  client=rx.dx?connectFM(rx,hz,hooks):connectSDR(rx,hz,hooks);
  state(probe?'Checking…':navigator.onLine?'Connecting…':'Reconnecting…','wait');
}
$('power').onclick=()=>start();
addEventListener('pagehide',e=>{if(!e.persisted)stop()});
function setVolume(v){
  vol=Math.round(limit(v,0,100));$('volume').style.setProperty('--angle',(vol*2.8-140)+'deg');
  $('volume').setAttribute('aria-valuenow',vol);$('volume').title=vol+'%';
  $('volLabel').textContent=vol?'Vol '+vol:'Mute';
  output?.level(vol/100);save('volume',vol);
}
function stopSeek(){
  if(!scanning)return;
  clearTimeout(scanning.timer);scanning=null;if(live)state('Receiving','on')
}
function setFreq(f,seek=false){
  if(!seek)stopSeek();
  if(!Number.isFinite(f)||f<band.low||f>band.high)return false;
  if(official.active()&&Math.round(f)!==alphaHz)stop();
  if(client&&!client.tune(f))return false;
  hz=Math.round(f);meter=null;output?.clear();$('signal').textContent='';
  render();if(!seek)remember();return true
}
function adjacent(d){
  const {step,low,high}=band;
  let n=(d>0?Math.floor(hz/step+1):Math.ceil(hz/step-1))*step;
  return n>high?Math.ceil(low/step)*step:n<low?Math.floor(high/step)*step:n;
}
function seek(d){
  if(rx===paulista){
    const verified=saoStations.filter(s=>signals.get(s.hz));
    const options=verified.length?verified:saoStations;
    const list=d>0?options:options.slice().reverse();
    if(list.length===1&&list[0].hz===hz)return stationMenu();
    setFreq((list.find(p=>(p.hz-hz)*d>0)||list[0]).hz);return
  }
  if(rx.dx){setFreq(adjacent(d));return}
  if(scanning){stopSeek();remember();return}
  if(!live||meter===null){setFreq(adjacent(d));return}
  const job=scanning={timer:0,values:[],origin:hz,peak:-Infinity,best:hz};
  const max=Math.min(20,Math.floor((band.high-band.low)/band.step));
  function check(){
    if(scanning!==job)return;
    if(meter!==null){
      if(meter>job.peak){job.peak=meter;job.best=hz}
      if(job.values.length>=2&&meter>Math.min(...job.values)+8){
        stopSeek();remember();return
      }
    }
    job.values.push(meter??Infinity);
    if(job.values.length>=max||adjacent(d)===job.origin){
      const best=job.best;stopSeek();setFreq(best);notify('Scan complete · '+format(best).join(' '));return
    }
    advance()
  }
  function advance(){state('Seeking…','on');setFreq(adjacent(d),true);job.timer=setTimeout(check,550)}
  advance()
}
$('prev').onclick=()=>seek(-1);$('next').onclick=()=>seek(1);
for(const [el,d] of [[$('prev'),-1],[$('next'),1]])el.title=d<0?'Previous frequency · seek when on':'Next frequency · seek when on';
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
      const label=format(a*band.step)[0].replace(/\.0$/,''),lw=ctx.measureText(label).width;
      if(x>lw/2&&x<w-lw/2)ctx.fillText(label,x,h*.91)
    }
  }
}
new ResizeObserver(drawDial).observe($('scale'));
document.fonts.ready.then(drawDial);
function controls(el,kind){
  let drag=null,past;
  const adjust=d=>kind==='volume'?setVolume(vol+d*3):setFreq(adjacent(d));
  function motion(e){
    if(!drag)return;
    const rect=el.getBoundingClientRect(),dx=e.clientX-drag.x,dy=drag.y-e.clientY;
    if(kind==='scale'){
      const f=band.low+limit((e.clientX-rect.left-6)/(rect.width-12),0,1)*(band.high-band.low);
      const n=Math.round(f/band.step)*band.step;if(n!==hz)setFreq(limit(n,band.low,band.high))
    }else if(kind==='volume')setVolume(drag.vol+(dx+dy)*.55);
    else {
      const n=Math.round((dx+dy)/6);if(n!==past){setFreq(limit(drag.hz+n*band.step,band.low,band.high));past=n}
    }
  }
  el.onpointerdown=e=>{
    if(kind==='volume'&&official.active()){official.expand();return}
    el.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,vol,hz};past=0;motion(e)
  };
  el.onpointermove=motion;el.onlostpointercapture=()=>drag=null;
  el.onkeydown=e=>{
    if(kind==='volume'&&official.active()){
      if(['Enter',' '].includes(e.key)||e.key.startsWith('Arrow')){e.preventDefault();official.expand()}
      return
    }
    if(e.key.startsWith('Arrow')){e.preventDefault();adjust(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)}
    else if(e.key==='Enter'&&kind!=='volume')frequencyDialog();
  };
  el.addEventListener('wheel',e=>{
    if(kind==='volume'&&official.active())return;
    e.preventDefault();adjust(e.deltaY>0?-1:1)
  },{passive:false});
}
for(const k of ['volume','tune','scale'])controls($(k),k);

function element(tag,cl,text){
  const n=document.createElement(tag);if(cl)n.className=cl;if(text)n.textContent=text;return n
}
const results=$('results');
let listChange=null,signalChange=null,testing=null;
function cancelTest(){
  testing?.close();testing=null
}
function openDialog(title,placeholder=''){
  cancelTest();listChange=signalChange=null;
  $('officialAlpha').hidden=true;
  $('signalBar').hidden=$('signalFoot').hidden=true;
  $('networkBar').hidden=$('listFoot').hidden=true;
  $('drawerTitle').textContent=title;$('filter').hidden=!placeholder;search.value='';search.type='search';
  search.placeholder=placeholder;search.setAttribute('aria-label',placeholder||'Search');
  search.inputMode='text';search.oninput=search.onkeydown=null;results.replaceChildren();results.scrollTop=0;
  if(!form.open)form.showModal();
  if(placeholder&&matchMedia('(pointer:fine)').matches)search.focus()
}
function note(msg){results.append(element('p','note',msg))}
function tools(actions){
  const bar=element('div','tools');
  for(const [str,action] of actions){
    const link=typeof action==='string',btn=element(link?'a':'button','',str);
    if(link){btn.href=action;btn.target='_blank';btn.rel='noopener noreferrer'}else btn.onclick=action;
    bar.append(btn)
  }
  results.append(bar)
}
function row(name,more,suffix,fn,direct=true){
  const button=element('button','item'),desc=element('span','desc');
  desc.append(element('strong','',name),element('small','',more));
  button.append(element('b',direct?'dot':'dot web'),desc,element('em','',suffix));button.onclick=fn;results.append(button);return button
}
function selectPaulista(f){
  if(form.open)form.close();
  if(rx===paulista){
    if(f!==hz&&!setFreq(f))return;
    filterPins('all');map.focus(rx)
  }else selectRx(paulista,f);
}
function stationRow(st){
  const hit=signals.get(st.hz);
  const details=hit?(findRx(hit.id)?.city||'São Paulo')+' · '+hit.sig+' dBf · '+hit.pi:'Signal unconfirmed';
  const rowEl=row(st.name,details,(st.hz/1e6).toFixed(1)+' FM',()=>selectPaulista(st.hz));
  rowEl.classList.add(hit?'confirmed':'unconfirmed');
  if(hit)rowEl.title='RDS confirmed at '+new Date(hit.time).toLocaleTimeString('en-US');
  if(rx===paulista&&st.hz===hz)rowEl.classList.add('current')
}
function stationMenu(){
  openDialog('São Paulo stations');
  const all=$('allStations'),verified=$('verifiedStations'),test=$('testAlpha'),date=$('signalDate');
  $('signalBar').hidden=$('signalFoot').hidden=false;
  $('officialAlpha').hidden=false;
  let showAll=false,message='';
  function paint(rows=true){
    if(rows){
      const top=results.scrollTop;
      const confirmed=saoStations.filter(s=>signals.get(s.hz));
      results.replaceChildren();
      verified.textContent='Confirmed · '+confirmed.length;
      verified.setAttribute('aria-pressed',String(!showAll));all.setAttribute('aria-pressed',String(showAll));
      const list=showAll?saoStations:confirmed;
      for(const s of list)stationRow(s);
      if(!list.length)results.append(element('p','signalEmpty',signals.busy?'Checking the latest report…':'No recent RDS confirmation. Try Alpha FM or open All 14 to tune manually.'));
      results.scrollTop=top;
    }
    test.disabled=!!client||official.active();
    test.textContent=testing?'Cancel test':'Test Alpha FM';
    $('refreshSignals').disabled=signals.busy||!!testing;
    date.textContent=message||signals.status();
  }
  all.onclick=()=>{showAll=!showAll;paint()};
  verified.onclick=()=>{showAll=false;paint()};
  $('refreshSignals').onclick=()=>{message='';signals.refresh(true)};
  test.onclick=()=>{
    if(testing){cancelTest();message='';paint();return}
    if(client||official.active())return;
    message='Testing 101.7 MHz…';
    testing=connectFM(paulista,alphaHz,{
      test(m){
        cancelTest();message=m.site.city+' · '+m.pi+' · '+Math.round(m.sig)+' dBf';
        showAll=false;signals.observed(alphaHz,m)
      },
      fail(reason,attempts){
        cancelTest();
        message=attempts?.every(a=>/listener|locked/i.test(a.error))?'Both antennas in use':'101.7 MHz unconfirmed';
        signals.observed(alphaHz,null)
      }
    });
    paint(false)
  };
  signalChange=paint;
  signals.refresh();
  paint();results.querySelector('.current')?.scrollIntoView({block:'nearest'})
}
function showReceivers(items,title='Stations and receivers',sort=true){
  openDialog(title,'Station, city, frequency or band');
  const globalList=items===receivers,netButtons=$('networks').querySelectorAll('button');
  let network='all',area=false,sorted=[],limitRows=60;
  function updateMeta(){
    $('listDate').textContent=catalog.status(network);
    $('refreshList').disabled=catalog.busy
  }
  function getSites(){
    const choices=area?map.visible():items;
    sorted=sort?choices.slice().sort((a,b)=>Number(b.direct)-Number(a.direct)||
      Number(!!a.locked)-Number(!!b.locked)||a.city.localeCompare(b.city,'en-US')):choices;
  }
  function fill(keepPosition=false){
    const offset=keepPosition?results.scrollTop:0;
    if(!keepPosition)limitRows=60;
    const query=nfc(search.value).replaceAll(',','.').replace(/\s*mhz\b/g,'');
    const terms=query.split(/\s+/);
    const found=sorted.filter(r=>(network==='all'||r.kind===network)&&terms.every(k=>r.term.includes(k)));
    results.replaceChildren();
    const includeSP=sorted.includes(paulista)&&(network==='all'||network==='fm-dx');
    const local=includeSP?saoStations.filter(s=>{
      if(!signals.get(s.hz))return false;
      if(!query)return sort&&s.hz===alphaHz&&title!=='Receiver list';
      const key=nfc(s.name+' '+(s.hz/1e6)+' '+s.hz/100000+' FM São Paulo SP Brazil Brasil');
      return terms.every(t=>key.includes(t))
    }):[];
    if(globalList){
      const n=found.length+local.length;
      $('listCount').textContent=n.toLocaleString('en-US')+(local.length?(n===1?' result':' results'):(n===1?' receiver':' receivers'));
      $('viewOnly').setAttribute('aria-pressed',String(area));
      for(const b of netButtons)b.setAttribute('aria-pressed',String(network===b.dataset.network));
      updateMeta()
    }
    if(includeSP&&query&&['sao paulo','alpha','alpha fm','101.7','1017','sp'].includes(query)){
      tools([['São Paulo stations',stationMenu]]);
      if(!found.length&&!local.length){note('No confirmed signal for this search.');return}
    }
    if(!found.length&&!local.length){note('No matching receivers.');tools([['Show all',()=>showReceivers(receivers,'Receiver list')]]);return}
    for(const s of local)stationRow(s);
    const group=found.length>1&&found.length<130;
    if(group){
      const cc=found[0].country;
      if(found.every(r=>r.country===cc)){
        tools([['Show '+found[0].region+' on map',()=>{form.close();filterPins('all');map.region(found)}]]);
      }
    }
    for(const r of found.slice(0,limitRows)){
      const desc=service(r)+(r.dx?'':' · '+r.types.join(' / '))+(r.name!==r.city?' · '+r.name:'');
      const action=!r.direct?'Open ↗':r.locked?'Locked':'Direct';
      const item=row(r.city+' · '+r.region,desc,action,()=>{
        form.close();selectRx(r)
      },r.direct);
      if(r.id===rx.id)item.classList.add('current')
    }
    if(found.length>limitRows)tools([['Show more',()=>{limitRows+=60;fill(true)}]]);
    results.scrollTop=offset
  }
  if(globalList){
    $('networkBar').hidden=$('listFoot').hidden=false;
    $('viewOnly').onclick=()=>{area=!area;getSites();fill()};
    for(const b of netButtons)b.onclick=()=>{network=b.dataset.network;fill()};
    $('refreshList').onclick=()=>catalog.refresh(true);
    listChange=changed=>{if(changed){getSites();fill(true)}else updateMeta()}
  }
  signalChange=changed=>{if(changed)fill(true)};
  search.oninput=()=>fill();search.onkeydown=e=>{if(e.key==='Enter')results.querySelector('button.item')?.click()};getSites();fill()
}
// The notebook and the push buttons share the same presets and current dial.
function recall(p){
  if(p.id===rx.id&&p.hz>=band.low&&p.hz<=band.high){
    if(p.hz!==hz&&!setFreq(p.hz))return;
    if(directFilter!=='all'&&(directFilter==='direct')!==rx.direct)filterPins('all');
    map.focus(rx)
  }else selectRx(findRx(p.id),p.hz,p.profile)
}
function drawNotebook(saved){
  const list=$('savedList');
  const active=document.activeElement;
  const keepFocus=list.contains(active);
  const before=list.scrollTop;
  const rows=document.createDocumentFragment();
  for(const p of fav){
    const r=findRx(p.id);
    const line=element('div','entry'+(sameFreq(p)?' active':''));
    const label=localLabel(r,p.hz)||r.city;
    const pick=element('button','pick');
    pick.title=label+' · '+r.region+' · '+p.label;
    pick.setAttribute('aria-label','Tune '+pick.title);
    pick.setAttribute('aria-current',String(sameFreq(p)));
    pick.append(element('span','',label),element('em','',p.label));
    pick.onclick=()=>recall(p);
    const remove=element('button','remove');
    remove.title='Remove '+label+' from favorites';
    remove.setAttribute('aria-label',remove.title);
    remove.innerHTML=icon('heart');
    remove.onclick=()=>{
      fav=fav.filter(x=>x!==p);slots();save('saved',fav);renderFav();
      notify('Removed '+label+' from favorites')
    };
    line.append(element('span','index',p.slot==null?'·':String(p.slot+1).padStart(2,'0')),pick,remove);
    rows.append(line)
  }
  if(!saved){
    const line=element('div','entry add');
    const add=element('button','pick');
    add.append(element('span','','Save '+(localLabel(rx,hz)||rx.city)),element('em','',format(hz).join(' ')));
    add.onclick=()=>favorite();
    line.append(element('span','index','+'),add);
    rows.append(line)
  }
  list.replaceChildren(rows);list.scrollTop=before;
  if(keepFocus)(list.querySelector('.active .pick')||list.querySelector('.pick'))?.focus({preventScroll:true})
}
function showFavorites(){
  openDialog('Favorites');
  if(!fav.length){note('Tap the heart to save a frequency. The first six favorites also appear on the radio’s preset buttons.');return}
  for(const p of fav){
    const r=findRx(p.id);
    row(localLabel(r,p.hz)||r.city+' · '+r.region,r.name,p.label,()=>{form.close();recall(p)},r.direct)
  }
}
function favorite(i=-1){
  const p={...preset(),label:format(hz).join(' ')};
  if(i>=0){
    if(fav.some(sameFreq)){notify('Already in favorites.');return}
    p.slot=i;fav.push(p)
  }else if(fav.some(sameFreq))fav=fav.filter(s=>!sameFreq(s));
  else fav.push(p);
  slots();save('saved',fav);renderFav();
  notify(fav.some(sameFreq)?'Added to favorites · '+p.label:'Removed from favorites')
}
for(let i=0;i<6;i++){
  const b=element('button','key',String(i+1));$('memories').append(b);btns.push(b);
  b.onclick=()=>{
    const p=fav.find(p=>p.slot===i);if(!p){favorite(i);return}
    if(p.id===rx.id&&p.hz>=band.low&&p.hz<=band.high){setFreq(p.hz);return}
    const wasLive=live;selectRx(findRx(p.id),p.hz,p.profile);
    if(wasLive&&rx.direct&&!rx.dx)start()
  }
}
function frequencyDialog(){
  const [s,u]=format(hz);
  openDialog('Frequency in '+u,s);search.inputMode='decimal';
  const divisor=u==='MHz'?1e6:1e3;
  const hint='Range '+(band.low/divisor).toLocaleString('en-US',{maximumFractionDigits:6,useGrouping:false})+' to '+(band.high/divisor).toLocaleString('en-US',{maximumFractionDigits:6,useGrouping:false})+' '+u;
  note(hint);
  const apply=()=>{
    const v=Number(search.value.trim().replace(',','.'))*divisor;
    if(!setFreq(Math.round(v))){results.querySelector('p').textContent=rx.dx&&client&&v<=band.high&&v>=band.low?'Receiver in use. The frequency is unchanged.':'Out of range. '+hint;search.focus();return}
    form.close()
  };
  tools([['Tune',apply]]);search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();apply()}};search.focus();
}
function bandPicker(){
  if(rx===paulista)return stationMenu();
  if(rx.dx)return showReceivers(receivers.filter(r=>r.dx),'FM-DX receivers');
  openDialog('Select band');
  if(rx.open&&client){
    note('This receiver sets a shared band. You can tune within it without affecting other listeners.');
    tools([['Switch receiver',()=>showReceivers(receivers)],['Operator’s site',external()]]);return
  }
  for(const key of rx.types){
    const b=presetBand(key);
    row(b.name,key==='FM'?'Frequency modulation':key==='AM'?'Medium wave':'Shortwave',format(b.low,b)[0]+' – '+format(b.high,b).join(' '),()=>{
      form.close();band=b;activeProfile=false;setFreq(b.start);if(!client)standby()
    })
  }
  if(rx.open)note('When you switch on the radio, the dial adjusts to the receiver’s active band.');
  tools([['All receivers',()=>showReceivers(receivers)]])
}
function about(){
  openDialog('About this receiver');
  if(official.active()){
    $('officialAlpha').hidden=false;
    note('Alpha FM · São Paulo · Official web player');
    note('Use the player for sound and volume. Minimize it to keep listening while you drive.');
    tools([['Switch to antenna',()=>{form.close();stop();start()}]]);
    return
  }
  const site=antenna||rx,alpha=stationAt(rx,hz)===alphaFM;
  note(site.city+' · '+site.region+' · '+service(site)+' · '+site.name);
  if(alpha){
    $('officialAlpha').hidden=false;
    note('Alpha FM · 101.7 MHz · RDS '+alphaFM.pi);
    note(fmPaths(rx,hz).map(r=>r.city).join(' → ')+'. The radio tries the next antenna if the first is busy or cannot confirm Alpha FM.')
  }
  if(rx.dx){
    note('Shared receiver. '+(rx.direct?'Ronu checks for other listeners when you switch on. If someone is already listening, you can only join them on the same frequency.':'Open the operator’s site to tune to '+(hz/1e6).toFixed(1)+' MHz. We haven’t confirmed availability yet.'));
    if(rx===paulista)note('Tap the station name for São Paulo. Confirmed stations had matching signal and RDS readings within the past hour. Checks run every 30 minutes. Shared antennas may become busy. Choose All 14 to tune manually.')
  }else note(rx.direct?'Access depends on available slots, the active band and the operator’s settings.':'This receiver uses HTTP. Select Open to tune in on the operator’s site in a new tab. Use that tab to control the audio and volume.');
  const actions=[];
  if(rx.open&&!client)actions.push(['Check band',()=>{form.close();start(true)}]);
  if(rx.dx&&rx.direct&&!client)actions.push([alpha?'Check antennas':'Check receiver',()=>{form.close();start(true)}]);
  if(alpha){
    for(const r of fmPaths(rx,hz))actions.push([r.city+' receiver',r.url])
  }else actions.push(['Receiver site',external()]);
  tools(actions);
  note('Each dot shows a receiver’s approximate location. Tap a group to zoom in, then a dot to select a receiver.');
  if(!rx.dx)note('Drag the needle or turn the tuning knob. When audio and signal strength are available, the arrows seek a stronger signal. Tap again to stop. Otherwise, each tap moves one step.');
  note('The heart saves a receiver and frequency in this browser. The first six favorites appear on the numbered presets.');
  note('Map by Natural Earth · FM-DX, Receiverbook and KiwiSDR via AetherSDR. The list refreshes every six hours. Availability may change.');
  tools([['FM-DX','https://servers.fmdx.org/'],['OpenWebRX',rx.source||'https://www.openwebrx.de/'],['KiwiSDR','https://kiwisdr.com/'],['AetherSDR','https://github.com/aethersdr/AetherSDR/blob/main/docs/kiwisdr-public-directory.md']])
}
$('alpha').onclick=()=>official.active()?official.expand():selectPaulista(alphaHz);
$('station').onclick=stationMenu;
addEventListener('hashchange',()=>{
  if(location.hash==='#alpha-fm'){stop();selectPaulista(alphaHz)}
  if(location.hash==='#receivers')showReceivers(receivers,'Receiver list');
  if(location.hash==='#sao-paulo')stationMenu()
});
form.addEventListener('close',()=>{
  cancelTest();signalChange=null;
  if(['#receivers','#sao-paulo'].includes(location.hash))history.replaceState(null,'',location.pathname+location.search)
});
$('info').onclick=about;
$('search').onclick=()=>showReceivers(receivers);
$('favorites').onclick=showFavorites;$('love').onclick=()=>favorite();$('read').onclick=frequencyDialog;
$('band').onclick=bandPicker;$('close').onclick=()=>form.close();
form.addEventListener('click',e=>{
  const r=form.getBoundingClientRect();
  if(e.target===form&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))form.close()
});
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||form.open||e.target===$('notes'))return;
  if(e.key==='/'){e.preventDefault();showReceivers(receivers)}
  if(e.key==='Escape')stopSeek()
});
const today=new Date();
$('today').textContent=today.toLocaleDateString('en-US',{day:'2-digit',month:'short',year:'numeric'}).replace(',','').toUpperCase();
$('notes').value=read('notes','');
$('notes').oninput=()=>save('notes',$('notes').value);
chooseBand(initial.hz,initial.profile);setVolume(vol);pins();render();standby();
signals.start(changed=>{if(form.open)signalChange?.(changed)});
if(location.hash==='#sao-paulo')stationMenu();
if(location.hash==='#favorites'||location.hash==='#favoritas')showFavorites();
if(location.hash==='#receivers')showReceivers(receivers,'Receiver list');
if(location.hash==='#alpha-fm')map.focus(rx);
catalog.start(changed=>{
  if(changed)pins();
  if(form.open)listChange?.(changed)
});


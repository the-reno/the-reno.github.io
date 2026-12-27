"use strict";
const $ = id => document.getElementById(id);
const icons = {
 pin:'<path d="M19.5 10c0 5.5-7.5 12-7.5 12S4.5 15.5 4.5 10a7.5 7.5 0 1 1 15 0Z"/><circle cx="12" cy="10" r="2.5"/>',
 sort:'<path d="M4 6h16M4 12h11M4 18h6"/>',
 check:'<path d="m5 12 4 4 10-10"/>',
 compass:'<circle cx="12" cy="12" r="9.5"/><path d="m16.2 7.8-2.6 5.8-5.8 2.6 2.6-5.8z"/>',
 heart:'<path d="M20.5 4.98a5.7 5.7 0 0 0-8.09.01l-.41.42-.41-.42a5.71 5.71 0 0 0-8.09 8.06l7.7 7.48a1.16 1.16 0 0 0 1.6 0l7.7-7.48a5.7 5.7 0 0 0 0-8.07Z"/>',
 search:'<circle cx="10.6" cy="10.6" r="7.55"/><path d="m16.2 16.2 5.1 5.1"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 radio:'<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M7.7 7.6a6.1 6.1 0 0 0 0 8.8m8.6-8.8a6.1 6.1 0 0 1 0 8.8M4.8 4.6a10.2 10.2 0 0 0 0 14.8M19.2 4.6a10.2 10.2 0 0 1 0 14.8"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 4.7a1.8 1.8 0 0 1 2.75-1.55l12.1 7.31a1.8 1.8 0 0 1 0 3.08l-12.1 7.31A1.8 1.8 0 0 1 5 19.3Z"/>',
 pause:'<g fill="currentColor" stroke="none"><rect x="5" y="4" width="5" height="16" rx="1.3"/><rect x="14" y="4" width="5" height="16" rx="1.3"/></g>',
 left:'<path d="m14.5 6-6 6 6 6"/>',right:'<path d="m9.5 6 6 6-6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',
 globe:'<circle cx="12" cy="12" r="9.7"/><ellipse cx="12" cy="12" rx="4.3" ry="9.7"/><path d="M2.3 12h19.4"/>',
 music:'<path d="M9 17.6V5l12-2v12.6"/><ellipse cx="5.75" cy="17.7" rx="3.25" ry="2.9"/><ellipse cx="17.75" cy="15.7" rx="3.25" ry="2.9"/>',
 previous:'<path fill="currentColor" d="m18 5-10 7 10 7zM5.5 5v14" stroke-width="2.5"/>',
 next:'<path fill="currentColor" d="m6 5 10 7-10 7zM18.5 5v14" stroke-width="2.5"/>',
 volume:'<path d="M11.5 4 6 8.5H2.5v7H6l5.5 4.5zM15.5 8.5a5.2 5.2 0 0 1 0 7M18.5 5.3a9.7 9.7 0 0 1 0 13.4"/>',
 silent:'<path d="M11.5 4 6 8.5H2.5v7H6l5.5 4.5zM16 9l6 6m0-6-6 6"/>',
 spin:'<path d="M21 12a9 9 0 1 1-9-9" stroke-width="2.4"/>',
 retry:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 2v6h-6"/>'
};
function icon(id){return '<svg aria-hidden="true" class="icon-'+id+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[id]+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(node=>node.outerHTML=icon(node.dataset.icon));
const esc = str=>String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const norm = val => (val||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const region = new Intl.DisplayNames(['pt-BR'],{type:'region'});
const english = new Intl.DisplayNames(['en'],{type:'region'});
const country = cc => region.of(cc);
const genres = {News:'Notícias',Sports:'Esportes',Variety:'Variada',Classical:'Clássica',Classics:'Clássicos',Latin:'Latina',Electronic:'Eletrônica',Talk:'Conversas',Ambient:'Ambiente',Chill:'Chill',Country:'Country'};
const genreName = g => genres[g]||g;
const locationText = s=>[s.city,country(s.cc)].filter(Boolean).join(', ');
function flag(cc){
  return flagSet.has(cc)?'<img alt="" class="flag" src="flags/'+cc.toLowerCase()+'.svg">':'<b class="iso" aria-hidden="true">'+cc+'</b>';
}
// Original typographic station tiles. Everything here is rendered locally.
function tile(s){
  const text=(word,size,y,color='#fff',weight=850,x=40,space=-1.5)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" letter-spacing="'+space+'" font-weight="'+weight+'" fill="'+color+'">'+esc(word)+'</text>';
  const svg=(bg,content)=>'<svg aria-hidden="true" viewBox="0 0 80 80" font-family="DM, sans-serif" text-anchor="middle"><path d="M0 0h80v80H0z" fill="'+bg+'"/>'+content+'</svg>';
  switch(s.name){
    case 'BBC World Service':return svg('#b31126',[0,1,2].map((i)=>'<rect x="'+(8+22*i)+'" y="19" width="20" height="20" fill="white"/>'+text('BBC'[i],18,35,'#a50c21',770,18+22*i,0)).join('')+text('WORLD',12,54,'white',800,40,.6)+text('SERVICE',11.6,66,'white',800,40,.35));
    case 'KEXP 90.3':return svg('#fbf9f0',[7,11,4,8,6,3,9,6,11,4].map((h,i)=>'<rect x="'+(9+i*6.3)+'" y="'+(28-h)+'" height="'+(2*h)+'" width="5.3" fill="'+(i<5?'#fb9023':'#121214')+'"/>').join('')+text('KEXP',28,62,'#101114',990,39,-1.9));
    case 'France Inter':return svg('#f33141','<path fill="#cf0d23" d="M0 27 80 9V80H0Z"/>'+text('france',19,40,'#fff',720,38,-1)+text('inter',27,63,'#fff',870,39,-1.5));
    case 'Metropolitana MPB':return svg('#ffb32d','<path fill="#ef452c" d="M0 69Q30 31 80 29V80H0Z"/><path fill="#136954" d="M0 29Q17 26 37 0H0Z"/><circle cx="63" cy="13" r="10" fill="#fff4c7"/><path d="M0 80Q34 77 80 53V80" fill="#0b7460"/>'+text('MPB',31,50,'#fff',990,39,-2)+text('METROPOLITANA',7.4,60,'white',800,40,0));
    case 'FM Setagaya':return svg('#1761ae','<circle cx="58" cy="24" r="12" fill="#ff6544"/><g transform="skewX(-10)">'+text('FM',30,39,'white',890,43,-2)+text('SETAGAYA',13,54,'white',860,48,-.5)+'</g>'+text('83.4',11,67,'#a4ebff',700,40,1));
    case 'Jazz Radio Classique':return svg('#f3c343','<g transform="rotate(-8,40,40)">'+text('JAZZ',29,45,'#171619',1000,39,-2)+text('RADIO',12,59,'#171619',890,40,3)+'</g>');
    case 'WNYC 93.9':return svg('#e74724',text('WNYC',24,46,'white',940,39,-1.8)+text('93.9 FM',10,60,'white',730,40,1));
    case 'FBi Radio':return svg('#dfabe9','<g transform="rotate(-11,40,40)">'+text('FBi',39,47,'#20162a',1000,39,-2)+text('RADIO',13,62,'#20162a',900,41,1)+'</g>');
    case 'Flaix FM':return svg('#12423e','<path d="M0 52 80 14v22L0 70" fill="#13b899"/>'+text('FLAIX',23,44,'white',980)+text('FM',14,59,'#bbff69',900,56,-.3));
    case 'JB FM 99.9':return svg('#19488c',text('JB',39,45)+text('FM  99.9',12,62,'#ffa868',750,40,.3));
    case 'SWR3':return svg('#f2efea',text('SWR3',25,49,'#dc232d',950));
    case 'Alpha Boys Radio':return svg('#1c734e',text('ALPHA',19,37,'#ffe271',920)+text('BOYS',23,57));
    case 'FM104':return svg('#e62a6d',text('FM',20,32)+text('104',35,60));
  }
  const palette=[['#a62a29','#ffe9b2'],['#cedfa1','#102f2e'],['#ffd7b6','#802d21'],['#6342ba','#f2e7ff'],['#246663','#aaefd7'],['#2059a7','#cbeafe'],['#e3b7dd','#392748'],['#f8ce4d','#24221a']];
  const seed=Array.from(s.name).reduce((n,l)=>(n*31+l.codePointAt(0))>>>0,1);
  const [bg,fg]=palette[seed%palette.length];
  const words=s.name.replace(/^(radio|rádio)\s+/i,'').trim().split(/\s+/);
  const t=(words[0].length<=4?words[0]:words.length>1?Array.from(words[0])[0]+Array.from(words[1])[0]:Array.from(words[0]).slice(0,2).join('')).toUpperCase();
  return svg(bg,'<g stroke="'+fg+'" stroke-width="2" fill="none" opacity=".36">'+[22,29,36,43,50].map(r=>'<circle cx="'+(seed%3?74:5)+'" cy="78" r="'+r+'"/>').join('')+'</g>'+text(t,Math.min(32,96/t.length),49,fg,900));
}
const toast = msg=>{
  clearTimeout(toast.timer);
  $('notice').textContent=msg;
  toast.timer=setTimeout(()=>$('notice').textContent='',2200);
};
const pref='ronu.radio.v1.';
function read(key,fallback){try{return JSON.parse(localStorage.getItem(pref+key))??fallback}catch{return fallback}}
function save(key,val){
  try{localStorage.setItem(pref+key,JSON.stringify(val));return true}catch{return false}
}
function secureURL(value){
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')&&!/(?:\.local(?:host)?|\.internal|\.lan|\.\d+)$/i.test(u.hostname)&&!(/\.(m3u8?|pls|asx|xspf|flac|wma)$/i.test(u.pathname));
  }catch{return false}
}
// A terrestrial frequency applies to a particular service and location.
// Never turn an unrelated number (brand, bitrate, date or HD channel) into a dial position.
const byUrl=new Map(), byId=new Map();
const dialValue=(freq,band)=>band==='FM'?Number(freq).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:2}):String(freq);
function inferDial(s){
  const name=s.name;
  if(/(?:\bHD[ -]?[1-9]|\b(?:web|online only|podcast|VERTHI)\b|RTL 102\.5 Best|88\.3JIA Cantopop|Radio ROCKS Новий Рок)/i.test(name))return;
  const am=name.match(/(?:\bAM\s*([5-9]\d\d|1[0-7]\d\d)(?![\d.,])|(?:^|[^\d.,])([5-9]\d\d|1[0-7]\d\d)\s*AM\b)/i);
  if(am){const n=Number(am[1]||am[2]);if(n>=520&&n<=1710&&(n%9===0||n%10===0)){s.freq=String(n);s.band='AM';return}}
  const numbers=Array.from(name.matchAll(/(?:^|[^\d.,])((?:[78]\d|9\d|10[0-7])[.,]\d{1,2})(?![\d])/g));
  if(numbers.length!==1||/\b(?:kbps|kHz)\b/i.test(name))return;
  const n=Number(numbers[0][1].replace(',','.'));
  if(n<(s.cc==='JP'||s.cc==='BR'?76:87.5)||n>107.95||Math.abs(n*20-Math.round(n*20))>0.00001)return;
  if(!/(?:FM|MHz)/i.test(name)&&!s.city)return;
  s.freq=String(n);s.band='FM';
}
function prepare(s){
  if(!s.freq)inferDial(s);
  const name=s.name;
  let title=name;
  if(s.freq){
    if(s.band==='FM'){
      title=title.replace(/\(\d{2,3}[.,]\d{1,2}\s*FM\)/i,'').replace(/(?:^|\s+|(?<=FM))\d{2,3}[.,]\d{1,2}(?:\s*(?:MHz|FM)\b)?/i,' ').trim();
      if(/^FM\b$/i.test(title)||title.length<2)title=name;
    }else title=title.replace(/(?:\bAM\s*)?\b\d{3,4}\s*(?:AM\b)?/i,' ').trim();
    title=title.replace(/\s+ZYC\d+.*$/i,'').replace(/\s+[-–.]\s*$/,'').replace(/\s+\.\s+/g,' · ').replace(/\s{2,}/g,' ').trim();
  }
  s.label=title||name;
  return s;
}
for(const s of catalog){
  prepare(s);byUrl.set(s.url,s);
  for(const other of s.alt||[])byUrl.set(other,s);
  if(s.id)byId.set(s.id,s);
}
function canonical(s){
  return byUrl.get(s.url)||(s.id&&byId.get(s.id))||prepare({name:s.name,city:s.city||'',area:s.area||'',cc:s.cc,url:s.url,genre:s.genre||'Variety',id:s.id||'',codec:s.codec,bitrate:s.bitrate});
}
const numberToken=text=>norm(text).replace(/(\d),(\d)/g,'$1.$2');
const frequencySearch=()=>numberToken($('query').value).match(/(?:^|\s)(?:am\s*|fm\s*)?(\d{2,3}\.\d{1,2}|\d{3,4})(?:\s*(?:am|fm|mhz|khz))?(?=\s|$)/i)?.[1]||'';
function tuning(s,filtered=true){
  if(!s.freq)return null;
  const secondary=filtered&&s.am&&($('band').value==='AM'||frequencySearch()===s.am||/\bam\b/.test(norm($('query').value)));
  const band=secondary?'AM':s.band, freq=secondary?s.am:s.freq;
  return {band,freq,source:secondary?s.amSource:s.source,text:dialValue(freq,band)+' '+band};
}
function dialHTML(s,filtered=true){
  const row=tuning(s,filtered);
  return row?'<b>'+esc(dialValue(row.freq,row.band))+'</b> <small>'+esc(row.band)+'</small>':'<small class="web">Online</small>';
}
function displayPlace(s){return [s.city||s.area,country(s.cc)].filter(Boolean).join(', ')}
function dialLabel(s){return tuning(s)?.text||'Online'}
function details(s,order){
  const box=$('details'),row=tuning(s);
  $('detailTitle').textContent=s.label;
  $('detailArt').innerHTML='<span class="cover">'+tile(s)+'</span>';
  $('detailPlace').innerHTML=flag(s.cc)+esc(displayPlace(s));
  const info=$('specs');
  info.replaceChildren();
  function field(key,content,href){
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=key;
    if(href&&href.startsWith('https://')){
      const link=document.createElement('a');
      link.href=href;link.rel='noreferrer noopener';link.target='_blank';link.textContent=content;dd.appendChild(link);
    }else dd.textContent=content;
    info.append(dt,dd);
  }
  if(row){
    field('Sintonia',row.text+(s.am?' · '+(row.band==='FM'?s.am+' AM':dialValue(s.freq,'FM')+' FM'):''));
  }else field('Sintonia','Online · sem frequência informada');
  field('Gênero',genreName(s.genre));
  if(s.codec)field('Áudio',s.codec+(s.bitrate?' · '+s.bitrate+' kbps':''));
  if(row)field('Fonte',row.source?'Ver referência':'Catálogo Radio Browser',row.source||'https://www.radio-browser.info/');
  const audioButton=$('detailListen'),loveButton=$('detailLove');
  const on=active()&&same(current,s);
  audioButton.innerHTML=icon(on?'pause':'play')+(on?'Pausar':'Ouvir agora');
  audioButton.onclick=()=>{box.close();choose(s,order)};
  updateHeart(loveButton,s);
  loveButton.onclick=()=>{favorite(s);updateHeart(loveButton,s)};
  box.showModal();
}
$('dismiss').onclick=()=>$('details').close();
$('details').addEventListener('click',e=>{
  const box=e.currentTarget,r=box.getBoundingClientRect();
  if(e.target===box&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))box.close();
});

function getFavorites(){
  const rows=read('favorites',[]);
  return Array.isArray(rows)?rows.filter(s=>s&&typeof s.name==='string'&&/^[A-Z]{2}$/.test(s.cc)&&secureURL(s.url)).map(canonical).filter((s,i,all)=>all.findIndex(f=>f.url===s.url)===i):[];
}
let favorites=getFavorites();
const same=(s,t)=>s&&t&&(s.url===t.url||!!(s.id&&s.id===t.id));
const saved=s=>favorites.some(f=>same(s,f));
function updateHeart(el,s){
  const active=saved(s);
  if(!el.firstElementChild)el.innerHTML=icon('heart');
  el.setAttribute('aria-pressed',String(active));
  el.setAttribute('aria-label',active?'Remover '+s.name+' das favoritas':'Adicionar '+s.name+' às favoritas');
  el.title=active?'Remover das favoritas':'Adicionar às favoritas';
}
function favorite(s){
  const before=saved(s);
  favorites=before?favorites.filter(f=>!same(f,s)):[s,...favorites];
  const stored=save('favorites',favorites);
  toast(!stored?'Alteração válida apenas nesta aba':before?'Removida das favoritas':'Adicionada às favoritas');
  if(inFav) refresh(); else sync();
}
window.addEventListener('storage',e=>{
  if(e.key===pref+'favorites'||e.key===null){favorites=getFavorites();if(inFav)refresh();else sync()}
});
const features=[['JB FM 99.9','rio'],['WNYC 93.9','ny'],['FM Setagaya','tokyo'],['France Inter','paris']].map(([name,art])=>({station:catalog.find(s=>s.name===name),art}));
let slide=0, featured=features[0].station;
features.forEach(({station},idx)=>{
  let btn=document.createElement('button');
  btn.setAttribute('aria-label',station.name);
  btn.onclick=()=>showFeature(idx);
  $('dots').appendChild(btn);
});
function showFeature(n){
  slide=(n+features.length)%features.length;
  featured=features[slide].station;
  const src=features[slide].art+'.jpg', scene=$('scene');
  if(scene.lastElementChild.getAttribute('src')!==src){
    const img=new Image();
    img.alt='';
    img.onload=()=>{
      if(features[slide].art+'.jpg'!==src)return;
      scene.replaceChildren(img);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)img.animate([{opacity:.5},{opacity:1}],{duration:280});
    };
    img.src=src;
  }
  $('featuredName').innerHTML=esc(featured.label)+' <span>'+esc(tuning(featured,false).text)+'</span>';
  $('featuredInfo').innerHTML=flag(featured.cc)+esc(locationText(featured))+'<span class="sep"></span>'+esc(genreName(featured.genre));
  [...$('dots').children].forEach((btn,i)=>{if(i===slide)btn.setAttribute('aria-current','true');else btn.removeAttribute('aria-current')});
  sync();
}
$('prevHero').onclick=()=>showFeature(slide-1);
$('nextHero').onclick=()=>showFeature(slide+1);
$('saveHero').onclick=()=>favorite(featured);
$('listen').onclick=()=>choose(featured,features.map(f=>f.station));
let startTouch;
$('hero').addEventListener('touchstart',e=>{startTouch=e.touches[0]},{passive:true});
$('hero').addEventListener('touchend',e=>{
  if(!startTouch)return;
  const dx=e.changedTouches[0].clientX-startTouch.clientX;
  if(Math.abs(dx)>55&&Math.abs(dx)>1.5*Math.abs(e.changedTouches[0].clientY-startTouch.clientY))showFeature(slide+(dx<0?1:-1));
  startTouch=null;
},{passive:true});

const compare=(a,b)=>a.localeCompare(b,'pt-BR',{numeric:true,sensitivity:'base'});
countries.sort((a,b)=>compare(country(a),country(b)));
const allGenres=Array.from(new Set(catalog.map(s=>s.genre))).sort((a,b)=>compare(genreName(a),genreName(b)));
const nick={US:'eua usa estados unidos',GB:'uk inglaterra reino unido',BR:'br brasil brazil',KR:'korea coreia',DE:'alemanha deutschland'};
const geographic=Object.fromEntries(countries.map(cc=>[cc,norm([country(cc),english.of(cc),cc,nick[cc]].join(' '))]));
function matchCountry(q){
  if(q==='am'||q==='fm')return '';
  return countries.find(c=>[norm(country(c)),norm(english.of(c)),c.toLowerCase()].includes(q))||
  ({eua:'US',usa:'US',uk:'GB',inglaterra:'GB',deutschland:'DE'})[q];
}
const aliases={'Nova York':'New York NYC','Tóquio':'Tokyo','Londres':'London','Lisboa':'Lisbon','Cidade do México':'Ciudad de México Mexico City','Estocolmo':'Stockholm','Roma':'Rome','Seul':'Seoul','Veneza':'Venezia','Milão':'Milano'};
const plain=s=>numberToken([s.name,s.city,aliases[s.city],s.area,geographic[s.cc]||country(s.cc),genreName(s.genre),s.genre,s.freq,s.band,s.am,s.am?'am':''].join(' '));
const index=catalog.map(plain);
let inFav=false,results=[],limit=24,serial=0,debounce,request,busy=false,failed=false;
let view=[],remoteRows=[],openMenu='';
const q=()=>$('query').value.trim();
const names={place:'País',city:'Cidade',genre:'Gênero',band:'AM / FM',sort:'Ordenar'};
const allOptions={place:'Todos os países',city:'Todas as cidades',genre:'Todos os gêneros',band:'Todas as faixas',sort:'Destaques'};
const fixedOptions={band:[['FM','FM'],['AM','AM'],['web','Sem frequência']],sort:[['freq','Frequência'],['alpha','Nome A–Z'],['country','País A–Z']]};
const ids=Object.keys(names);
const anyFilter=()=>Boolean(q()||ids.some(id=>$(id).value));
const cityKey=s=>s.cc+'|'+s.city;
const cityLabel=x=>x.split('|').slice(1).join('|');
function menuItems(id){
  const cc=$('place').value;
  let rows=fixedOptions[id];
  if(id==='place'){
    const allowed=inFav?new Set(favorites.map(s=>s.cc)):null;
    rows=countries.filter(v=>!allowed||allowed.has(v)).map(v=>[v,country(v),v,geographic[v]]);
  }
  if(id==='city'){
    const locations=new Map();
    for(const s of (inFav?favorites:[...catalog,...remoteRows])){
      if(s.city&&(!cc||s.cc===cc))locations.set(cityKey(s),[cityKey(s),s.city,s.cc,aliases[s.city]]);
    }
    rows=Array.from(locations.values()).sort((a,b)=>compare(a[1],b[1]));
  }
  if(id==='genre'){
    const allowed=inFav?new Set(favorites.filter(s=>!cc||s.cc===cc).map(s=>s.genre)):null;
    rows=allGenres.filter(g=>!allowed||allowed.has(g)).map(g=>[g,genreName(g),'',g]);
  }
  return [['',allOptions[id]],...rows];
}
function optionTitle(id){
  const v=$(id).value;
  if(!v)return names[id];
  if(id==='place')return country(v);
  if(id==='city')return cityLabel(v);
  if(id==='genre')return genreName(v);
  return fixedOptions[id].find(a=>a[0]===v)?.[1]||names[id];
}
function setOption(id,value){
  $(id).value=value;
  if(id==='place')$('city').value='';
  if(id==='city'&&value)$('place').value=value.slice(0,2);
  closeMenu(true);
  refresh();
}
function closeMenu(refocus=false){
  if(!openMenu)return;
  const control=$(openMenu);
  control.setAttribute('aria-expanded','false');
  $('choices').hidden=true;
  openMenu='';
  if(refocus)control.focus({preventScroll:true});
}
function drawOptions(){
  const id=openMenu,term=norm($('narrow').value),box=$('options');
  box.replaceChildren();
  const opts=menuItems(id);
  const batch=document.createDocumentFragment();
  for(const [value,text,cc,alias] of opts){
    if(term&&(!value||!norm([text,cc,alias].join(' ')).includes(term)))continue;
    const opt=document.createElement('button');
    opt.setAttribute('aria-pressed',String($(id).value===value));
    opt.innerHTML=(cc?flag(cc):'')+'<span>'+esc(text)+'</span>'+($(id).value===value?icon('check'):'');
    opt.onclick=()=>setOption(id,value);
    batch.appendChild(opt);
  }
  box.appendChild(batch);box.scrollTop=0;
  if(!box.childElementCount||id==='city'&&opts.length===1){
    const empty=document.createElement('p');empty.textContent=term?'Sem resultados':'Sem cidades informadas';box.appendChild(empty);
  }
}
function showMenu(id){
  const sameMenu=id===openMenu;
  closeMenu();
  if(sameMenu)return;
  openMenu=id;
  const trigger=$(id),box=$('choices'),field=$('narrow');
  trigger.setAttribute('aria-expanded','true');box.setAttribute('aria-label',names[id]);
  box.hidden=false;box.dataset.for=id;
  field.hidden=!!fixedOptions[id];
  field.value='';field.placeholder='Buscar '+names[id].toLowerCase();
  field.setAttribute('aria-label',field.placeholder);
  drawOptions();
  const parent=$('filters').getBoundingClientRect(),a=trigger.getBoundingClientRect();
  const left=Math.max(12-parent.left,Math.min(a.left-parent.left,window.innerWidth-12-parent.left-box.offsetWidth));
  box.style.left=left+'px';
  const freeBelow=innerHeight-a.bottom-($('player').hidden?16:$('player').offsetHeight+12);
  box.classList.toggle('above',freeBelow<Math.min(245,box.scrollHeight)&&a.top>freeBelow);
  if(!field.hidden&&matchMedia('(pointer:fine)').matches)field.focus({preventScroll:true});
  else box.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
}
for(const id of ids)$(id).onclick=()=>showMenu(id);
$('narrow').oninput=drawOptions;
$('filters').addEventListener('keydown',e=>{
  if(!openMenu)return;
  if(e.key==='Escape'){e.preventDefault();closeMenu(true);return}
  if(e.key==='Enter'&&e.target===$('narrow')){e.preventDefault();$('options').querySelector('button')?.click();return}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();
  const nodes=Array.from($('options').querySelectorAll('button')),i=nodes.indexOf(e.target);
  if(nodes.length)nodes[i<0?0:(i+(e.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length].focus();
});
document.addEventListener('pointerdown',e=>{if(!$('filters').contains(e.target))closeMenu()});
document.addEventListener('focusin',e=>{if(!$('filters').contains(e.target))closeMenu()});
let windowWidth=innerWidth;
window.addEventListener('resize',()=>{if(windowWidth!==innerWidth){closeMenu();windowWidth=innerWidth}});
function setLink(){
  const fav=location.hash==='#favoritas';
  $('favorites').removeAttribute('aria-current');
  $('explore').removeAttribute('aria-current');
  $(fav?'favorites':'explore').setAttribute('aria-current','page');
  inFav=fav;resetFilters();window.scrollTo(0,0);
}
function resetFilters(){
  closeMenu();
  ['query',...ids].forEach(id=>$(id).value='');
  refresh();
}
window.addEventListener('hashchange',setLink);
document.querySelectorAll('header a').forEach(a=>a.addEventListener('click',e=>{
  if((a.hash==='#favoritas')===inFav){e.preventDefault();setLink()}
}));
$('query').addEventListener('input',refresh);
$('clear').onclick=()=>{$('query').value='';refresh();$('query').focus()};
$('reset').onclick=resetFilters;
$('more').onclick=()=>{limit+=24;render(true)};
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||$('details').open)return;
  if(e.key==='/'&&e.target.tagName!=='INPUT'){e.preventDefault();$('query').focus()}
  else if(e.key==='Escape'&&e.target===$('query')){
    e.preventDefault();if(q())$('clear').click();else $('query').blur();
  }
});
function refresh(){
  const term=numberToken(q()),cc=$('place').value,g=$('genre').value,city=$('city').value,band=$('band').value,sort=$('sort').value,filter=anyFilter();
  $('hero').hidden=inFav||filter;
  $('sectionName').textContent=inFav?'Minhas favoritas':term?'Resultados':city?cityLabel(city):cc?country(cc):g?genreName(g):'Rádios pelo mundo';
  $('reset').hidden=!filter;
  $('clear').hidden=!$('query').value;
  $('shortcut').hidden=!!$('query').value;
  $('filters').hidden=!!(inFav&&favorites.length===0&&!filter);
  for(const id of ids){
    const el=$(id),name=optionTitle(id);
    el.querySelector('span').textContent=name;
    el.setAttribute('aria-label',names[id]+(el.value?', '+name:''));
    el.title=name;el.classList.toggle('on',!!el.value);
  }
  const countryQuery=term?matchCountry(term):'';
  const genreQuery=term?allGenres.find(v=>norm(v)===term||norm(genreName(v))===term):'';
  const freq=frequencySearch();
  const words=term.replace(/\b(fm|am)(\d)/g,'$1 $2').replace(/(\d)(fm|am|mhz|khz)\b/g,'$1 $2').split(/\s+/);
  const queryBand=words.includes('am')?'AM':words.includes('fm')?'FM':'';
  const accepts=(s,key)=>{
    if((cc&&cc!==s.cc)||(g&&g!==s.genre)||(city&&cityKey(s)!==city))return false;
    if(band==='web'&&s.freq||band==='FM'&&s.band!=='FM'||band==='AM'&&s.band!=='AM'&&!s.am)return false;
    if(!term)return true;
    if(countryQuery)return s.cc===countryQuery;
    if(genreQuery)return s.genre===genreQuery||norm(s.name).includes(term);
    const matches=s.freq&&Number(freq)===Number(s.freq)||s.am&&freq===s.am;
    if(freq&&s.freq&&!matches)return false;
    if(queryBand&&(!s.freq||queryBand!==s.band&&!(queryBand==='AM'&&s.am)))return false;
    return words.every(w=>w===freq&&matches||w==='mhz'&&s.band==='FM'||w==='khz'&&(s.band==='AM'||s.am)||key.includes(w));
  };
  function ordered(a,b){
    const byName=()=>compare(a.label,b.label);
    if(sort==='alpha')return byName();
    if(sort==='country')return compare(country(a.cc),country(b.cc))||byName();
    if(sort==='freq'){
      const av=tuning(a),bv=tuning(b);
      if(!av||!bv)return !av&&bv?1:!bv&&av?-1:byName();
      return compare(av.band,bv.band)||Number(av.freq)-Number(bv.freq)||byName();
    }
    if(term)return Number(norm(b.name).startsWith(term))-Number(norm(a.name).startsWith(term));
    if(!inFav&&(cc||city||band))return Number(!!b.source)-Number(!!a.source)||Number(!!b.freq)-Number(!!a.freq);
    return 0;
  }
  results=(inFav?favorites:catalog).filter((s,i)=>accepts(s,inFav?plain(s):index[i])).sort(ordered);
  clearTimeout(debounce);request?.abort();
  const id=++serial;
  failed=false;limit=24;remoteRows=[];
  busy=Boolean(!inFav&&!city&&(cc||g||term.length>=2||band==='AM'||band==='FM')&&results.length<150);
  render();
  if(!busy)return;
  const targetCC=cc||countryQuery||'',targetGenre=g||genreQuery||'';
  const hint=freq||((countryQuery||genreQuery)?'':q())||(!targetCC&&!targetGenre&&band==='AM'?'AM':'');
  debounce=setTimeout(async()=>{
    const r=await lookup(hint,targetCC,targetGenre,id);
    if(serial!==id)return;
    busy=false;failed=!r;
    const identity=s=>s.cc+norm(s.label).replace(/\s+/g,'')+'|'+(s.freq||'')+'|'+norm(s.city);
    const seen=new Set(results.flatMap(s=>[s.url,identity(s)]));
    for(const s of r||[]){
      const key=identity(s);
      if(seen.has(s.url)||seen.has(key)||!accepts(s,plain(s)))continue;
      results.push(s);remoteRows.push(s);seen.add(s.url);seen.add(key);
    }
    if(remoteRows.length){results.sort(ordered);render()}
    else render(true);
  },term?400:180);
}

// Directory metadata only. Do not contact a broadcaster until a listener presses play.
let servers=['de1','fi1','all'];
if(Math.random()>.5)servers=['fi1','de1','all'];
const apiCache=new Map();
async function lookup(name,cc,g,id){
  const params=new URLSearchParams({hidebroken:'true',order:'clickcount',reverse:'true',limit:'350'});
  if(name)params.set('name',name);
  if(cc)params.set('countrycode',cc);
  if(g)params.set('tag',g.toLowerCase());
  if(apiCache.has(String(params)))return apiCache.get(String(params));
  for(const server of servers){
    if(serial!==id)return null;
    const ctrl=new AbortController();
    request=ctrl;
    const timer=setTimeout(()=>ctrl.abort(),3300);
    try{
      const res=await fetch('https://'+server+'.api.radio-browser.info/json/stations/search?'+params,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!res.ok)continue;
      const json=await res.json();
      if(!Array.isArray(json))continue;
      const fresh=[];
      for(const entry of json){
        const url=[entry.url,entry.url_resolved].find(secureURL);
        const code=entry.countrycode;
        if(!url||typeof entry.name!=='string'||!entry.name.trim()||!/^[A-Z]{2}$/.test(code)||entry.hls===1||entry.lastcheckok===0||cc&&code!==cc)continue;
        const tags=norm(entry.tags||'').split(',').map(t=>t.trim());
        fresh.push(canonical({url,cc:code,id:entry.stationuuid||'',name:entry.name.trim().slice(0,110),area:String(entry.state||'').trim().slice(0,64),genre:g||allGenres.find(x=>tags.includes(norm(x)))||'Variety',codec:String(entry.codec||'').slice(0,12),bitrate:Number(entry.bitrate)||0}));
      }
      if(apiCache.size>=24)apiCache.delete(apiCache.keys().next().value);
      apiCache.set(String(params),fresh);
      return fresh;
    }catch{}finally{clearTimeout(timer)}
  }
  return null;
}
function render(append=false){
  $('count').textContent=results.length?results.length.toLocaleString('pt-BR'):'';
  if(!append){view=[];$('grid').replaceChildren()}
  const batch=document.createDocumentFragment();
  for(const s of results.slice(view.length,limit)){
    const card=document.createElement('div');
    card.className='station';

    const city=s.city||s.area||country(s.cc);
    const secondary=esc(city)+'<span class="genre">'+esc(genreName(s.genre))+'</span>';
    card.innerHTML='<button class="tune"><span class="cover">'+tile(s)+'<span class="overlay"></span></span><span class="info"><strong dir="auto">'+esc(s.label)+'</strong><span class="location">'+flag(s.cc)+'<span>'+secondary+'</span></span></span></button><button class="dial">'+dialHTML(s)+'</button><button class="love"></button>';
    const btn=card.firstElementChild,heart=card.lastElementChild,more=card.querySelector('.dial');
    btn.title=[s.label,dialLabel(s),displayPlace(s),genreName(s.genre)].join(' · ');
    more.title='Detalhes de '+s.label+' · '+dialLabel(s);
    more.setAttribute('aria-label',more.title);
    more.onclick=()=>details(s,results);
    btn.onclick=()=>choose(s,results);
    heart.onclick=()=>favorite(s);
    batch.appendChild(card);view.push({s,card,btn,heart,overlay:btn.querySelector('.overlay')});
  }
  $('grid').appendChild(batch);
  $('more').hidden=results.length<=limit;
  $('feedback').textContent=busy&&!results.length?'Buscando rádios…':failed&&results.length?'Busca online indisponível. Exibindo o catálogo local.':'';
  $('feedback').hidden=!$('feedback').textContent;
  $('empty').hidden=results.length>0||busy;
  if(!$('empty').hidden){
    const emptyFav=inFav&&!favorites.length;
    $('emptyIcon').innerHTML=icon(emptyFav?'heart':failed?'radio':'search');
    $('empty').querySelector('h3').textContent=emptyFav?'Guarde suas rádios preferidas':failed?'Busca online indisponível':'Nenhuma rádio encontrada';
    $('empty').querySelector('p').textContent=emptyFav?'Toque no coração de uma rádio para salvá-la neste navegador.':failed?'Não há correspondências no catálogo local. Tente novamente.':'Experimente outro nome, país ou gênero.';
    $('emptyAction').textContent=emptyFav?'Explorar rádios':failed?'Tentar de novo':'Limpar filtros';
    $('emptyAction').onclick=emptyFav?()=>location.hash='explorar':failed?refresh:resetFilters;
  }
  sync();
}

let nowDial='',queueDial=new Map();
let current=null,queue=[],audio=null,state='idle',watchdog,volume=Number(read('volume',80)),lastVolume,muted=false;
if(!Number.isFinite(volume)||volume<0||volume>100)volume=80;
lastVolume=volume||80;
function active(){return ['playing','connecting','buffering'].includes(state)}
function sync(){
  const playIcon=state==='connecting'||state==='buffering'?'spin':state==='playing'?'pause':state==='error'?'retry':'play';
  const playingText=({connecting:'Cancelar',buffering:'Cancelar',playing:'Pausar',error:'Tentar de novo'})[state]||'Ouvir agora';
  const isFeature=same(current,featured);
  $('listen').innerHTML=icon(isFeature?playIcon:'play')+(isFeature?playingText:'Ouvir agora');
  updateHeart($('saveHero'),featured);
  for(const {s,card,btn,heart,overlay} of view){
    const on=same(s,current);
    card.classList.toggle('tuned',Boolean(on&&active()));
    const type=on?playIcon:'play';
    if(overlay.dataset.icon!==type){overlay.innerHTML=icon(type);overlay.dataset.icon=type}
    btn.setAttribute('aria-label',(on&&active()?playingText:'Ouvir')+' '+s.label+', '+dialLabel(s)+', '+displayPlace(s));
    updateHeart(heart,s);
  }
  $('player').hidden=!current;
  document.body.classList.toggle('playing',!!current);
  document.title=current&&state==='playing'?current.name+' · Ronu Radio':'Ronu Radio';
  if(!current)return;
  if($('playingArt').dataset.url!==current.url||$('playingName').title!==current.label+' · '+(nowDial||'Online')){
    $('playingArt').innerHTML='<div class="cover">'+tile(current)+'</div>';
    $('playingArt').dataset.url=current.url;
    $('playingName').textContent=current.label;
    $('playingName').title=current.label+' · '+(nowDial||'Online');
  }
  updateHeart($('saveCurrent'),current);
    const phase=({playing:'Ao vivo',buffering:'Reconectando…',paused:'Pausada',connecting:'Conectando…',error:'Indisponível'})[state];
  $('status').textContent=[nowDial,phase,state==='playing'&&!nowDial?(current.city||country(current.cc)):null].filter(Boolean).join(' · ');
  $('status').className=state==='playing'?'live':state==='error'?'error':'';
  $('toggle').innerHTML=icon(playIcon);
  $('toggle').setAttribute('aria-label',playingText);
  $('toggle').title=playingText;
  $('next').disabled=$('previous').disabled=queue.length<2;
  if('mediaSession' in navigator){
    try{navigator.mediaSession.playbackState=active()?'playing':'paused'}catch{}
  }
}
function silence(){
  clearTimeout(watchdog);
  const old=audio;
  audio=null;
  if(old){old.pause();old.removeAttribute('src');old.load()}
}
function pause(){
  if(!current)return;
  silence();
  state='paused';
  sync();
}
function closePlayer(){
  silence();current=null;queue=[];queueDial.clear();state='idle';
  if('mediaSession' in navigator){
    navigator.mediaSession.metadata=null;
    navigator.mediaSession.playbackState='none';
  }
  sync();
}
function choose(s,list){
  if(same(s,current)&&active()){pause();return}
  queue=list.slice();
  queueDial=new Map(queue.map(item=>[item.url,tuning(item)?.text||'']));
  start(s);
}
function start(s){
  if(!s||!secureURL(s.url)){toast('Endereço de rádio indisponível');return}
  silence();
  current=s;nowDial=queueDial.get(s.url)||'';
  state='connecting';
  const target=new Audio();
  audio=target;
  target.preload='none';
  applyVolume();
  sync();
  function fail(){
    if(target!==audio)return;
    silence();
    state='error';
    sync();
    toast('Não foi possível ouvir esta rádio. Tente outra emissora.');
  }
  function arm(){
    clearTimeout(watchdog);
    watchdog=setTimeout(fail,18000);
  }
  target.onplaying=()=>{
    if(audio!==target)return;
    clearTimeout(watchdog);state='playing';sync();
  };
  target.onwaiting=target.onstalled=()=>{
    if(audio===target&&state==='playing'&&target.readyState<3){
      state='buffering';sync();arm();
    }
  };
  target.onpause=()=>{if(audio===target&&target.paused&&!target.ended&&!target.error)pause()};
  target.onended=target.onerror=fail;
  arm();
  if('mediaSession' in navigator&&'MediaMetadata' in window){
    navigator.mediaSession.metadata=new MediaMetadata({title:[s.label,nowDial].filter(Boolean).join(' · '),artist:displayPlace(s),album:'Ronu Radio'});
  }
  target.src=s.url;
  try{target.play()?.catch(fail)}catch{fail()}
}
function toggle(){if(active())pause();else if(current)start(current)}
function skip(delta){
  if(queue.length<2)return;
  const next=(queue.findIndex(s=>same(current,s))+delta+queue.length)%queue.length;
  start(queue[next]);
}
function applyVolume(){
  const quiet=muted||!volume;
  if(audio){audio.muted=quiet;try{audio.volume=volume/100}catch{}}
  $('level').value=quiet?0:volume;
  $('mute').innerHTML=icon(quiet?'silent':'volume');
  $('mute').setAttribute('aria-label',quiet?'Ativar som':'Silenciar');
}
$('mute').onclick=()=>{
  if(!volume){volume=lastVolume;muted=false;save('volume',volume)}
  else muted=!muted;
  applyVolume();
};
$('level').oninput=e=>{
  volume=Number(e.target.value);
  if(volume)lastVolume=volume;
  save('volume',volume);muted=false;applyVolume();
};
$('toggle').onclick=toggle;
$('next').onclick=()=>skip(1);
$('previous').onclick=()=>skip(-1);
$('closePlayer').onclick=closePlayer;
$('saveCurrent').onclick=()=>favorite(current);
if('mediaSession' in navigator){
  const actions={play:()=>{if(current&&!active())start(current)},pause,stop:closePlayer,nexttrack:()=>skip(1),previoustrack:()=>skip(-1)};
  for(const [action,fn] of Object.entries(actions)){
    try{navigator.mediaSession.setActionHandler(action,fn)}catch{}
  }
}
showFeature(0);
setLink();

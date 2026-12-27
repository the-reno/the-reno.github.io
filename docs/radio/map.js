// Natural Earth country polygons and receiver locations use the same projection.
function createMap(canvas, pick, showList, describe) {
  const ctx=canvas.getContext('2d'), box=canvas.parentElement;
  const between=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const unit=Math.PI/180;
  const geo=(lon,lat)=>[lon*Math.cos(.43*lat*unit),-lat];
  function decode(s){
    let p=0,x=0,y=0,a=[];
    function read(){
      let k=0,b=0,v;
      do{v=s.charCodeAt(p++)-63;b|=(v&31)<<k;k+=5}while(v>=32);
      return (b>>1)^-(b&1);
    }
    while(p<s.length){x+=read();y+=read();a.push(geo(x/50,y/50))}
    return a;
  }
  function feature(lines,closed=true){
    let l=180,r=-180,t=90,b=-90;
    const path=new Path2D();
    for(const line of lines){
      const pts=decode(line);let first=true;
      for(const [x,y] of pts){
        if(first)path.moveTo(x,y);else path.lineTo(x,y);
        first=false;
        l=Math.min(x,l);r=Math.max(x,r);t=Math.min(y,t);b=Math.max(y,b);
      }
      if(closed)path.closePath();
    }
    return {path,l,t,r,b};
  }
  const lands=atlas.countries.map(([cc,x,y,ls])=>({...feature(ls),cc,xy:geo(x,y)}));
  const lakes=atlas.lakes.map(l=>feature([l])),rivers=atlas.rivers.map(l=>feature([l],false)),divs=atlas.subunits.map(l=>feature([l]));
  const labelData=[
    [-108,63,'AMÉRICA DO NORTE'],[-66,-15,'AMÉRICA DO SUL'],[18,10,'ÁFRICA'],[23,59,'EUROPA'],[94,52,'ÁSIA'],[140,-23,'OCEANIA']
  ];
  const color='#ff9957',muted='#94b8c4';
  let w,h,dpr,base,stretch,x=0,y=-14,z=1,frame,hover,groups=[],all=[],selected,visible=[],filter='all',hot=null;
  let sx=1,sy=1;
  const screen=([a,b])=>[w/2+(a-x)*sx,h/2+(b-y)*sy];
  const unproject=(a,b)=>[x+(a-w/2)/sx,y+(b-h/2)/sy];
  const fmt=new Intl.DisplayNames(['pt-BR'],{type:'region'});
  const title=cc=>cc?fmt.of(cc):'';
  function project(rx){return screen(geo(rx.lon,rx.lat))}
  function contains(f,a,b){
    return a>=f.l&&a<=f.r&&b>=f.t&&b<=f.b&&ctx.isPointInPath(f.path,a,b,'evenodd')
  }
  function territory(a,b){return lands.find(f=>contains(f,a,b))}
  function clamp(){
    x=between(x,-188+Math.min(188,w/(sx*2)),188-Math.min(188,w/(sx*2)));
    y=between(y,-93+Math.min(79,h/(sy*2)),65-Math.min(79,h/(sy*2)));
  }
  function circle(u,v,r,fill,line='',sw=1){
    ctx.beginPath();ctx.arc(u,v,r,0,2*Math.PI);
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(line){ctx.strokeStyle=line;ctx.lineWidth=sw;ctx.stroke()}
  }
  const boxes=[];
  function label(a,b,str,font,fill,pill=false,force=false){
    ctx.font=font;
    let len=ctx.measureText(str).width+14,hh=pill?25:18;
    if(force){a=between(a,len/2+6,w-6-len/2);if(b<38)b+=55}
    if(!force && (a<len/2+3||b<10||a>w-len/2-3||b>h-12||boxes.some(([u,v,ww,hh2])=>Math.abs(a-u)<(ww+len)/2&&Math.abs(b-v)<(hh+hh2)/2)))return;
    boxes.push([a,b,len,hh]);
    if(pill){
      ctx.fillStyle='#11181df5';ctx.strokeStyle='#f79a58b0';ctx.lineWidth=1;
      ctx.beginPath();ctx.roundRect(a-len/2,b-hh/2,len,hh,6);ctx.fill();ctx.stroke();
    }
    ctx.fillStyle=fill;ctx.fillText(str,a,b);
  }
  function paint(){
    sx=base*z;sy=sx*stretch;clamp();
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();ctx.translate(w/2-x*sx,h/2-y*sy);ctx.scale(sx,sy);
    let [left,top]=unproject(-2,-2),[right,bottom]=unproject(w+2,h+2);
    function near(f){return f.l<=right&&f.r>=left&&f.t<=bottom&&f.b>=top}
    let jump=z<2?15:z<5?5:z<15?2:z<35?1:.25;
    ctx.beginPath();
    for(let a=Math.floor(left/jump)*jump;a<right;a+=jump){ctx.moveTo(a,top);ctx.lineTo(a,bottom)}
    for(let a=Math.floor(top/jump)*jump;a<bottom;a+=jump){ctx.moveTo(left,a);ctx.lineTo(right,a)}
    ctx.lineWidth=.65/sx;ctx.strokeStyle='#748c9c24';ctx.stroke();
    ctx.lineJoin='round';
    const col=ctx.createLinearGradient(0,top,0,bottom);
    col.addColorStop(0,'#364650');col.addColorStop(.54,'#2a3a43');col.addColorStop(1,'#25323b');
    for(const f of lands){
      if(!near(f))continue;
      ctx.fillStyle=f===hot?'#485b62':col;ctx.fill(f.path,'evenodd');
      ctx.strokeStyle='#66808b9c';ctx.lineWidth=(z<3?.64:1.05)/sx;ctx.stroke(f.path);
    }
    if(z>2){
      ctx.lineWidth=.7/sx;ctx.strokeStyle='#71899480';
      for(const f of divs)if(near(f))ctx.stroke(f.path);
    }
    if(z>3){
      ctx.lineWidth=1/sx;ctx.strokeStyle='#182c38ad';
      for(const f of rivers)if(near(f))ctx.stroke(f.path);
    }
    ctx.fillStyle='#12212b';
    for(const f of lakes)if(near(f))ctx.fill(f.path);
    ctx.restore();
    visible=[];groups=[];
    for(const rx of all){
      if(filter!=='all'&&(filter==='direct')!==rx.direct)continue;
      const [a,b]=project(rx);
      if(a<0||b<0||a>w||b>h)continue;
      visible.push(rx);
      const dist=w<580?29:33;
      const g=groups.find(g=>Math.hypot(a-g.a,b-g.b)<dist);
      if(g){
        g.items.push(rx);g.direct+=+rx.direct;
        g.a+=(a-g.a)/g.items.length;g.b+=(b-g.b)/g.items.length;
      }else groups.push({a,b,direct:+rx.direct,items:[rx]});
    }
    // Keep the selected pin exact, then coalesce overlapping marker circles.
    groups.sort((a,b)=>+b.items.includes(selected)- +a.items.includes(selected));
    const packed=[];
    const size=g=>g.items.length===1?6:Math.min(16,10+Math.log2(g.items.length)*1.15);
    for(const g of groups){
      if(g.items.includes(selected))[g.a,g.b]=project(selected);
      const near=packed.find(p=>Math.hypot(g.a-p.a,g.b-p.b)<size(p)+size(g)+(p.items.includes(selected)?6:3));
      if(near){near.items.push(...g.items);near.direct+=g.direct}
      else packed.push(g);
    }
    groups=packed;
    const over=hover?hit(...hover):null;
    const chosen=groups.find(g=>g.items.includes(selected));
    ctx.textBaseline='middle';ctx.textAlign='center';boxes.length=0;
    for(const g of groups){
      let {a,b,items,direct}=g,active=chosen===g,ct=items.length,c=direct?color:muted;
      if(active)[a,b]=project(selected);
      g.a=a;g.b=b;
      const r=ct>1?Math.min(16,10+Math.log2(ct)*1.15):active||g===over?6:4.3;
      boxes.push([a,b,r*2+6,r*2+6]);
      if(active){
        circle(a,b,r+10,'#ff803123','#ff80315f');
        circle(a,b,r+5,'','#ff9b58c0',1.3);
      }
      if(g===over)circle(a,b,r+4,'',c);
      if(ct>1){
        circle(a,b,r+3,direct?'#ff982326':'#b1d3dd1f');
        circle(a,b,r,direct?'#88411c':'#253d49',c,1.3);
        ctx.fillStyle='#fff7e9';ctx.font='bold 11px DM, sans-serif';ctx.fillText(ct,a,b+.5);
      }else{
        circle(a,b,r+4,direct?'#ff944134':'#90c3db25');
        circle(a,b,r,c,direct?'#ffdab9':'#c8e0e8',1.1);
      }
    }
    if(over){
      const q=over.items;
      label(over.a,over.b-31,q.length>1?q.length+' receptores':q[0].city+' · '+title(q[0].country),'600 12px DM, sans-serif','#fff',true,true);
    }else if(chosen){
      label(chosen.a,chosen.b-(chosen.items.length>1?39:31),selected.city,'bold 12px DM, sans-serif','#ffb57f',true,true)
    }
    if(z>1.45)for(const g of groups)if(g.items.length===1&&g!==over&&g!==chosen)
      label(g.a,g.b+18,g.items[0].city,'600 12px DM, sans-serif','#f1f5f5');
    if(z<1.9){
      if(w>650)for(const [a,b,k] of labelData){
        ctx.letterSpacing='2px';
        label(...screen(geo(a,b)),k,'600 10px DM, sans-serif','#b4c4cfc9');ctx.letterSpacing='0px';
      }
    }else for(const f of lands){
      if(!near(f)||!f.cc||(f.r-f.l)*sx<60||(f.b-f.t)*sy<40)continue;
      label(...screen(f.xy),title(f.cc).toUpperCase(),'600 11px DM, sans-serif','#9aafb7');
    }
    if(z>4)for(const [name,lon,lat,pop] of places){
      if(z<8&&pop<750||z<14&&pop<150)continue;
      const [u,v]=screen(geo(lon,lat));
      if(u<0||v<0||u>w||v>h||visible.some(r=>r.city===name))continue;
      label(u,v,name,'500 11px DM, sans-serif','#a2b1b9')
    }
    ctx.resetTransform();
    const zone=z<1.3?'Mundo':(z>9&&chosen&&Math.hypot(chosen.a-w/2,chosen.b-h/2)<55)?selected.city:title(territory(x,y)?.cc)||'Região';
    describe(zone,visible.length,z);
  }
  function resize(){
    w=box.clientWidth;h=box.clientHeight;if(!w||!h)return;
    dpr=Math.min(2,devicePixelRatio||1);canvas.width=w*dpr;canvas.height=h*dpr;
    stretch=between((h-54)*2.35/w,.97,1.52);
    base=Math.min((w-20)/360,(h-12)/145/stretch);paint();
  }
  function hit(a,b){
    let best=Infinity,f=null;
    for(const g of groups){const d=Math.hypot(g.a-a,g.b-b);if(d<Math.max(15,g.items.length>1?19:0)&&d<best){best=d;f=g}}
    return f;
  }
  function move(a,b,v,animate=true){
    cancelAnimationFrame(frame);hover=hot=null;
    const start=performance.now(), ox=x,oy=y,oz=z;
    v=between(v,1,90);
    if(v<=1.001){v=1;a=0;b=-14}
    const dur=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches?420:0;
    function tick(ms){
      const t=dur?1-Math.pow(1-between((ms-start)/dur,0,1),3):1;
      x=ox+(a-ox)*t;y=oy+(b-oy)*t;z=oz*Math.pow(v/oz,t);
      paint();if(t<1)frame=requestAnimationFrame(tick);
    }
    tick(start);
  }
  function zoom(mult,a=w/2,b=h/2,animate=true){
    const v=between(z*mult,1,90),k=1-z/v;
    move(x+(a-w/2)/sx*k,y+(b-h/2)/sy*k,v,animate);
  }
  function focus(rx){move(...geo(rx.lon,rx.lat),Math.max(24,95/base,z))}
  function click(a,b){
    const g=hit(a,b);
    if(g){
      if(g.items.length===1){pick(g.items[0]);return}
      const coords=g.items.map(rx=>geo(rx.lon,rx.lat));
      const radius=Math.max(...coords.map(([u,v])=>Math.hypot(u-coords[0][0],v-coords[0][1])));
      if(radius<.045||z>=75){showList(g.items);return}
      move(...unproject(g.a,g.b),z*3.3);return;
    }
    const [u,v]=unproject(a,b);move(u,v,z*2.55)
  }
  const touches=new Map();let prev,dragged;
  function pt(e){let r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
  function gesture(){
    const [[a,b],[u,v]=[a,b]]=touches.values();
    return [(a+u)/2,(b+v)/2,Math.hypot(u-a,b-v)];
  }
  canvas.addEventListener('pointerdown',e=>{
    cancelAnimationFrame(frame);canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,pt(e));prev=gesture();dragged=touches.size>1;hover=hot=null;
  });
  canvas.addEventListener('pointermove',e=>{
    const [a,b]=pt(e);
    if(!touches.has(e.pointerId)){
      if(e.pointerType!=='mouse')return;
      let f=territory(...unproject(a,b))||null;
      if(f===hot&&hit(a,b)===(hover?hit(...hover):null))return;
      hover=[a,b];hot=f;canvas.style.cursor=hit(a,b)?'pointer':'zoom-in';paint();return
    }
    touches.set(e.pointerId,[a,b]);
    const now=gesture(),dx=now[0]-prev[0],dy=now[1]-prev[1];
    if(!dragged&&Math.hypot(dx,dy)<4)return;
    dragged=true;
    x-=dx/sx;y-=dy/sy;
    if(prev[2]>0&&now[2]>0)zoom(now[2]/prev[2],now[0],now[1],false);else paint();
    prev=now;
  });
  canvas.onpointerleave=()=>{if(hover||hot){hover=hot=null;paint()}};
  canvas.onpointerup=canvas.onpointercancel=e=>{
    if(!touches.delete(e.pointerId))return;
    if(touches.size){prev=gesture();dragged=true}
    else if(!dragged&&e.type==='pointerup')click(...pt(e));
  };
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();zoom(Math.exp(-between(e.deltaY,-160,160)*.0036),...pt(e),false)
  },{passive:false});
  canvas.onkeydown=e=>{
    const k=e.key;
    if(['+','=','-','Home'].includes(k))zoom(k==='-'?.5:k==='Home'?0:2);
    else if(k.startsWith('Arrow'))move(x+((k==='ArrowRight')-(k==='ArrowLeft'))*w/sx/4,y+((k==='ArrowDown')-(k==='ArrowUp'))*h/sy/4,z);
    else return;
    e.preventDefault();
  };
  new ResizeObserver(resize).observe(box);
  resize();
  function region(rx){
    const coords=rx.map(r=>geo(r.lon,r.lat));
    const a=coords.map(p=>p[0]),b=coords.map(p=>p[1]);
    const l=Math.min(...a),r=Math.max(...a),t=Math.min(...b),d=Math.max(...b);
    move((l+r)/2,(t+d)/2,Math.min(16,.74*w/(base*(r-l||1)),.72*h/(base*stretch*(d-t||1))))
  }
  return {zoom,focus,region,world:()=>move(0,-14,1),visible:()=>visible.slice(),update(data,rx,style){all=data;selected=rx;filter=style;paint()},
    country:(lon,lat)=>territory(...geo(lon,lat))?.cc||''};
}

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
    [-107,62,'NORTH AMERICA'],[-60,-9,'SOUTH AMERICA'],[18,10,'AFRICA'],[23,59,'EUROPE'],[94,52,'ASIA'],[135,-22,'OCEANIA']
  ];
  const oceans=[[-147,-10,'Pacific Ocean'],[-24,-23,'Atlantic Ocean'],[76,-24,'Indian Ocean']];
  const color='#853631',muted='#36595b',paper='#f4ecd9';
  // Separate tints on the land plate keep borders legible at world scale.
  const tints=['#e9dfc5','#e8dfca','#ebe3cc','#dfd9be','#e7ddc5','#efe5ce'];
  for(const f of lands){
    const key=f.cc||'XX';
    f.tint=tints[(key.charCodeAt(0)*7+key.charCodeAt(1))%tints.length]||tints[0];
  }
  let w,h,dpr,base=1,stretch,x=0,y=-14,z=1,frame,hover,groups=[],all=[],selected,visible=[],filter='all',hot=null;
  let sx=1,sy=1;
  const screen=([a,b])=>[w/2+(a-x)*sx,h/2+(b-y)*sy];
  const unproject=(a,b)=>[x+(a-w/2)/sx,y+(b-h/2)/sy];
  const fmt=new Intl.DisplayNames(['en'],{type:'region'});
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
  // A locator printed over the geographic point. Keep it concentric at every scale.
  function mark(a,b,r,c){
    circle(a,b,r+3.5,paper,c,1.35);
    ctx.beginPath();
    for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]){
      ctx.moveTo(a+(r+3)*dx,b+(r+3)*dy);
      ctx.lineTo(a+(r+6.5)*dx,b+(r+6.5)*dy);
    }
    ctx.lineWidth=1.1;ctx.strokeStyle=c;ctx.stroke();
  }
  const boxes=[];
  function fits(a,b,len,hh){
    return a>len/2+3&&b>hh/2+2&&a<w-len/2-3&&b<h-hh/2-2&&
      !boxes.some(([u,v,ww,hh2])=>Math.abs(a-u)<(ww+len)/2&&Math.abs(b-v)<(hh+hh2)/2);
  }
  function label(a,b,str,font,fill,halo=false){
    ctx.font=font;
    const len=ctx.measureText(str).width+10;
    if(!fits(a,b,len,17))return false;
    boxes.push([a,b,len,17]);
    if(halo){
      ctx.lineWidth=2.4;ctx.strokeStyle='#eee6d0ce';ctx.lineJoin='round';
      ctx.strokeText(str,a,b);
    }
    ctx.fillStyle=fill;ctx.fillText(str,a,b);
    return true;
  }
  function note(g,str){
    ctx.font='bold 13px Georgia, "Times New Roman", serif';
    const len=Math.min(w-14,ctx.measureText(str).width+16),l=len/2;
    const a=between(g.a,l+6,w-6-l),gap=g.items.length>1?33:25;
    const options=[[a,g.b-gap],[a,g.b+gap],[g.a+l+gap-10,g.b],[g.a-l-gap+10,g.b]];
    const [u,v]=options.find(([p,q])=>fits(p,q,len,23))||options[+(g.b<gap+16)];
    boxes.push([u,v,len+4,25]);
    ctx.fillStyle='#f6efddf5';ctx.fillRect(u-l,v-10,len,20);
    ctx.strokeStyle='#645745ac';ctx.lineWidth=.8;ctx.strokeRect(u-l,v-10,len,20);
    ctx.fillStyle='#252522';ctx.fillText(str,u,v+.5,len-10);
  }
  function paint(){
    if(!(w>20&&h>12))return;
    sx=base*z;sy=sx*stretch;clamp();
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const sea=ctx.createLinearGradient(0,0,0,h);
    sea.addColorStop(0,'#c1cec7');sea.addColorStop(.5,'#d0d9ce');sea.addColorStop(1,'#c0cfc9');
    ctx.fillStyle=sea;ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(w/2-x*sx,h/2-y*sy);ctx.scale(sx,sy);
    let [left,top]=unproject(-2,-2),[right,bottom]=unproject(w+2,h+2);
    function near(f){return f.l<=right&&f.r>=left&&f.t<=bottom&&f.b>=top}
    ctx.lineJoin='round';
    const nearby=lands.filter(near);
    // Print the broad and fine shoreline washes first. Opaque land masks the
    // inland half, so borders do not acquire a false coastline.
    for(const [weight,ink] of [[z<2?2:4,'#658b8d28'],[z<2?1.2:2,'#5278794a']]){
      ctx.lineWidth=weight/sx;ctx.strokeStyle=ink;
      for(const f of nearby)ctx.stroke(f.path);
    }
    for(const f of nearby){
      ctx.fillStyle=f===hot?'#f6e8c8':f.tint;
      ctx.fill(f.path,'evenodd');
    }
    ctx.lineWidth=(z<3?.65:.88)/sx;ctx.strokeStyle='#665d47bf';
    for(const f of nearby)ctx.stroke(f.path);
    if(z>2){
      ctx.lineWidth=.75/sx;ctx.strokeStyle='#866c5194';
      ctx.setLineDash([3/sx,2/sx]);
      for(const f of divs)if(near(f))ctx.stroke(f.path);
      ctx.setLineDash([]);
    }
    if(z>3){
      ctx.lineWidth=1/sx;ctx.strokeStyle='#688d90cf';
      for(const f of rivers)if(near(f))ctx.stroke(f.path);
    }
    ctx.fillStyle='#becfc7';ctx.strokeStyle='#63817cbd';ctx.lineWidth=.5/sx;
    for(const f of lakes)if(near(f)){ctx.fill(f.path);ctx.stroke(f.path)}
    // The graticule follows the same projection as the pins and coastlines.
    const jump=[30,20,15,10,5,2,1,.5,.25].find(d=>d*sx<=86)||.25;
    const north=Math.min(90,-top),south=Math.max(-90,-bottom);
    const edge=Math.cos(.43*Math.max(Math.abs(north),Math.abs(south))*unit);
    const west=Math.max(-180,Math.min(left,left/edge)),east=Math.min(180,Math.max(right,right/edge));
    ctx.beginPath();
    for(let lon=Math.ceil(west/jump)*jump;lon<=east;lon+=jump){
      ctx.moveTo(...geo(lon,south));
      for(let lat=south+3;lat<north;lat+=3)ctx.lineTo(...geo(lon,lat));
      ctx.lineTo(...geo(lon,north));
    }
    for(let lat=Math.ceil(south/jump)*jump;lat<=north;lat+=jump){
      ctx.moveTo(...geo(-180,lat));ctx.lineTo(...geo(180,lat));
    }
    ctx.lineWidth=.55/sx;ctx.strokeStyle='#4a64604f';ctx.stroke();
    ctx.restore();
    ctx.lineWidth=1;ctx.strokeStyle='#524a3bba';ctx.strokeRect(.5,.5,w-1,h-1);
    ctx.lineWidth=.5;ctx.strokeStyle='#6459448f';ctx.strokeRect(3,3,w-6,h-6);
    visible=[];groups=[];
    for(const rx of all){
      if(filter!=='all'&&(filter==='direct')!==rx.direct)continue;
      const [a,b]=project(rx);
      if(a<0||b<0||a>w||b>h)continue;
      visible.push(rx);
      const dist=w<580?25:30;
      const g=groups.find(g=>Math.hypot(a-g.a,b-g.b)<dist);
      if(g){
        g.items.push(rx);g.direct+=+rx.direct;
        g.a+=(a-g.a)/g.items.length;g.b+=(b-g.b)/g.items.length;
      }else groups.push({a,b,direct:+rx.direct,items:[rx]});
    }
    // Keep the selected pin exact, then coalesce overlapping marker circles.
    groups.sort((a,b)=>+b.items.includes(selected)- +a.items.includes(selected));
    const packed=[];
    const size=g=>g.items.length===1?5:Math.min(13.5,8.7+Math.log2(g.items.length)*.8);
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
    boxes.push([30,h-30,60,60],[w-19,54,38,108]);
    for(const g of groups){
      let {a,b,items,direct}=g,active=chosen===g,ct=items.length,c=direct?color:muted;
      if(active)[a,b]=project(selected);
      g.a=a;g.b=b;
      const r=ct>1?(ct>=100?11.7:ct>=10?9.4:7.8):active||g===over?4.6:3.3;
      boxes.push([a,b,r*2+8,r*2+8]);
      if(active)mark(a,b,r,c);
      if(g===over&&!active)circle(a,b,r+3,'',c,1.15);
      circle(a,b,r,c,paper,1.05);
      if(ct>1){
        ctx.fillStyle='#fff8e7';ctx.font='650 10.5px DM, sans-serif';ctx.fillText(ct,a,b+.5,2*r-3);
      }else if(active)circle(a,b,1.75,paper);
    }
    if(over){
      const q=over.items;
      note(over,q.length>1?q.length+' receivers':q[0].city+' · '+title(q[0].country));
    }else if(chosen)note(chosen,selected.city);
    if(z>1.45)for(const g of groups)if(g.items.length===1&&g!==over&&g!==chosen){
      const city=g.items[0].city,font='bold 12px Georgia, "Times New Roman", serif';
      if(!label(g.a,g.b+17,city,font,'#252922',true))label(g.a,g.b-17,city,font,'#252922',true);
    }
    if(z<1.9){
      if(w>540){
        ctx.letterSpacing='1.4px';
        for(const [a,b,k] of labelData)label(...screen(geo(a,b)),k,'10px Georgia, serif','#534839',true);
        for(const [a,b,k] of oceans)label(...screen(geo(a,b)),k,'italic 12px Georgia, serif','#3d6067');
        ctx.letterSpacing='0px';
      }
    }else for(const f of lands){
      if(!near(f)||!f.cc||(f.r-f.l)*sx<60||(f.b-f.t)*sy<40)continue;
      ctx.letterSpacing='1.2px';
      label(...screen(f.xy),title(f.cc).toUpperCase(),'11px Georgia, serif','#604930',true);
      ctx.letterSpacing='0px';
    }
    if(z>4)for(const [name,lon,lat,pop] of places){
      if(z<8&&pop<750||z<14&&pop<150)continue;
      const [u,v]=screen(geo(lon,lat));
      if(u<0||v<0||u>w||v>h||visible.some(r=>r.city===name))continue;
      label(u,v,name,'italic 12px Georgia, serif','#4c473f',true)
    }
    // Degree ticks align with the projected parallels, wherever the atlas pans.
    if(w>470){
      ctx.strokeStyle='#574f40a8';ctx.lineWidth=.8;
      for(let lat=Math.ceil(south/jump)*jump;lat<=north;lat+=jump){
        const v=screen(geo(0,lat))[1];
        if(v<8||v>h-8)continue;
        ctx.beginPath();ctx.moveTo(3,v);ctx.lineTo(8,v);
        ctx.moveTo(w-3,v);ctx.lineTo(w-8,v);ctx.stroke();
        const str=Math.abs(lat)+'°'+(lat<0?'S':lat>0?'N':'');
        label(jump<1?30:23,v,str,'9px Georgia, serif','#3d5451');
      }
    }
    ctx.resetTransform();
    const zone=z<1.3?'World':(z>9&&chosen&&Math.hypot(chosen.a-w/2,chosen.b-h/2)<55)?selected.city:title(territory(x,y)?.cc)||'Region';
    describe(zone,visible.length,z);
  }
  function resize(){
    w=box.clientWidth;h=box.clientHeight;if(w<=20||h<=12)return;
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
  function focus(rx){move(...geo(rx.lon,rx.lat),Math.max(13,Math.min(38,w/10)/base,z))}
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
  document.fonts.ready.then(()=>{if(w&&h)paint()});
  function region(rx){
    const coords=rx.map(r=>geo(r.lon,r.lat));
    const a=coords.map(p=>p[0]),b=coords.map(p=>p[1]);
    const l=Math.min(...a),r=Math.max(...a),t=Math.min(...b),d=Math.max(...b);
    move((l+r)/2,(t+d)/2,Math.min(16,.74*w/(base*(r-l||1)),.72*h/(base*stretch*(d-t||1))))
  }
  return {zoom,focus,region,world:()=>move(0,-14,1),visible:()=>visible.slice(),update(data,rx,style){all=data;selected=rx;filter=style;paint()},
    country:(lon,lat)=>territory(...geo(lon,lat))?.cc||''};
}

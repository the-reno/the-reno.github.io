'use strict';
// A continuous mountain pass. All geometry is placed in metres along a
// common centreline. The longitudinal parameter runs forward, +x to the right.
window.MountainRoad=(()=>{
  const {sin,cos,abs,floor,min,max,round,exp}=Math;
  const frac=n=>n-floor(n),random=n=>frac(sin(n*235.123+2.17)*7919.3);
  const lateral=s=>16*sin(s/93+.2)-12*sin(s/48+1.3)+30*sin(s/230-1);
  const height=s=>4*sin(s/138+.56)+1.3*cos(s/77+.32)+.32*sin(s/37);
  const derivative=(fn,s)=>(fn(s+1)-fn(s-1))*.5;
  const clamp01=x=>max(0,min(1,x));
  // The car follows a gently varying line within its own lane. Steering, roll
  // and the camera use the same line, including the driver's small corrections.
  const offset=s=>1.78+.048*sin(s/37)+.016*sin(s/13+.7);
  const track=s=>lateral(s)+offset(s);
  const curvature=s=>(track(s+1)-2*track(s)+track(s-1))/(1+derivative(track,s)**2)**1.5;
  // Metres in the Blender cabin: +x to the passenger, +y forward, +z up.
  // Each glass has its own mount and a neutral rearward sight line from the driver's eye.
  const mirrors={
    rear:{mount:[.324,.79,1.464],aim:[-.015,-1,-.026],focal:2.70},
    wing:{mount:[-.599,.85,1.223],aim:[-.194,-1,-.035],focal:4.75},
    right:{mount:[1.24,.85,1.223],aim:[.194,-1,-.035],focal:4.75}
  };
  const normalized=a=>{const d=Math.hypot(...a);return a.map(n=>n/d)};
  const dot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
  for(const mirror of Object.values(mirrors)){
    const incoming=normalized(mirror.mount.map((n,i)=>n-(i===2?1.34:0)));
    const aim=normalized(mirror.aim);
    mirror.normal=normalized(aim.map((n,i)=>n-incoming[i]));
  }
  function reflectedView(spec,angles,headX,headY){
    const yaw=(angles?.horizontal||0)*Math.PI/180;
    const pitch=-(angles?.vertical||0)*Math.PI/180;
    const [nx,ny,nz]=spec.normal;
    const py=ny*cos(pitch)-nz*sin(pitch);
    const normal=[nx*cos(yaw)-py*sin(yaw),nx*sin(yaw)+py*cos(yaw),ny*sin(pitch)+nz*cos(pitch)];
    const eye=[headX*.008,0,1.34+headY*.005];
    const ray=spec.mount.map((n,i)=>n-eye[i]);
    const twice=2*dot(ray,normal);
    const origin=eye.map((n,i)=>n+twice*normal[i]);
    const sight=ray.map((n,i)=>n-twice*normal[i]);
    return {origin,x:sight[0]/-sight[1],z:sight[2]/-sight[1]};
  }
  function rearWindow(ctx,W,H,f,optics){
    // The raked quarter pillars, roof lining and parcel shelf move within the
    // reflection as the glass tilts. The chrome housing stays fixed.
    const [eyeX,eyeY,eyeZ]=optics.origin;
    ctx.beginPath();ctx.rect(0,0,W,H);
    for(let i=0;i<=48;i++){
      const a=2*Math.PI*i/48,dx=cos(a),dz=sin(a);
      const u=Math.sign(dx)*abs(dx)**.52,v=Math.sign(dz)*abs(dz)**.54;
      const depth=eyeY+1.83-.39*v;
      const x=W*.5+f*((.33+.578*u-eyeX)/depth-optics.x);
      const y=H*.5-f*((1.345+.146*v-eyeZ)/depth-optics.z);
      if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.closePath();
    const lining=ctx.createLinearGradient(0,0,0,H);
    lining.addColorStop(0,'#302b25');lining.addColorStop(.55,'#211f1a');lining.addColorStop(1,'#4a3d30');
    ctx.fillStyle=lining;ctx.fill('evenodd');
  }
  const wheelbase=2.62,steeringRatio=19;
  // Road wavelengths (metres), amplitude (mm) and phase. Solve the response
  // of a damped suspension to each ripple at the current speed. Sampling by
  // distance avoids jitter and keeps a paused frame identical across resizes.
  const ripples=[[32,8,.1],[17,5,2.3],[9,3,.7],[4.1,1.7,4],[2.1,.8,.4]];
  function suspension(s,v){
    let mm=0;
    for(const [wave,amplitude,phase] of ripples){
      const k=2*Math.PI/wave,angle=k*s+phase;
      const r=k*v/7.5, spring=1-r*r, damper=.86*r;
      const response=((spring+damper*damper)*sin(angle)-damper*r*r*cos(angle))/
        (spring*spring+damper*damper);
      mm+=amplitude*cos(k*wheelbase*.5)*response;
    }
    return max(-1,min(1,mm/21))*clamp01(v/9);
  }
  const texture=(w,h)=>{const el=document.createElement('canvas');el.width=w;el.height=h;return el};
  const fetchImage=src=>new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('Missing '+src));im.src=src;
  });
  function mipmaps(bitmap,x=0,y=0,w=bitmap.width,h=bitmap.height){
    const result=[];
    let prev=bitmap;
    for(let i=0;h>=10;i++){
      const level=texture(w,h),ctx=level.getContext('2d');
      if(i===0)ctx.drawImage(bitmap,x,y,w,h,0,0,w,h);
      else ctx.drawImage(prev,0,0,w,h);
      result.push(level);
      prev=level;w=round(w/2);h=round(h/2);
    }
    return result;
  }
  function pick(chain,size){
    return chain[min(chain.length-1,max(0,floor(Math.log2(chain[0].height/max(1,size)))))];
  }
  // Tileable pavement with coarse aggregate, tyre tracks, worn paint and
  // crumbling shoulders. Build once, never read pixels during the drive.
  function pavement(){
    const W=3072,H=768,c=texture(W,H),g=c.getContext('2d');
    const data=g.createImageData(W,H),pixels=data.data;
    let seed=912483;
    function noise(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296-.5}
    const field=Float32Array.from({length:65536},noise);
    function fb(x,y){
      const i=floor(x),j=floor(y),u=x-i,v=y-j;
      const a=(j&255)*256,b=((j+1)&255)*256,l=i&255,r=(i+1)&255;
      return (field[a+l]*(1-u)+field[a+r]*u)*(1-v)+(field[b+l]*(1-u)+field[b+r]*u)*v;
    }
    const wear=Float32Array.from({length:W},(_,x)=>{
      const m=abs((x-W/2)/64);
      return 10*exp(-((m-1.78)**2)*1.9)-8*exp(-((m-.99)**2)*9)-7*exp(-((m-2.55)**2)*8)+noise()*3;
    });
    let idx=0;
    for(let y=0;y<H;y++){
      const jag=fb(33,y/32)*.14;
      for(let x=0;x<W;x++){
        let a=abs(x-W/2)/64;
        const coarse=fb(x/130,y/128)*17+fb(x/34,y/32)*15+fb(x/7,y/8)*10;
        const grit=(noise()+noise())*23;
        const edge=4.21+jag+grit*.0022+noise()*.042;
        let r,b,t;
        if(a<edge){
          t=38+grit*.56+coarse*.78+wear[x]*.58+(a>3.7?6+grit*.36:0);
          r=t+16;b=t-3;
        }else if(a<edge+.63+coarse*.017+noise()*.34){
          t=48+grit*.95+coarse*.9;r=t+31;b=t-17;
        }else{
          const earth=fb(x/30,y/128)*24+fb(x/4,y/8)*28;
          t=48+grit*.78+coarse*1.12+earth*.76;r=t+5+coarse*.54+earth*.53;b=t-32;
        }
        pixels[idx++]=r;pixels[idx++]=t;pixels[idx++]=b;pixels[idx++]=min(255,(24-a)*35);
      }
    }
    g.putImageData(data,0,0);
    for(let n=0;n<70;n++){
      let x=W/2-243+random(n)*486,y=random(n+12)*H;
      g.beginPath();g.moveTo(x,y);
      for(let j=0;j<16;j++){x+=noise()*7;y+=noise()*10+4;g.lineTo(x,y)}
      g.strokeStyle='rgba(30,25,21,.38)';g.lineWidth=1.2;g.stroke();
    }
    return c;
  }
  // A low sunset reflects off rough aggregate in broken horizontal flecks.
  // The noise repeats in travel direction, independently of the daylight.
  function reflection(){
    const w=512,h=384,img=texture(w,h),g=img.getContext('2d');
    const light=g.createLinearGradient(0,0,w,0);
    for(const [off,col] of [[0,'#ff8d4800'],[.29,'#ff8d483f'],[.42,'#ff9d5272'],[.48,'#ffc187bc'],[.5,'#ffdfa8ef'],[.52,'#ffc187bc'],[.58,'#ff9d5272'],[.71,'#ff8d483f'],[1,'#ff8d4800']])light.addColorStop(off,col);
    g.fillStyle=light;
    for(let y=0;y<h;y++){
      g.globalAlpha=.66+random(y)*.34;
      g.save();g.translate(random(y+11)*6-3,0);g.fillRect(0,y,w,1);g.restore();
    }
    return img;
  }
  // Individual scale levels avoid shimmering in distant foliage.
  function vegetation(im){
    const cells=[[24,0,458,504],[578,0,369,504],[966,0,570,504],[0,510,480,514],[484,553,536,460],[1026,518,510,503]];
    // Shade the crowns once, retaining the sunlit fringes.
    const shade=texture(im.width,im.height),g=shade.getContext('2d');
    g.drawImage(im,0,0);g.globalCompositeOperation='source-atop';
    g.fillStyle='#0c06058f';g.fillRect(0,0,im.width,im.height);
    return cells.map(r=>mipmaps(shade,...r));
  }
  function makeSign(title,subtitle,km=false){
    const im=texture(km?158:620,km?206:228),g=im.getContext('2d');
    g.fillStyle=km?'#1d4258':'#1c493d';g.fillRect(0,0,im.width,im.height);
    g.strokeStyle=g.fillStyle='#eee4c9';g.lineWidth=6;g.strokeRect(9,9,im.width-18,im.height-18);
    g.textAlign=km?'center':'left';
    g.font='bold '+(km?46:68)+'px Arial';g.fillText(title,km?79:34,km?80:101);
    g.font=(km?'bold 66':'49')+'px Arial';g.fillText(subtitle,km?79:37,km?157:177,km?128:470);
    if(!km){
      g.beginPath();g.moveTo(530,162);g.lineTo(530,65);g.moveTo(494,104);g.lineTo(530,64);g.lineTo(566,104);
      g.lineWidth=11;g.stroke();
    }
    return mipmaps(im);
  }
  function bendSign(reverse=false){
    const im=texture(256,256),g=im.getContext('2d');
    const paint=g.createLinearGradient(0,0,170,256);
    paint.addColorStop(0,'#dc951a');paint.addColorStop(.55,'#ae7108');paint.addColorStop(1,'#845204');
    g.beginPath();g.moveTo(128,4);g.lineTo(252,128);g.lineTo(128,252);g.lineTo(4,128);g.closePath();
    g.fillStyle=reverse?'#555049':paint;g.fill();
    g.lineJoin='round';g.strokeStyle=reverse?'#3d3834':'#2b1806';g.lineWidth=5;g.stroke();
    if(!reverse){
      g.save();g.translate(6,6);g.scale(.953,.953);g.stroke();g.restore();
      g.fillStyle='#170e06';
      g.beginPath();g.moveTo(76,184);g.bezierCurveTo(76,118,90,91,146,91);
      g.lineTo(146,66);g.lineTo(196,110);g.lineTo(146,150);g.lineTo(146,125);
      g.bezierCurveTo(115,125,108,140,108,184);g.closePath();g.fill();
    }
    return mipmaps(im);
  }
  function shadowStamp(){
    const el=texture(280,124),g=el.getContext('2d');
    // Centre before compressing vertically so all four edges fade to clear.
    const grad=g.createRadialGradient(140,140,0,140,140,140);
    grad.addColorStop(0,'#140e0adc');grad.addColorStop(.68,'#160f0abe');grad.addColorStop(1,'#1c101000');
    g.scale(1,el.height/el.width);g.fillStyle=grad;g.fillRect(0,0,280,280);
    return el;
  }
  class Road{
    static async create(canvas){
      const images=await Promise.all(['serra','flora','v5-serra'].map(name=>fetchImage(name+'.webp')));
      return new Road(canvas,...images);
    }
    constructor(canvas,sky,flora,sunset){
      this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});
      this.sky=sky;this.sunset=sunset;this.plants=vegetation(flora);this.car=null;
      this.tile=pavement();this.shadow=shadowStamp();this.glint=reflection();
      this.reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
      this.steer=this.lateralG=this.heave=this.shade=0;
      this.sun=.33;this.look=0;
      this.destinations=[
        ['Serra Alta','12 km'],['Boa Vista','8 km'],['Mantiqueira','21 km'],['Pedra Branca','16 km'],['Vale Verde','9 km'],['São Bento','18 km']
      ].map(([name,d])=>makeSign(name,d));
      this.kmPosts=new Map();this.warning=bendSign();this.reverse=bendSign(true);
      this.sectors=new Map();
    }
    // The third-person car is not needed to drive from the cabin. Cap its
    // largest texture to the size actually used by the follow camera.
    chaseCar(){
      this.loadingCar??=fetchImage('coupe.webp').then(img=>{
        const half=texture(768,512);
        half.getContext('2d').drawImage(img,0,0,768,512);
        this.car=mipmaps(half);
        half.width=1;
      }).catch(()=>{this.loadingCar=null});
      return this.loadingCar;
    }
    resize(w,h){
      const ratio=min(1.6,window.devicePixelRatio||1,1740/w,1250/h);
      const W=max(1,round(w*ratio)),H=max(1,round(h*ratio));
      if(this.canvas.width!==W)this.canvas.width=W;
      if(this.canvas.height!==H)this.canvas.height=H;
    }
    // Recycle 100 m stretches. The same kilometre is identical from all views.
    sector(k){
      if(this.sectors.has(k))return this.sectors.get(k);
      const items=[];
      const put=(s,x,type,h)=>items.push({s,x,type,h});
      for(let i=0;i<100;i+=2){
        const s=k*100+i;
        for(let side of [-1,1]){
          const n=s*3+side, forest=sin(s/188+side*1.3)+cos(s/60+.7*side);
          const clearing=(s>=0&&s<135)||forest<.18;
          if(random(n+74)>.35)put(s+random(n),side*(4.87+random(n+21)*1.2),5,.13+random(n+6)*.35);
          if(s===16)put(s,side<0?-7.35:10.95,0,side<0?4.19:4.17);
          if(s%4===2&&side===1)put(s,6.24,8,1.12);
          if(clearing){
            if(i%6===0)put(s+.85,side*(7+random(n+481)*3),5,.5+random(n+215)*.58);
            if(i%4===0&&side>0)put(s+.85,8+random(n+481)*5,4,1.35+random(n+237)*2.21);
            if(s>95&&i%14===0&&random(n+14)>.49)put(s+.45,side*(12+random(n)*8),0,4+random(n+459)*3.3);
            continue;
          }
          if(random(n+105)<.27+forest*.084)put(s+.1,side*(5.45+random(n+7)*2.2),4,.48+random(n+83)*1.18);
          if(i%4===0)put(s+.85,side*(7+random(n+481)*3),5,.75+random(n+215)*.85);
          if(i%4===0&&forest>-.7)put(s+.34,side*(11+random(n+480)*4),4,1.12+random(n+237)*2.3);
          if(i%6===0)put(s+.68,side*(21+random(n+554)*4),4,1.8+random(n+513)*2.7);
          if(i%4===0&&random(n+91)<.25+forest*.16){
            const typ=random(n+43)<.32?0:(random(n+41)>.5?2:1);
            put(s+random(n+22)*3,side*(7.8+random(n+51)*6.2),typ,5.4+random(n+42)*7.2);
          }
          if(i%6===0&&forest>-.33)put(s+.4,side*(13+random(n+18)*6),3,8+random(n+24)*10);
          if(i%8===0&&forest>-.57)put(s+1,side*(20+random(n+53)*4),3,10+random(n+12)*9);
          if(s%40===0&&side===1&&forest>1)put(s,8.7,7,8.6);
        }
        if((s-370)%800===0)put(s,5.98,9,2.98);
        if(s>0&&s%1000===0)put(s,4.79,10,1.4);
        const turn=curvature(s+16);
        if(s%100===14&&abs(turn)>.0022)put(s,4.46,turn>0?11:12,2.33);
      }
      items.sort((a,b)=>b.s-a.s);
      // Project the crowns onto the ground once in world coordinates. A tree
      // can cast a shadow across the lane even when outside the camera frustum.
      const shadows=[];
      for(const it of items){
        if(it.type>3||it.x>0)continue;
        for(const u of [.55,.82,1.03]){
          const x=it.x+it.h*u*1.1;
          if(x< -10)continue;
          shadows.push({s:it.s-it.h*u,x,rx:it.h*(u===.82?.38:.29),rz:it.h*.25});
        }
      }
      this.sectors.set(k,{items,shadows});
      for(const key of this.sectors.keys())if(abs(k-key)>6)this.sectors.delete(key);
      return this.sectors.get(k);
    }

    draw(metres,view,kmh,driverX,yaw=0,pitch=0,panoramic=false){
      this.yaw=yaw;this.pitch=pitch;this.panoramic=panoramic;
      this.render(this.ctx,metres,view,kmh,driverX);
    }
    rear(canvas,metres,kmh,view,angles){
      if(!canvas?.width||!canvas.height)return;
      this.render(canvas.getContext('2d',{alpha:false}),metres,view,kmh,undefined,angles);
    }
    render(ctx,metres,view,kmh,driverX,angles){
      const W=ctx.canvas.width,H=ctx.canvas.height;
      const inside=view==='driver',chase=view==='chase';
      const right=view==='right',wing=view==='wing'||right,mirror=wing||view==='rear';
      // Looking back reverses depth. Reflection cancels the horizontal
      // reversal of a rear-facing camera, keeping the driver's left on screen left.
      const direction=mirror?-1:1;
      const v=kmh/3.6,still=this.reduceMotion.matches;
      // A short preview represents steering into the bend. Cornering force is
      // measured under the car, not at the chase camera or the preview point.
      if(!mirror){
        const steer=Math.atan(wheelbase*curvature(metres+2+.28*v))*steeringRatio*180/Math.PI;
        this.steer=max(-16,min(16,steer));
        this.lateralG=v*v*curvature(metres)/9.81;
        this.heave=suspension(metres,v);
      }
      // The follow camera moves further back in portrait to keep the car in frame.
      const gap=chase?max(6.2,4.2*H/W,2.54*.74*W/(H*(H<550?.402:.48))):0;
      const optics=mirror?reflectedView(mirrors[view],angles,this.yaw,this.pitch):null;
      const s=metres-gap+(optics?optics.origin[1]:0), x0=lateral(s), y0=height(s);
      let heading=direction*derivative(track,mirror?s:s+8);
      const seated=inside&&driverX!=null;
      if(seated){
        // Look through a bend, towards the lane where the car will be in
        // about a second and a half. Keep the eye and the wheel independent.
        const reach=16+v*.9;
        const tangent=(track(s+reach)-track(s))/reach;
        this.look=still?0:max(-1,min(1,(tangent-heading)*26))*clamp01(v/9);
        heading+=this.look*.023+this.yaw*.052;
      }else if(!mirror)this.look=0;
      const grade=direction*derivative(height,mirror?s:s+7);
      const bounce=still?0:mirror?suspension(metres,v)*.011:this.heave*(chase?.005:.021);
      const eye=(optics?optics.origin[2]:chase?2.54:inside?(seated?1.26:1.39):.72)+bounce;
      // A wider camera exposes more of both side windows, below the hood.
      const lensH=seated ? H*(this.panoramic ? .6 : .8) : H;
      const f=mirror?W*mirrors[view].focal:inside?min(lensH*1.96,max(W*.68,lensH*.868)):max(W*(chase?.74:.79),H*.88);
      const glance=seated?-this.pitch*(this.pitch>0?.092:.055):0;
      const horizon=lensH*glance+lensH*(mirror?.5:inside?(seated?.449:.535):chase?.405:.454)+f*(grade*.42+bounce*.07+(optics?.z||0));
      // The V5 camera sees the passenger side too. A shallow bend brings
      // the lane towards the middle of the windscreen, above the console.
      const centre=W*(seated?driverX+.125:inside&&W/H>1.32?.432:.5)-(optics?f*optics.x:0);
      const lane=offset(s)+(optics?optics.origin[0]-.34:inside?-.34:0)+(seated?.035:0)*(this.look+this.yaw*.84);
      const project=d=>{
        const scale=f/d,at=s+direction*d;
        const x=centre+scale*(lateral(at)-x0-lane-heading*d);
        const y=horizon+scale*(eye+y0-height(at)+grade*d);
        return {x,y,scale};
      };
      // The panorama is the packed Blender plate. The mirrors see the
      // opposite, cooler ridge and never show a second sun.
      const plate=mirror?this.sky:this.sunset;
      const skyH=mirror?max(horizon/.58,(H-horizon)/.32,W*.64):max(horizon/.64,W*.449,lensH*.94);
      const skyW=skyH*plate.width/plate.height;
      const skyX=mirror?max(W-skyW,min(0,W*.5-skyW*.678-heading*W*.24-f*optics.x)):
        max(W-skyW,min(0,W*.574-skyW*.576-heading*min(f*.41,W*.21)));
      const skyY=mirror?min(0,max(H-skyH,horizon-skyH*.65-H*.08)):horizon-skyH*.472-lensH*.183;
      const sunX=skyX+skyW*.576,sunY=skyY+skyH*.472;
      if(!mirror)this.sun=clamp01(sunX/W);
      ctx.drawImage(plate,skyX,skyY,skyW,skyH);
      const terrain=mirror?300:420,range=mirror?220:330;
      const start=project(terrain);
      // Distant earth and shoulder. Use perspective-correct strips over the
      // curved road profile. Grade changes naturally hide the far side of a crest.
      const ground=ctx.createLinearGradient(0,start.y-2,0,H);
      ground.addColorStop(0,'#40332100');ground.addColorStop(.19,'#51402044');ground.addColorStop(.29,'#45351c');ground.addColorStop(1,'#2e2415');
      ctx.fillStyle=ground;ctx.fillRect(0,start.y-1,W,H+10);
      let far=start;
      const edges=[];
      const tile=this.tile;
      for(let z=terrain;z>.2;){
        const step=min(5,max(.0005,z*z*(mirror?1.9:1.35)/(eye*f)));
        const nearD=max(.18,z-step),near=project(nearD);
        if(near.y>far.y){
          const t=frac(-(mirror?s-nearD:s+z)/24)*tile.height;
          const sh=min(tile.height-t,max(.45,step*tile.height/24));
          const dy=near.y-far.y;
          const scale=(near.scale+far.scale)*.5, w=48*scale;
          const ax=(near.x+far.x)*.5-w*.5;
          const l=max(0,ax),r=min(W,ax+w);
          if(r>l)ctx.drawImage(tile,(l-ax)*tile.width/w,t,(r-l)*tile.width/w,sh,l,far.y-.8,r-l,dy+1.35);
          if(nearD<185&&(edges.length===0||near.y-edges[edges.length-1].y>3||nearD>15))edges.push(near);
        }
        if(near.y>H+2)break;
        far=near;z=nearD;
      }
      // Fine uninterrupted edges and faded reflective paint.
      for(const mark of [-3.54,-.114,.114,3.54]){
        const amber=abs(mark)<1;
        ctx.fillStyle=amber?'#eca22bc7':'#efd6bbb8';
        ctx.beginPath();
        for(const p of edges)ctx.lineTo(p.x+p.scale*(mark-.061),p.y);
        for(let k=edges.length-1;k>=0;k--){
          const p=edges[k];ctx.lineTo(p.x+p.scale*(mark+.061),p.y);
        }
        ctx.closePath();ctx.fill();
      }
      function path(color,points,close=false,thick=1){
        ctx.beginPath();ctx.moveTo(points[0],points[1]);
        for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
        if(close){ctx.closePath();ctx.fillStyle=color;ctx.fill()}
        else{ctx.strokeStyle=color;ctx.lineWidth=thick;ctx.stroke()}
      }
      function imageAt(img,x,y,w,h){
        if(x+w*.5<0||x-w*.5>W||y-h>H||y<0)return;
        ctx.drawImage(img,x-w*.5,y-h,w,h);
      }
      const list=[];
      let shade=0,passengerShade=0;
      const carX=offset(metres);
      ctx.save();
      const lastSector=floor((s+(mirror?20:0))/100);
      for(let k=floor((s+direction*range)/100);direction*(k-lastSector)>=0;k-=direction){
        const {items,shadows}=this.sector(k);
        for(const mark of shadows){
          const d=direction*(mark.s-s);
          if(d>110||d< -mark.rz)continue;
          // Blend overlapping penumbrae instead of switching sunlight on/off.
          if(!mirror){
            const q=clamp01(1-((mark.x-carX)/mark.rx)**2-((mark.s-metres)/mark.rz)**2);
            shade+=q*(1-shade);
            const other=clamp01(1-((mark.x-carX-.82)/mark.rx)**2-((mark.s-metres+.58)/mark.rz)**2);
            passengerShade+=other*(1-passengerShade);
          }
          if(d+mark.rz<.8)continue;
          const near=project(max(.8,d-mark.rz)),far=project(d+mark.rz);
          if(far.y>H||near.y<=far.y)continue;
          const p=project(max(.8,d));
          ctx.globalAlpha=.32*clamp01((110-d)/25);
          imageAt(this.shadow,p.x+p.scale*mark.x,near.y,2*mark.rx*p.scale,near.y-far.y);
        }
        // Walk the sorted sector backwards in mirrors, still far to near.
        for(let i=mirror?items.length-1:0;i>=0&&i<items.length;i+=direction){
          const it=items[i],d=direction*(it.s-s);
          if(d<=.55||d>=range||(it.type>=4&&it.type<=5&&d>(mirror?42:90)))continue;
          const p=project(d), x=p.x+p.scale*it.x;
          if((x<0||x>W)&&it.type!==7&&it.type!==8&&
             (it.type>=6||x+p.scale*it.h<0||x-p.scale*it.h>W))continue;
          list.push({it,d,p,x});
        }
      }
      ctx.restore();
      if(!mirror){
        this.shade=shade;this.passengerShade=passengerShade;
        // Grazing light on the asphalt is clipped to the road edges. Move
        // the highlight with the sun, independently of the bend and driver.
        ctx.save();
        ctx.beginPath();
        for(const p of edges)ctx.lineTo(p.x-p.scale*3.82,p.y);
        for(let i=edges.length-1;i>=0;i--)ctx.lineTo(edges[i].x+edges[i].scale*3.82,edges[i].y);
        ctx.closePath();ctx.clip();
        const radius=min(.18*W,.21*f);
        ctx.globalAlpha=(1-shade*.82)*.93;
        const y=frac(s/48)*H;
        ctx.drawImage(this.glint,sunX-radius,y-H,2*radius,H);
        ctx.drawImage(this.glint,sunX-radius,y,2*radius,H);
        ctx.restore();
      }
      const veil=ctx.createLinearGradient(0,horizon-14,0,horizon+f*.073);
      veil.addColorStop(0,'#ebc89800');veil.addColorStop(.18,'#e2966d40');veil.addColorStop(1,'#fcbd6b00');
      ctx.fillStyle=veil;ctx.fillRect(0,0,W,H);
      // Reflectors, split-rail fencing, utility poles and roadside signs.
      for(const {it,d,p,x} of list){
        const a=p.scale,h=it.h*a,y=p.y;
        ctx.globalAlpha=min(1,(range-d)/(mirror?37:67))*max(.29,1-d/(range+16));
        if(it.type<=5){
          const chain=this.plants[it.type], source=pick(chain,h);
          const w=h*(source.width/source.height)*(.94+random(it.s)*.25);
          if(it.type>=4)ctx.globalAlpha*=min(1,((mirror?42:90)-d)*.055);
          if(d<64&&it.type<5){
            ctx.globalAlpha*=.48;
            imageAt(this.shadow,x,y+h*.021,w*.96,h*.05);ctx.globalAlpha/=.48;
          }
          imageAt(source,x,y+.035*a,w,h);
        }else if(it.type===7||it.type===8){
          const pole=it.type===7;
          const other=project(d+(pole?40:4)),x2=other.x+other.scale*it.x;
          if(max(x,x2)<-a||min(x,x2)>W+a)continue;
          const w=max(.6,a*(pole?.17:.11));
          ctx.fillStyle=pole?'#302721':'#21150d';ctx.fillRect(x-w*.5,y-h,w,h);
          ctx.fillStyle='#744529';ctx.fillRect(x-w*.5,y-h,w*.26,h);
          if(pole){
            ctx.fillStyle='#332921';ctx.fillRect(x-a*.94,y-h+a*.27,a*1.88,.12*a);
            for(const off of [-.76,.76]){
              ctx.fillRect(x+a*(off-.05),y-h+.08*a,.1*a,.2*a);
              const coords=[];
              for(let u=0;u<=1.001;u+=mirror?.25:.1){
                const e=project(d+40*u);
                coords.push(e.x+(it.x+off)*e.scale,e.y-e.scale*(it.h-.1-2.9*u*(1-u)));
              }
              path('#33291fd4',coords,false,max(.65,min(1.7,.018*a)));
            }
          }else if(d<132){
            for(let off of [.28,.58,.91])path('#75462deb',[x,y-off*a,x2,other.y-off*other.scale],false,max(.52,min(2.25,.022*a)));
          }
        }else{
          const big=it.type===9,km=it.type===10;
          const sh=(big?1.16:km?.65:1.08)*a;
          if(mirror){
            // The sign just passed presents its dull aluminium back.
            if(!big&&!km){
              imageAt(pick(this.reverse,sh),x,y-h+sh,sh,sh);
              ctx.fillStyle='#3c3630';ctx.fillRect(x-.04*a,y-h+.28*sh,.08*a,h-.28*sh);
              continue;
            }
            const sw=sh*(big?620/228:km?158/206:150/190);
            ctx.fillStyle='#473d32';
            for(const off of big?[-.35,.35]:[0])ctx.fillRect(x+sw*off-.05*a,y-h+sh*.8,.1*a,h-.8*sh);
            ctx.fillStyle='#706e63';ctx.fillRect(x-sw*.5,y-h,sw,sh);
            continue;
          }
          let sign;
          if(big)sign=this.destinations[abs(round((it.s-370)/800))%this.destinations.length];
          else if(km){
            const n=floor(it.s/1000);
            if(!this.kmPosts.has(n)){
              this.kmPosts.clear();
              this.kmPosts.set(n,makeSign('km',String(n),true));
            }
            sign=this.kmPosts.get(n);
          }else sign=this.warning;
          sign=pick(sign,sh);
          const sw=sh*sign.width/sign.height;
          ctx.fillStyle='#51473f';
          if(big)for(const off of [-.35,.35])ctx.fillRect(x+sw*off-.05*a,y-h+sh*.82,.1*a,h-.8*sh);
          else ctx.fillRect(x-.04*a,y-h+sh*.82,.08*a,h-.8*sh);
          if(it.type===12){
            ctx.save();ctx.translate(x,0);ctx.scale(-1,1);imageAt(sign,0,y-h+sh,sw,sh);ctx.restore();
          }else imageAt(sign,x,y-h+sh,sw,sh);
        }
      }
      ctx.globalAlpha=1;
      // Corrugated zinc guardrail on the valley side. Support spacing is
      // measured in road metres, so reflectors pass with the trip counter.
      const rail=[],end=mirror?70:94;
      const railPoint=d=>{
        const p=project(d);
        p.x-=4.48*p.scale;
        return p;
      };
      for(let d=end;d>.9;d-=d>42?3:d>17?1:.4){
        const p=railPoint(d);
        rail.push(p);
        if(p.x<-p.scale)break;
      }
      const posts=[];
      for(let d=frac(-direction*s/2)*2;d<end;d+=2){
        if(d<.9)continue;
        const {x,y,scale:a}=railPoint(d);
        if(x< -a||x>W+a)continue;
        posts.push({x,y,a});
        ctx.fillStyle='#1c1715';ctx.fillRect(x-.1*a,y-.75*a,a*.15,.75*a);
        ctx.fillStyle='#6a4e3a';ctx.fillRect(x,y-.75*a,a*.04,.75*a);
      }
      const ribs=[[.74,.725,'#754934'],[.725,.662,'#4f3b39'],[.662,.585,'#231719'],[.585,.51,'#4f3735'],[.51,.47,'#231817']];
      for(const [hi,lo,col] of ribs){
        ctx.beginPath();
        for(const p of rail)ctx.lineTo(p.x,p.y-hi*p.scale);
        for(let i=rail.length-1;i>=0;i--){
          const p=rail[i];ctx.lineTo(p.x,p.y-lo*p.scale+.72);
        }
        ctx.closePath();ctx.fillStyle=col;ctx.fill();
      }
      for(const {x,y,a} of posts){
        ctx.fillStyle='#24170e';ctx.fillRect(x-.03*a,y-.805*a,.079*a,.075*a);
        ctx.fillStyle='#ffab3d';ctx.fillRect(x-.024*a,y-.797*a,.058*a,.051*a);
        ctx.fillStyle='#120a06';ctx.fillRect(x-.01*a,y-.617*a,.037*a,.03*a);
      }
      // Low profile studs in the painted shoulder and the centre of the
      // no-passing zone sit on the same surface as the asphalt texture.
      for(let d=frac(-direction*s/3)*3;d<60;d+=3){
        if(d<1)continue;
        const {x,y,scale:a}=project(d);
        if(y>H+a*.05)continue;
        for(const mark of [-3.54,0,3.54]){
          const left=x+(mark-.048)*a;
          ctx.fillStyle='#281a11';ctx.fillRect(left,y,.096*a,.027*a);
          ctx.fillStyle=mark?'#f5ddc4':'#ffb742';ctx.fillRect(left,y-.012*a,.079*a,.019*a);
        }
      }
      if(mirror){
        if(wing){
          // The outer mirror sees the painted shoulder of the left rear
          // quarter panel on its inside edge, below the chrome window trim.
          ctx.save();
          if(right){ctx.translate(W,0);ctx.scale(-1,1)}
          const shift=(right?-1:1)*f*(mirrors[view].aim[0]-optics.x);
          const lift=f*(optics.z-mirrors[view].aim[2]);
          ctx.translate(shift,lift);
          const outer=W+max(0,-shift),bottom=H+max(0,-lift);
          const trim=ctx.createLinearGradient(0,H*.52,0,H);
          trim.addColorStop(0,'#69251c');trim.addColorStop(.24,'#ac3725');
          trim.addColorStop(.42,'#772116');trim.addColorStop(1,'#260e0c');
          const y=H*.545;
          ctx.beginPath();ctx.moveTo(W*.894,y);
          ctx.quadraticCurveTo(W*.883,H*.63,W*.923,H);
          ctx.lineTo(W*.94,bottom);ctx.lineTo(outer,bottom);ctx.lineTo(outer,H*.54);ctx.closePath();
          ctx.fillStyle=trim;ctx.fill();
          // Retain the reflected sky, dimmed by the rear quarter glass.
          path('#17212ace',[W*.907,y,outer,H*.07,outer,H*.7,W*.895,H*.57],true);
          path('#211916',[W*.893,y,W*.9,H*.516,W,H*.07],false,max(1.8,W*.02));
          path('#cbbd9c',[W*.895,y,W*.898,H*.515,W,H*.05],false,max(.8,W*.006));
          path('#e7c197',[W*.894,H*.566,W*.926,H*.61,W,H*.707],false,max(.9,W*.008));
          path('#ec795a',[W*.902,H*.60,W,H*.757],false,max(.55,W*.004));
          ctx.restore();
        }else rearWindow(ctx,W,H,f,optics);
        return;
      }
      // The follow camera is locked to the rear axle. Body height and roll
      // respond to the road while a separate contact shadow stays on the tyres.
      if(chase&&this.car){
        const rear=project(gap),cx=rear.x+carX*rear.scale,cy=rear.y;
        const width=1.93*rear.scale,h=width/1.5;
        imageAt(this.shadow,cx+width*.09,cy+width*.09,width*1.55,h*.35);
        imageAt(this.shadow,cx,cy+width*.04,width*1.13,h*.21);
        ctx.save();ctx.translate(cx,cy-bounce*rear.scale);
        if(!still)ctx.rotate(-this.lateralG*.052);
        imageAt(pick(this.car,h),0,h*.012,width,h);
        ctx.restore();
      }
      const glow=ctx.createRadialGradient(sunX,sunY,0,sunX,sunY,W*.23);
      glow.addColorStop(0,'#ffca852c');glow.addColorStop(1,'#ff864800');
      ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
    }
  }
  return Road;
})();

'use strict';
// Use Ronu's original textured hands. Coordinates below are pixels in the
// 1920 × 1080 Blender camera plate. The upper cabin gains room on taller screens.
window.MirrorHands=class MirrorHands{
  constructor(canvas,driver){
    this.canvas=canvas;
    this.cabin=canvas.parentElement;
    this.driver=driver;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');
    this.progress=0;
    this.angles={};
    this.glass={rear:this.cabin.querySelector('.rear-view'),wing:this.cabin.querySelector('.wing-field')};
    this.frame=time=>this.animate(time);
    this.observer=new ResizeObserver(()=>{if(this.current)this.schedule()});
    this.observer.observe(this.cabin);
    this.observer.observe(canvas);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop()});
    window.addEventListener('blur',()=>this.release());
  }
  move(key,angles){
    this.wanted=key;
    this.angles[key]={...angles};
    if(!this.image){
      this.image=new Image();
      this.image.src='v6-arms.webp';
      this.image.decode().then(()=>{
        this.fillLight=this.makeFingerLight(this.image);
        this.ready=true;
        if(this.wanted)this.deferReturn();
        this.schedule();
      }).catch(()=>{this.image=null});
    }
    this.deferReturn();
    this.schedule();
  }
  // The original fingertips carry the dark contact shadow of the steering
  // rim. Lift that shadow gradually as the fingers leave the wheel.
  makeFingerLight(image){
    return [404,916].map(left=>{
      const patch=document.createElement('canvas');
      const ratio=image.width/1440,w=116,h=107;
      patch.width=Math.round(w*ratio);patch.height=Math.round(h*ratio);
      const g=patch.getContext('2d');
      g.drawImage(image,left*ratio,187*ratio,w*ratio,h*ratio,0,0,patch.width,patch.height);
      const pixels=g.getImageData(0,0,patch.width,patch.height);
      for(let i=0;i<pixels.data.length;i+=4){
        const dark=Math.max(0,1-pixels.data[i]/119);
        pixels.data[i]+=91*dark*dark;
        pixels.data[i+1]+=47*dark*dark;
        pixels.data[i+2]+=30*dark*dark;
      }
      g.putImageData(pixels,0,0);
      return {patch,left,w,h};
    });
  }
  hold(value){
    if(this.held===value)return;
    this.held=value;
    this.deferReturn();
  }
  deferReturn(){
    clearTimeout(this.timer);
    if(!this.held&&this.wanted)this.timer=setTimeout(()=>this.release(),1650);
  }
  release(){
    clearTimeout(this.timer);
    this.held=false;
    this.wanted=null;
    this.schedule();
  }
  stop(){
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf=this.last=0;
    this.held=false;
    this.wanted=null;
    this.progress=0;
    this.lift(null);
  }
  lift(key){
    if(this.current===key)return;
    this.current=key;
    if(key)this.cabin.dataset.liftedHand=key;
    else delete this.cabin.dataset.liftedHand;
    this.driver.lift(key==='rear'?1:key==='wing'?-1:0);
  }
  schedule(){
    if(this.ready&&!this.raf&&(this.current||this.wanted))this.raf=requestAnimationFrame(this.frame);
  }
  animate(time){
    this.raf=0;
    if(!this.current)this.lift(this.wanted);
    if(!this.current)return;
    const dt=Math.min(.12,(time-(this.last||time-16))/1000);
    this.last=time;
    const reaching=this.current===this.wanted;
    this.progress=this.motion.matches?(reaching?1:0):
      Math.max(0,Math.min(1,this.progress+(reaching?dt/.58:-dt/.46)));
    if(this.progress===0)this.lift(null);
    else this.paint(this.progress*this.progress*(3-2*this.progress));
    if(this.current!==this.wanted||(this.progress>0&&this.progress<1))this.schedule();
    else this.last=0;
  }
  paint(t){
    const canvas=this.canvas,cabin=this.cabin,glass=this.glass[this.current];
    const w=cabin.clientWidth,h=cabin.clientHeight,extra=-canvas.offsetTop;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,1.5,1750/w);
    const width=Math.round(w*ratio),height=Math.round((h+extra)*ratio);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    const g=canvas.getContext('2d'),sx=width/1920,sy=height*h/(h+extra)/1080;
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,width,height);
    g.setTransform(sx,0,0,sy,0,extra*height/(h+extra));
    // Place the finger and thumb around the near edge, leaving the glass visible.
    const right=this.current==='rear',ax=right?942:490,ay=right?601:590;
    const aimX=(glass.offsetLeft+glass.offsetWidth*(right?.86:.89))*1920/w;
    const aimY=(glass.offsetTop+glass.offsetHeight*(right?.87:.67))*1080/h;
    const wheel=this.driver.steering()*Math.PI/180;
    const dx=ax-718,dy=ay-707;
    const homeX=718+dx*Math.cos(wheel)-dy*Math.sin(wheel);
    const homeY=707+dx*Math.sin(wheel)+dy*Math.cos(wheel);
    const arc=Math.sin(t*Math.PI);
    const {horizontal,vertical}=this.angles[this.current];
    const x=homeX*(1-t)+(aimX+horizontal*.75)*t+(right?25:-17)*arc;
    const y=homeY*(1-t)+(aimY-vertical*.85)*t-45*arc;
    const angle=wheel*(1-t)+((right?43:-41)+horizontal*.64+vertical*.40)*t*Math.PI/180;
    const scale=1-(right?.27:.24)*t;
    const a=scale*Math.cos(angle),b=scale*Math.sin(angle);
    const originX=x-a*ax+b*ay,originY=y-b*ax-a*ay;
    const startX=right?720:0,fullWidth=720;
    const imageScale=this.image.width/1440;
    const sleeve=right?981:942,end=1340,shoulder=right?1180:144;
    const rigidX=originX+a*shoulder-b*end,rigidY=originY+b*shoulder+a*end;
    const anchorX=t*((right?1070:338)-rigidX),anchorY=t*(1250-rigidY);
    const slice=(top,bottom)=>{
      const span=bottom-top;
      g.drawImage(this.image,startX*imageScale,(top-380)*imageScale,
        fullWidth*imageScale,span*imageScale,startX,top,fullWidth,span);
    };
    // The palm, knuckles, forearm and watch rotate as a rigid piece.
    g.save();g.transform(a,b,-b,a,originX,originY);slice(380,sleeve+.7);
    const {patch,left,w:pw,h:ph}=this.fillLight[right?1:0];
    g.globalAlpha=t;g.drawImage(patch,left,567,pw,ph);g.globalAlpha=1;
    if(right&&this.driver.watch()?.ready)g.drawImage(this.driver.watch().canvas,1034,802,76,64);
    g.restore();

    // Bend below the cuff and keep every pair of adjoining fabric rows
    // registered along their entire width, including on the flat fallback.
    const sleeveOffset=row=>{
      const n=(row-sleeve)/(end-sleeve),pull=n*n*(2-n);
      const elbow=4*n*(1-n)*t*(right?62:-33);
      return {x:anchorX*pull+elbow,y:anchorY*pull};
    };
    for(let row=sleeve;row<end;row+=16){
      const bottom=Math.min(end,row+16);
      const from=sleeveOffset(row),to=sleeveOffset(bottom);
      const dx=(to.x-from.x)/(bottom-row),dy=(to.y-from.y)/(bottom-row);
      g.save();
      g.transform(a,b,-b+dx,a+dy,originX+from.x-row*dx,originY+from.y-row*dy);
      slice(row-.6,Math.min(end,bottom+1.1));
      g.restore();
    }
  }
};

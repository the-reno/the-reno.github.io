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
    this.follow={horizontal:0,vertical:0};
    this.blendCanvas=document.createElement('canvas');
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
    this.prepare();
    this.deferReturn();
    this.schedule();
  }
  prepare(){
    if(this.loading)return;
    const load=async src=>{
      const image=new Image();image.src=src;await image.decode();return image;
    };
    // The wheel pose is also the fallback if the contact plate is unavailable.
    this.loading=Promise.all([load('v6-arms.webp'),load('reach-arms-v110.webp').catch(()=>null)]).then(([wheel,reach])=>{
      this.wheel=wheel;this.reach=reach;this.ready=true;
      if(this.wanted)this.deferReturn();
      this.schedule();
    }).catch(()=>{this.loading=null});
  }
  updateWatch(revision){
    if(this.current==='rear'&&this.progress===1&&revision!==this.watchRevision){
      this.watchRevision=revision;
      this.schedule();
    }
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
    if(key){
      this.cabin.dataset.liftedHand=key;
      Object.assign(this.follow,this.angles[key]);
    }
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
    const dt=Math.min(.15,(time-(this.last||time-16))/1000);
    this.last=time;
    const reaching=this.current===this.wanted,interior=this.current==='rear';
    const duration=reaching?(interior?.76:.57):(interior?.68:.53);
    this.progress=this.motion.matches?(reaching?1:0):
      Math.max(0,Math.min(1,this.progress+(reaching?dt:-dt)/duration));
    let settling=false;
    const damping=this.motion.matches?1:1-Math.exp(-dt*18);
    for(const axis of ['horizontal','vertical']){
      const goal=this.angles[this.current][axis];
      this.follow[axis]+=(goal-this.follow[axis])*damping;
      if(Math.abs(goal-this.follow[axis])>.015)settling=true;
      else this.follow[axis]=goal;
    }
    if(this.progress===0)this.lift(null);
    else{
      // Minimum-jerk travel leaves a short, quiet pause at the contact point.
      const u=this.progress;
      this.paint(u*u*u*(10+u*(-15+6*u)));
    }
    if(this.current!==this.wanted||(this.progress>0&&this.progress<1)||settling)this.schedule();
    else this.last=0;
  }
  paint(t){
    const canvas=this.canvas,cabin=this.cabin,glass=this.glass[this.current];
    const w=cabin.clientWidth,h=cabin.clientHeight,extra=-canvas.offsetTop;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,1.5,1750/w);
    const width=Math.round(w*ratio),height=Math.round((h+extra)*ratio);
    const right=this.current==='rear';
    const contact={
      x:(glass.offsetLeft+glass.offsetWidth*(right?.34:.98))*1920/w+this.follow.horizontal*.42,
      y:(glass.offsetTop+glass.offsetHeight*(right?.995:.60))*1080/h-this.follow.vertical*.55,
      width:glass.offsetWidth*1920/w
    };
    const pose=RonuArmPose.joints(this.current,t,this.driver.steering(),contact,this.follow);
    const blend=this.reach?RonuArmPose.smooth((t-.015)/.20):0;
    const layer=target=>{
      if(target.width!==width)target.width=width;
      if(target.height!==height)target.height=height;
      const g=target.getContext('2d');
      g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,width,height);
      g.setTransform(width/1920,0,0,height*h/(h+extra)/1080,0,extra*height/(h+extra));
      return g;
    };
    const g=layer(canvas),watch=this.driver.watch();
    if(blend<1)RonuArmPose.draw(g,this.wheel,this.current,'closed',pose,t,watch);
    if(blend===0)return;
    if(blend===1){RonuArmPose.draw(g,this.reach,this.current,'open',pose,t,watch);return}
    // Interpolate premultiplied pixels, retaining the opacity of the skin
    // where the two registered grip silhouettes overlap.
    const next=layer(this.blendCanvas);
    RonuArmPose.draw(next,this.reach,this.current,'open',pose,t,watch);
    g.save();g.setTransform(1,0,0,1,0,0);
    g.globalCompositeOperation='destination-in';g.fillStyle='rgba(0,0,0,'+(1-blend)+')';g.fillRect(0,0,width,height);
    g.globalCompositeOperation='lighter';g.globalAlpha=blend;g.drawImage(this.blendCanvas,0,0);g.restore();
  }
};

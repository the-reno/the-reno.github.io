'use strict';
// A short glance has three phases. A smooth turn, a moment to take in
// the scene, then a slightly slower return. All time comes from the drive.
window.DriverGlances=class DriverGlances {
  constructor(){
    this.toggle=$('gazeToggle');
    this.auto=read('glances',true)!==false;
    this.toggle.setAttribute('aria-pressed',String(this.auto));
    this.toggle.onclick=()=>{
      this.auto=!this.auto;
      this.toggle.setAttribute('aria-pressed',String(this.auto));
      save('glances',this.auto);
      if(!this.auto)this.release();
      else this.delay=3+Math.random()*3;
      this.toggle.title='Automatic glances '+(this.auto?'on':'off')+' (G)';
    };
    this.reset();
  }
  reset(){
    this.delay=3.4+Math.random()*2.5;
    this.target='forward';
    this.x=this.y=this.amount=this.t=0;
    this.mirrorHead=this.mirrorEyes=0;
    this.returnPose=null;
    this.last='';this.pending=[];this.nextMirror=false;
    this.quiet=0;
    this.blink=2.2+Math.random()*3.7;
    this.lids=0;
    delete document.body.dataset.glance;
  }
  glance(target,manual=true){
    if(this.target!=='forward'){
      if(manual&&target==='mirror'&&this.target!=='mirror'){
        this.nextMirror=true;
        this.release();
      }
      return;
    }
    this.target=this.last=target;
    this.manual=manual;
    this.t=0;
    this.returnPose=null;
    this.turn=.41+Math.random()*.12;
    this.hold=this.turn+(manual ? .78 : .27+Math.random()*.38);
    this.back=.54+Math.random()*.14;
    this.depth=manual?1:.72+Math.random()*.28;
    document.body.dataset.glance=target;
  }
  release(){
    if(this.target==='mirror'){
      if(!this.returnPose)this.returnPose={at:this.t,head:this.mirrorHead,eyes:this.mirrorEyes};
      return;
    }
    if(this.target==='forward'||this.t>=this.hold)return;
    this.hold=this.t;
    this.depth=this.amount;
    this.turn=0;
  }
  step(dt,scene,busy,head=true){
    const ease=n=>n*n*n*(10+n*(-15+6*n));
    this.quiet=Math.max(0,this.quiet-dt);
    this.blink-=dt;
    // The upper lid descends faster than it opens.
    if(this.blink<0)this.blink=3.1+Math.random()*4.8;
    const lids=Math.min(1,this.blink/.068,(.165-this.blink)/.045);
    this.lids=ease(Math.max(0,lids));
    if(!head)return;
    busy=busy||this.quiet>0;
    if(busy&&!this.manual)this.release();
    if(this.target==='forward'){
      this.delay-=dt;
      if(!this.auto||this.delay>0||busy)return;
      // Prefer straighter sections. Choose fresh targets instead of a loop.
      if(Math.abs(scene.steer)>9||Math.abs(scene.lateralG)>.18)return;
      if(!this.pending.length)this.pending=['mirror','dials','left'];
      const next=this.pending.length===1?this.pending:this.pending.filter(v=>v!==this.last);
      const target=next[Math.floor(Math.random()*next.length)];
      this.pending.splice(this.pending.indexOf(target),1);
      this.glance(target,false);
    }
    this.t+=dt;
    let done=false;
    if(this.target==='mirror'){
      // cottonbro studio, Pexels 4607438, approx. 5.4–8.4 s.
      // The head starts aligning first. The eyes finish the check and return
      // to the road while the head is still easing back to its driving pose.
      const ramp=(t,from,length)=>ease(Math.max(0,Math.min(1,(t-from)/length)));
      if(this.returnPose){
        const since=this.t-this.returnPose.at;
        this.mirrorHead=this.returnPose.head*(1-ramp(since,0,.56));
        this.mirrorEyes=this.returnPose.eyes*(1-ramp(since,0,.22));
        done=since>=.56;
      }else{
        const t=this.t/(this.manual?1:.88);
        this.mirrorHead=this.depth*ramp(t,0,1.04)*(1-ramp(t,1.71,1.22));
        this.mirrorEyes=this.depth*ramp(t,.52,.52)*(1-ramp(t,1.72,.39));
        done=t>=2.93;
      }
      this.amount=this.mirrorHead;
    }else{
      const progress=this.t-this.hold;
      done=progress>=this.back;
      this.amount=this.depth*(this.t<this.turn?ease(this.t/this.turn):
        progress<=0?1:1-ease(Math.min(1,progress/this.back)));
    }
    if(done){
      this.target='forward';
      document.body.dataset.glance='forward';
      this.delay=4.6+Math.random()*5.8;
      this.amount=this.mirrorHead=this.mirrorEyes=0;
      this.returnPose=null;
      if(this.nextMirror){
        this.nextMirror=false;
        this.glance('mirror');
      }
    }
    // Positive yaw looks to the right, positive pitch down.
    const a=this.amount;
    this.x=this.target==='mirror'?a*.76:this.target==='left'?-a:0;
    this.y=this.target==='dials'?a:this.target==='mirror'?-a*.60:this.target==='left' ? .16*a : 0;
  }
};

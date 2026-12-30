'use strict';
// Mechanical ambience only. The tuner owns its own audio context and volume.
(() => {
  const clamp = (x,max=1) => Math.max(0,Math.min(max,Number(x)||0));
  const ratios = [82,52,35,26]; // engine rpm per km/h
  const up = [32,57,84], down = [0,22,45,66];
  const views = { // exhaust, road, air, upper cutoff
    driver: [1,.88,.65,520],
    hood: [1.18,.96,1.1,980],
    chase: [1.45,.93,.87,1250],
    road: [.7,1.18,1.3,880]
  };

  // Two uneven exhaust banks of a four-stroke, cross-plane V8. Build a
  // circular pressure waveform at 1200 rpm, then vary its speed continuously.
  function exhaust(ctx){
    const rate=16000, size=rate*3, buf=ctx.createBuffer(2,size,rate);
    const channels=[buf.getChannelData(0),buf.getChannelData(1)];
    const firing=[1,5,4,2,6,3,7,8];
    const pulse=new Float32Array(560);
    for(let i=0;i<pulse.length;i++){
      const t=i/rate;
      pulse[i]=Math.sin(550*t)*Math.exp(-155*t)
        + .46*Math.sin(1130*t)*Math.exp(-225*t)
        + .18*Math.sin(2670*t)*Math.exp(-310*t)
        + .26*Math.sin(5120*t)*Math.exp(-530*t);
    }
    for(let i=0;i<240;i++){
      const bank=firing[i%8]>4?1:0;
      const start=i*200+Math.floor(13*Math.random())+bank*23;
      const force=.8+.33*Math.random();
      for(let j=0;j<pulse.length;j++){
        const sample=pulse[j]*force, k=start+j;
        channels[bank][k%size]+=sample;
        channels[1-bank][(k+15)%size]+=.64*sample;
        channels[bank][(k+79)%size]-=.32*sample;
      }
    }
    return buf;
  }

  function turbulence(ctx){
    const buf=ctx.createBuffer(2,72000,12000);
    for(let ch=0;ch<2;ch++){
      const data=buf.getChannelData(ch);
      for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    }
    return buf;
  }

  function layer(ctx,bus,buffer,high,low,offset=0){
    const source=ctx.createBufferSource(), hp=ctx.createBiquadFilter();
    const lp=ctx.createBiquadFilter(), level=ctx.createGain();
    source.buffer=buffer;
    source.loop=true;
    hp.type='highpass';
    hp.frequency.value=high;
    lp.frequency.value=low;
    hp.Q.value=lp.Q.value=-3;
    level.gain.value=0;
    source.connect(hp).connect(lp).connect(level).connect(bus);
    source.start(0,offset);
    return {rate:source.playbackRate, detune:source.detune, gain:level.gain, cutoff:lp.frequency};
  }

  // Short physical contacts to the right of the driver's seat. Generate each
  // only on contact, with a fresh grain pattern and a little mechanical play.
  const lengths={dial:.062,key:.094,shift:.145,book:.188};
  function contact(ctx,kind){
    const rate=24000, frames=Math.ceil(rate*lengths[kind]);
    const buffer=ctx.createBuffer(2,frames,rate);
    const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
    const ring=(t,hz,loss)=>t<=0 ? 0 : Math.sin(2*Math.PI*hz*t)*Math.exp(-loss*t);
    const swell=t=>t>0&&t<1 ? Math.sin(Math.PI*t)**2 : 0;
    const second=.019+Math.random()*.009,force=.87+Math.random()*.13;
    let rough=0,slow=0;
    for(let i=0;i<frames;i++){
      const t=i/rate;
      rough+=.59*(Math.random()*2-1-rough);
      slow+=.12*(rough-slow);
      const grain=rough-slow;
      let s;
      if(kind==='book'){
        // A page lifting, sliding along the spiral, then settling on the cover.
        const fold=.056+second;
        const edge=.7*swell(t/.109)+swell((t-fold)/.101);
        const flutter=.54+.46*Math.sin(t*(242-730*t))**4;
        s=.097*edge*flutter*grain+.034*ring(t-fold-.031,144,56);
      }else if(kind==='shift'){
        // The linkage takes up slack as the engine unloads.
        s=.095*ring(t,87,33)+.036*ring(t,208,59)+.13*slow*Math.exp(-87*t);
      }else{
        // The preset has a longer return spring than the knob detent.
        const key=kind==='key',returnTime=key ? second : second*.38;
        s=.081*ring(t,key?462:854,173)+.043*ring(t,1991,287)
          +.13*grain*Math.exp(-330*t)+.047*ring(t-returnTime,key?329:620,115);
      }
      right[i]=s*force*Math.min(1,i/6,(frames-i-1)/80);
      if(i>=4)left[i]=.86*right[i-4];
    }
    return buffer;
  }

  window.DriveSound=class DriveSound {
    constructor(){
      this.volume=.5;
      this.ctx=null;
      this.running=false;
      this.contacts=new Set();
    }
    async start(radioPlaying=this.duck){
      clearTimeout(this.timer);
      let ctx=this.ctx;
      try{
        if(!ctx){
          ctx=this.ctx=new (window.AudioContext||window.webkitAudioContext)();
          this.master=ctx.createGain();
          this.master.gain.value=0;
          this.master.connect(ctx.destination);
          const air=turbulence(ctx);
          this.engine=layer(ctx,this.master,exhaust(ctx),36,520);
          this.road=layer(ctx,this.master,air,53,400);
          this.wind=layer(ctx,this.master,air,220,1450,2.53);
        }
        this.duck=!!radioPlaying;
        this.running=true;
        this.last=null;
        this.shift=-1;
        this.lastTouch=-1;
        this.load=0;
        this.setVolume(this.volume);
        this.update(0,'driver',this.duck);
        this.last=null;
        await ctx.resume();
        return this.running&&this.ctx===ctx;
      }catch{
        if(ctx===this.ctx) this.destroy();
        return false;
      }
    }
    setVolume(value){
      this.volume=clamp(value);
      if(!this.volume)this.stopContacts();
      if(this.running) this.master.gain.setTargetAtTime(this.volume*(this.duck ? .53 : 1),this.ctx.currentTime,.04);
    }
    touch(kind){
      const ctx=this.ctx;
      if(!this.running||!this.volume||this.camera!=='driver'||ctx?.state!=='running')return;
      if(!Object.hasOwn(lengths,kind)||ctx.currentTime-this.lastTouch<.055)return;
      this.lastTouch=ctx.currentTime;
      const source=ctx.createBufferSource();
      source.buffer=contact(ctx,kind);
      source.playbackRate.value=.96+.08*Math.random();
      source.connect(this.master);
      source.onended=()=>{this.contacts.delete(source);source.disconnect()};
      this.contacts.add(source);
      source.start();
    }
    stopContacts(){
      for(const source of this.contacts)source.stop();
      this.contacts.clear();
    }
    update(kmh,camera,radioPlaying){
      if(!this.running) return;
      if(camera!==this.camera){
        this.camera=camera;
        this.stopContacts();
      }
      const now=this.ctx.currentTime;
      const first=this.last===null, dt=now-this.last;
      if(!first&&dt<.03) return;
      const v=clamp(kmh,200), pace=v/100;
      const [motor,tires,air,cutoff]=views[camera]||views.driver;
      if(first) this.gear=0;
      else{
        const throttle=clamp((v-this.speed)/dt/6);
        this.load+=(throttle-this.load)*(1-Math.exp(-dt*5));
      }
      const gear=this.gear;
      while(this.gear<3&&v>=up[this.gear]) this.gear++;
      while(this.gear>0&&v<down[this.gear]) this.gear--;
      if(!first&&gear!==this.gear){
        this.shift=now;
        if(dt<.5&&Math.abs(gear-this.gear)===1)this.touch('shift');
      }
      this.last=now;
      this.speed=v;
      const lift=Math.max(0,1-(now-this.shift)/.26);
      const uneven=Math.sin(5.39*now)+Math.sin(8.61*now)+.5*Math.sin(14.72*now);
      const rpm=v*ratios[this.gear]+Math.exp(-v*.124)*(745+400*this.load)
        +uneven*(4+13*Math.exp(-v*.08));
      const target=(param,value,lag=.12)=>param.setTargetAtTime(value,now,first ? .01 : lag);
      this.rpm=rpm;
      target(this.engine.rate,rpm/1200,.085);
      target(this.engine.cutoff,cutoff*(.81+.21*pace+.61*this.load));
      target(this.engine.gain,motor*(.082+.034*pace+.067*this.load)*(1-.48*lift),.056);
      // Filtered tread rumble and faster air hiss follow ground speed through shifts.
      target(this.road.rate,.58+.6*pace);
      target(this.road.cutoff,250+300*pace);
      target(this.road.gain,tires*.205*Math.pow(pace,.72)*(1+.039*uneven));
      target(this.wind.rate,.91+.12*pace);
      target(this.wind.cutoff,1050+1100*pace);
      target(this.wind.gain,air*.103*Math.pow(pace,1.42)*(1+.09*Math.sin(.99*now)+.08*Math.sin(1.48*now)));
      if(this.duck!==!!radioPlaying){
        this.duck=!!radioPlaying;
        target(this.master.gain,this.volume*(this.duck ? .53 : 1),this.duck ? .13 : .42);
      }
    }
    pause(){
      if(!this.running) return;
      this.running=false;
      this.stopContacts();
      const ctx=this.ctx;
      this.master.gain.setTargetAtTime(0,ctx.currentTime,.022);
      this.timer=setTimeout(()=>ctx.suspend().catch(()=>{}),175);
    }
    destroy(){
      const ctx=this.ctx;
      if(!ctx) return;
      clearTimeout(this.timer);
      this.running=false;
      this.stopContacts();
      if(this.master) this.master.gain.setTargetAtTime(0,ctx.currentTime,.018);
      setTimeout(()=>ctx.close().catch(()=>{}),140);
      this.ctx=this.master=this.engine=this.wind=this.road=null;
    }
  };
})();

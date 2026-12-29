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

  function startEngine(ctx,bus){
    const rate=16000, buf=ctx.createBuffer(1,rate*.8,rate), data=buf.getChannelData(0);
    // Key detent, starter solenoid, then the spring returning the key to Run.
    function click(at,force){
      for(let i=0;i<rate*.09;i++){
        const t=i/rate;
        data[Math.round(at*rate)+i]+=force*(Math.random()-.5)*Math.exp(-260*t)
          +force*(.44*Math.sin(3400*t)+.26*Math.sin(8800*t))*Math.exp(-105*t);
      }
    }
    click(.03,.097); click(.115,.11); click(.68,.059);
    // The pinion drives the flywheel unevenly against four compression
    // strokes per revolution. It spins free and falls silent as the V8 fires.
    let crank=0;
    for(let i=0;i<data.length;i++){
      const t=i/rate-.12;
      if(t<0)continue;
      const drag=Math.sin(crank*4);
      const speed=2.95+.75*clamp(t/.35)-.34*drag+2*clamp((t-.43)/.09);
      crank+=2*Math.PI*speed/rate;
      const envelope=clamp(t/.035)*clamp((.56-t)/.13);
      data[i]+=envelope*(1+.25*drag)*(.032*Math.sin(16*crank)
        +.021*Math.sin(157*crank)+.014*(Math.random()-.5));
    }
    const starter=ctx.createBufferSource(), gate=ctx.createGain();
    const engine=layer(ctx,gate,exhaust(ctx),36,520), now=ctx.currentTime;
    starter.buffer=buf;
    starter.connect(bus);
    starter.onended=()=>starter.disconnect();
    starter.start(now);
    // Separate automation lets the normal speed and camera mix keep updating.
    gate.connect(bus);
    gate.gain.setValueAtTime(0,now);
    gate.gain.setValueAtTime(0,now+.55);
    gate.gain.linearRampToValueAtTime(1.22,now+.67);
    gate.gain.linearRampToValueAtTime(1,now+.8);
    if(engine.detune){
      engine.detune.setValueAtTime(-900,now+.55);
      engine.detune.linearRampToValueAtTime(790,now+.67);
      engine.detune.linearRampToValueAtTime(0,now+.8);
    }
    return engine;
  }

  window.DriveSound=class DriveSound {
    constructor(){
      this.volume=.5;
      this.ctx=null;
      this.running=false;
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
          this.engine=startEngine(ctx,this.master);
          this.road=layer(ctx,this.master,air,53,400);
          this.wind=layer(ctx,this.master,air,220,1450,2.53);
        }
        this.duck=!!radioPlaying;
        this.running=true;
        this.last=null;
        this.shift=-1;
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
      if(this.running) this.master.gain.setTargetAtTime(this.volume*(this.duck ? .53 : 1),this.ctx.currentTime,.04);
    }
    update(kmh,camera,radioPlaying){
      if(!this.running) return;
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
      if(!first&&gear!==this.gear) this.shift=now;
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
      const ctx=this.ctx;
      this.master.gain.setTargetAtTime(0,ctx.currentTime,.022);
      this.timer=setTimeout(()=>ctx.suspend().catch(()=>{}),175);
    }
    destroy(){
      const ctx=this.ctx;
      if(!ctx) return;
      clearTimeout(this.timer);
      this.running=false;
      if(this.master) this.master.gain.setTargetAtTime(0,ctx.currentTime,.018);
      setTimeout(()=>ctx.close().catch(()=>{}),140);
      this.ctx=this.master=this.engine=this.wind=this.road=null;
    }
  };
})();

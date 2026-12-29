'use strict';
(() => {
  const body=document.body, startButton=$('driveStart'), pauseButton=$('drivePause');
  const views=['driver','chase','road'], names=['Driver','Chase','Road'];
  const options=[30,50,70,90,110], canvas=$('routeCanvas');
  let scene, sound, running=false, active=false, view=0, speed=0, distance=0, lastTime=0, frameId;
  let desired=2, volume=limit(Number(read('ambience',50)),0,100), previous=volume||50;
  const level=$('ambience'), speedText=$('tripSpeed'), mileage=$('tripDistance');
  const player=$('roadPlayer'), cam=$('cameraView');
  const speedDial=$('speedDial'), interior=document.querySelector('.interior');
  // Angles at each 20 km/h mark on the photographed instrument.
  const needleDegrees=[139,162,188,214,241,267,295];
  function speedAngle(kmh){
    const tick=limit(kmh/20,0,needleDegrees.length-1);
    const left=Math.min(needleDegrees.length-2,Math.floor(tick));
    return needleDegrees[left]+(tick-left)*(needleDegrees[left+1]-needleDegrees[left]);
  }
  let loaded,attempt=0;
  function setLevel(v){
    volume=v; level.value=v; if(v)previous=v;
    const b=$('roadMute');
    b.setAttribute('aria-pressed',String(!v));
    b.title=(v?'Mute':'Unmute')+' engine and road'; b.setAttribute('aria-label',b.title);
    sound?.setVolume(v/100);
  }
  level.oninput=()=>setLevel(+level.value);
  level.onchange=()=>save('ambience',volume);
  $('roadMute').onclick=()=>{setLevel(volume?0:previous);save('ambience',volume)};
  function cruise(n){
    desired=limit(n,0,options.length-1);
    $('slower').disabled=desired===0;
    $('faster').disabled=desired===options.length-1;
    $('speedDisplay').title='Cruise at '+options[desired]+' km/h';
    if(active)notify($('speedDisplay').title);
  }
  $('slower').onclick=()=>cruise(desired-1);
  $('faster').onclick=()=>cruise(desired+1);
  // Follow the road rather than the display refresh rate. The body settles
  // more slowly than the wheel, and the leather fob hangs from its own ring.
  const cabin=document.querySelector('.cabin'),wheel=cabin.querySelector('.spokes');
  const fob=cabin.querySelector('.ignition'),light=cabin.querySelector('.sunlight');
  const journalCover=document.querySelector('.notebook'),key=startButton.querySelector('b');
  const dash=$('dashboard'),reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let lookUp,steer=0,lean=0,pitch=0,swing=0,rate=0,shade=0;
  function resetMotion(){
    lookUp?.cancel();lookUp=null;
    steer=lean=pitch=swing=rate=shade=0;
    for(const el of [cabin,light,wheel,fob,interior,key])el.removeAttribute('style');
    dash.style.removeProperty('--shade');
  }
  function followRoad(dt,accel){
    speedDial.style.setProperty('--pointer',speedAngle(speed)+'deg');
    if(reduceMotion.matches)return;
    const follow=(a,b,k)=>a+(b-a)*(-Math.expm1(-dt*k));
    steer=follow(steer,scene.steer*Math.min(1,speed/10),9);
    lean=follow(lean,scene.lateralG,5.3);
    pitch=follow(pitch,accel/3.6,4.6);
    shade=follow(shade,scene.shade,14);
    // Short substeps keep the damped pendulum stable on slower phones.
    for(let t=dt;t>0;t-=1/90){
      const h=Math.min(t,1/90);
      rate+=h*(72*(scene.lateralG*25+scene.heave*.55-swing)-4.7*rate);
      swing+=h*rate;
    }
    if(view)return;
    const roll=-lean*.87, lift=pitch*.066-scene.heave*.28;
    cabin.style.transform='translate3d('+(lean*.55).toFixed(3)+'vmin,'+lift.toFixed(3)+'vmin,0) rotate('+roll.toFixed(3)+'deg) scale(1.014)';
    wheel.style.transform='rotate('+steer.toFixed(2)+'deg)';
    key.style.transform=fob.style.transform='rotate('+limit(swing,-17,17).toFixed(2)+'deg)';
    light.style.opacity=(.4*(1-shade)).toFixed(2);
    light.style.transform='translate3d('+((scene.sun-.33)*85).toFixed(2)+'%,0,0)';
    const dim=(shade*.35).toFixed(2);
    interior.style.setProperty('--shade',dim);
    dash.style.setProperty('--shade',dim);
  }
  reduceMotion.addEventListener('change',resetMotion);
  function draw(dt=0,accel=0){
    scene.draw(distance,views[view],speed);
    const n=String(Math.round(speed)), trip=(distance/1000).toFixed(1)+' km';
    if(speedText.textContent!==n)speedText.textContent=n;
    if(mileage.textContent!==trip)mileage.textContent=trip;
    followRoad(dt,accel);
    sound?.update(speed,views[view],official.active());
  }
  function resize(){
    if(!active)return;
    scene.resize(canvas.clientWidth,canvas.clientHeight);draw();
  }
  const observer=new ResizeObserver(resize);
  function camera(i){
    lookUp?.cancel();lookUp=null;
    view=i;
    body.dataset.camera=views[view]; player.hidden=!view;
    cam.querySelector('span').textContent=names[view];
    cam.setAttribute('aria-label',names[view]+' view. Switch to '+names[(view+1)%views.length]+' camera');
    cam.title='Switch to '+names[(view+1)%views.length]+' view (C)';
    resize();
  }
  cam.onclick=()=>camera((view+1)%views.length);
  function step(t){
    if(!active||!running)return;
    const dt=lastTime?limit((t-lastTime)/1000,0,.12):0;
    lastTime=t;
    const delta=options[desired]-speed;
    const change=limit(delta,-13*dt,dt*(11-.049*speed));
    distance+=(speed+.5*change)*dt/3.6;
    speed+=change;
    draw(dt,dt?change/dt:0);
    frameId=requestAnimationFrame(step);
  }
  function run(on){
    running=on;
    if(lookUp&&lookUp.playState!=='finished')on?lookUp.play():lookUp.pause();
    body.classList.toggle('parked',!running);
    const text=on?'Pause drive':'Resume drive';
    pauseButton.title=text+' (Space)';pauseButton.setAttribute('aria-label',text);
    lastTime=0;
    cancelAnimationFrame(frameId);
    if(on){
      sound?.start(official.active()).then(ok=>{if(!ok&&running&&active&&volume)notify('Road audio unavailable in this browser.')});
      frameId=requestAnimationFrame(step);
    }else sound?.pause();
  }
  pauseButton.onclick=()=>run(!running);
  function exit(){
    attempt++;active=running=false; cancelAnimationFrame(frameId);
    resetMotion();
    observer.disconnect();sound?.destroy();sound=null;
    body.classList.remove('driving','parked');delete body.dataset.camera;
    $('road').hidden=$('driveTools').hidden=true;
    journalCover.inert=startButton.inert=false;
    startButton.disabled=false;startButton.querySelector('span').textContent='Start';
    clearTimeout(alertTimer);$('toast').hidden=true;
    startButton.focus({preventScroll:true});
  }
  startButton.onclick=async()=>{
    if(active||startButton.disabled)return;
    official.fold();
    window.scrollTo(0,0);
    journalCover.inert=true;
    startButton.disabled=true;
    startButton.querySelector('span').textContent='Starting…';
    const ticket=++attempt;
    const ignition=new Promise(resolve=>setTimeout(resolve,800));
    try{
      if(window.DriveSound){
        sound=new DriveSound();
        sound.setVolume(volume/100);
        // Unlock on the original tap, including iOS, before waiting for textures.
        sound.start(official.active()).then(ok=>{if(!ok&&ticket===attempt&&volume)notify('Road audio unavailable in this browser.')});
      }
      loaded??=MountainRoad.create(canvas);
      const [road]=await Promise.all([loaded,ignition]);
      if(ticket!==attempt)return;
      scene=road;
      distance=0;speed=0;
      const restingY=dash.getBoundingClientRect().top;
      startButton.inert=true;
      $('road').hidden=$('driveTools').hidden=false;
      body.classList.add('driving');active=true;
      camera(0);
      // Lift the driver's gaze from the key towards the road. The dashboard
      // keeps its own suspension transform underneath this one-off movement.
      if(!reduceMotion.matches){
        const dy=restingY-dash.getBoundingClientRect().top;
        lookUp=cabin.animate([{translate:'0 '+dy+'px'},{translate:'0 0'}],
          {duration:1020,easing:'cubic-bezier(.34,.08,.2,1)'});
        swing=-5;rate=20;
      }
      observer.observe(canvas);
      running=true;lastTime=0;
      pauseButton.title='Pause drive (Space)';pauseButton.setAttribute('aria-label','Pause drive');
      frameId=requestAnimationFrame(step);
      pauseButton.focus({preventScroll:true});
      if(document.hidden)run(false);
    }catch(error){
      if(ticket!==attempt)return;
      loaded=null;exit();notify('The road could not load. Try starting again.');
      console.warn(error);
    }
  };
  $('driveExit').onclick=exit;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&running)run(false)
  });
  addEventListener('pagehide',()=>{if(active||startButton.disabled)exit()});
  document.addEventListener('keydown',e=>{
    if(journal.open||snapshot.open||!active||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.key==='Escape'){exit();return}
    if(e.target.closest('input,textarea,[role=slider]'))return;
    switch(e.key.toLowerCase()){
      case 'c':cam.click();break;
      case 'arrowup':$('faster').click();break;
      case 'arrowdown':$('slower').click();break;
      case ' ':if(e.target.closest('button')&&e.target!==pauseButton)return;
        if(!e.repeat)run(!running);break;
      default:return;
    }
    e.preventDefault();
  });
  setLevel(Number.isFinite(volume)?volume:50);
  cruise(2);
  startButton.hidden=false;
})();

'use strict';
(() => {
  const body=document.body, retryButton=$('retryRoad'), pauseButton=$('drivePause');
  const views=['driver','chase','road'], names=['Driver','Chase','Road'];
  const options=[30,50,70,90,110], canvas=$('routeCanvas');
  let scene, sound, running=false, active=false, view=0, speed=0, lastTime=null, frameId;
  let desired=2, volume=limit(Number(read('ambience',50)),0,100), previous=volume||50;
  const level=$('ambience'), speedText=$('tripSpeed'), meter=new MaverickMeter();
  const player=$('roadPlayer'), cam=$('cameraView');
  const speedDial=$('speedDial'), interior=document.querySelector('.interior');
  // Angles at each 20 km/h mark on the photographed instrument.
  const needleDegrees=[139,162,188,214,241,267,295];
  function speedAngle(kmh){
    const tick=limit(kmh/20,0,needleDegrees.length-1);
    const left=Math.min(needleDegrees.length-2,Math.floor(tick));
    return needleDegrees[left]+(tick-left)*(needleDegrees[left+1]-needleDegrees[left]);
  }
  let paused=false,away=false;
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
    if(running)advanceTo(performance.now());
    desired=limit(n,0,options.length-1);
    $('slower').disabled=desired===0;
    $('faster').disabled=desired===options.length-1;
    $('speedDisplay').title='Cruise at '+options[desired]+' km/h';
    if(active)notify($('speedDisplay').title);
  }
  $('slower').onclick=()=>cruise(desired-1);
  $('faster').onclick=()=>cruise(desired+1);
  // The body settles more slowly than the wheel.
  const cabin=document.querySelector('.cabin'),wheel=cabin.querySelector('.spokes');
  const shaft=cabin.querySelector('.shaft'),mirror=cabin.querySelector('.rear-view');
  const light=cabin.querySelector('.sunlight');
  const dash=$('dashboard'),reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  // The full cockpit fits on wide screens.
  const wide=matchMedia('(min-width:560px) and (aspect-ratio > 6/5)');
  const panoramic=matchMedia('(min-aspect-ratio:183/100) and (min-width:560px)');
  const rear=$('rearGlass'),wing=$('sideGlass'),right=$('rightGlass');
  const gaze=new DriverGlances(),knees=cabin.querySelector('.knees');
  const glass={rear,wing,right};
  const portrait=new RonuMirror(()=>{if(active&&full)paintMirror('rear')});
  const hand=new MirrorHands($('mirrorHand'),{
    steering:()=>steer, watch:()=>watch,
    lift:side=>driver?.liftHand(side)
  });
  const mirrors=new MirrorControls(key=>{
    if(active&&full)paintMirror(key);
  },hand);
  function paintMirror(key){
    scene.rear(glass[key],meter.route,speed,key,mirrors.angles[key],full&&wide.matches?portrait:null,gaze);
  }
  for(const trigger of [mirrors.button,...cabin.querySelectorAll('[data-look=mirror],[data-look=left]')]){
    for(const event of ['pointerenter','focus'])trigger.addEventListener(event,()=>hand.prepare(),{once:true});
  }
  const watch=window.RonuWatch?new RonuWatch(wheel):null;
  const lamps=cabin.querySelector('.lamps');
  cabin.querySelectorAll('[data-look]').forEach(button=>{
    button.onclick=()=>{
      const mirrorKey={mirror:'rear',left:'wing'}[button.dataset.look];
      if(mirrorKey&&full&&wide.matches)mirrors.open(mirrorKey,button);
      else if(full&&wide.matches&&running&&!reduceMotion.matches)gaze.glance(button.dataset.look);
    };
  });
  for(const event of ['pointermove','pointerdown','focusin']){
    dash.addEventListener(event,()=>{gaze.quiet=2.8},{passive:true});
  }
  const notesButton=$('driveNotes'),tools=$('driveTools');
  let seating,cluster,driver,full=false,reflect=0;
  async function loadSeat(){
    if(!seating){
      const assets=['v5-cabin.webp','v6-driver.webp','v5-legs.webp'];
      seating=Promise.all(assets.map(src=>{
        const im=new Image();im.src=src;return im.decode().then(()=>im)
      })).then(()=>{
        cluster=new MaverickGauges($('instruments'));
      }).catch(()=>{seating=null});
    }
    return seating;
  }
  function positionSeat(){
    gaze.reset();
    full=view===0&&!!cluster;
    if(full&&wide.matches&&!driver&&window.VenceDriver){
      driver=new VenceDriver($('driver3d'));
      driver.mount();
    }
    body.classList.toggle('pov',full);
    mirrors.setAvailable(full&&wide.matches);
    if(!full||!wide.matches)hand.stop();
    if(full&&notesButton.parentNode!==cabin)cabin.append(notesButton);
    if(!full&&notesButton.parentNode!==tools)tools.prepend(notesButton);
    reflect=0;
    showTools();
  }
  // A pointer coming back reveals the small driving controls. Tab and
  // touch users always have the same controls and hit targets.
  let idleTimer;
  function showTools(){
    if(!full||!wide.matches)return;
    tools.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer=setTimeout(()=>tools.classList.add('idle'),3200);
  }
  for(const event of ['pointermove','pointerdown','keydown','focusin'])
    addEventListener(event,showTools,{passive:true});
  wide.addEventListener('change',async()=>{
    if(!active)return;
    if(wide.matches&&!cluster)await loadSeat();
    if(active){positionSeat();resize()}
  });
  function updateDisplays(dt){
    if(!full)return;
    // Share the motor's current gear and rpm. The dials still work without audio.
    const fallback=speed<32?speed*82+745*Math.exp(-speed*.124):
      speed*(speed<57?52:speed<84?35:26);
    if(wide.matches)cluster.paint(speed,meter.total,sound?.rpm||fallback,meter.seconds,dt,scene.lateralG,meter.trip);
    reflect-=dt;
    if(reflect<=0){
      paintMirror('rear');
      if(wide.matches)paintMirror('wing');
      if(panoramic.matches)paintMirror('right');
      reflect=1/24;
    }
  }
  let steer=0,lean=0,pitch=0,shade=0,rightShade=0;
  let reduced=reduceMotion.matches;
  function syncMotion(){
    // A media query can already match inside a frame before its change
    // event arrives. Settle the camera immediately, retaining steering.
    if(reduced===reduceMotion.matches)return;
    reduced=reduceMotion.matches;
    gaze.reset();
    lean=pitch=shade=rightShade=0;
    for(const el of [cabin,light,interior,shaft,mirror,knees,lamps])el.removeAttribute('style');
    dash.style.removeProperty('--shade');
    dash.style.removeProperty('--radio-glow');
  }
  function followRoad(dt,accel){
    speedDial.style.setProperty('--pointer',speedAngle(speed)+'deg');
    const follow=(a,b,k)=>a+(b-a)*(-Math.expm1(-dt*k));
    steer=follow(steer,scene.steer*Math.min(1,speed/10),9);
    if(!view)wheel.style.transform='rotate('+steer.toFixed(2)+'deg)';
    if(full){
      watch?.update(meter.seconds,steer,shade,scene.sun,reduceMotion.matches);
      if(wide.matches){
        hand.updateWatch(watch?.revision);
        const sun=reduceMotion.matches ? .5 : Math.round(scene.sun*128)/128;
        driver?.draw(steer,watch,sun,Math.round(shade*32)/32);
      }
    }
    if(reduceMotion.matches)return;
    lean=follow(lean,scene.lateralG,5.3);
    pitch=follow(pitch,accel/3.6,4.6);
    shade=follow(shade,scene.shade,14);
    rightShade=follow(rightShade,scene.passengerShade,13);
    if(view)return;
    const look=full&&wide.matches?scene.look:0;
    const gx=full?gaze.x:0, gy=full?gaze.y:0;
    const roll=-lean*.87-look*.26;
    const lift=pitch*(full ? .20:.066)-scene.heave*.28;
    // The nearer steering shaft moves a little further than the dash as
    // the driver's head leans. Stay inside the bleed even in tight bends.
    const side=full?(-look*.43+lean*.22-gx*1.25):lean*.55;
    // Quiet breathing while looking ahead. A longer release than inhale,
    // never moving the camera more than one part per thousand of the frame.
    const phase=meter.seconds*1.36+.22*Math.sin(meter.seconds*.42);
    const breath=full&&wide.matches ? .075*(Math.sin(phase)+.20*Math.sin(phase*2)) : 0;
    const rise=lift-(gy>0?2.38:1.55)*gy+breath;
    const zoom=full?(1.017+Math.abs(gx)*.035+Math.max(gy,0)*.062+Math.abs(lean)*.009).toFixed(4):'1.014';
    const perspective=gx?' perspective(140vw) rotateY('+(-gx*2.1).toFixed(3)+'deg)':'';
    cabin.style.transform='translate3d('+side.toFixed(3)+(full?'vw,':'vmin,')+rise.toFixed(3)+'vmin,0) rotate('+(roll+gx*.34).toFixed(3)+'deg) scale('+zoom+')'+perspective;
    if(full){
      shaft.style.translate=(-look*.16-gx*.52).toFixed(3)+'vw '+(pitch*.15-gy*.59+breath*.45).toFixed(3)+'vmin';
      knees.style.setProperty('--pedal',(-pitch*.75+scene.heave*.10).toFixed(3)+'vmin');
      lamps.style.opacity=(.30+shade*.63).toFixed(2);
      dash.style.setProperty('--radio-glow',(.34+rightShade*.59).toFixed(2));
    }
    light.style.opacity=((full ? .24 : .4)*(1-shade)).toFixed(2);
    light.style.transform='translate3d('+((scene.sun-(full ? .50 : .33))*85).toFixed(2)+'%,0,0)';
    const dim=(shade*(full ? .21:.35)).toFixed(2);
    interior.style.setProperty('--shade',dim);
    dash.style.setProperty('--shade',(rightShade*.44).toFixed(2));
  }
  reduceMotion.addEventListener('change',syncMotion);
  function draw(dt=0,accel=0){
    syncMotion();
    if(full&&!reduced&&dt){
      const busy=!running||mirrors.isOpen||official.expanded()||journal.open;
      gaze.step(dt,scene,busy,wide.matches);
    }
    scene.draw(meter.route,views[view],speed,full&&wide.matches ? .375 : undefined,gaze.x,gaze.y,full&&panoramic.matches);
    const n=String(Math.round(speed));
    if(speedText.textContent!==n)speedText.textContent=n;
    followRoad(dt,accel);
    if(running)sound?.update(speed,views[view],official.active());
    updateDisplays(dt);
  }
  let parkedLookFrame=0,parkedLookTime=0;
  function drawParkedLook(now){
    parkedLookFrame=0;
    if(running||!paused||!full||!wide.matches||reduceMotion.matches||document.hidden||away)return;
    const dt=Math.min(.1,Math.max(0,(now-parkedLookTime)/1000));
    parkedLookTime=now;
    draw(dt);
    if(gaze.target!=='forward')parkedLookFrame=requestAnimationFrame(drawParkedLook);
  }
  function lookAtMirror(){
    if(!full||!wide.matches||reduceMotion.matches)return;
    gaze.glance('mirror');
    if(paused&&!running&&!parkedLookFrame){
      parkedLookTime=performance.now();
      parkedLookFrame=requestAnimationFrame(drawParkedLook);
    }
  }
  $('mirrorGlance').onclick=lookAtMirror;
  function resize(){
    if(!active)return;
    scene.resize(canvas.clientWidth,canvas.clientHeight);draw();
  }
  const observer=new ResizeObserver(resize);
  function camera(i){
    view=i;positionSeat();
    if(view===1&&!scene.car){
      const current=scene;
      current.chaseCar().then(()=>{
        if(active&&scene===current&&view===1){
          if(!current.car){camera(2);notify('Exterior camera unavailable.')}
          else if(!running)draw();
        }
      });
    }
    body.dataset.camera=views[view]; player.hidden=!view;
    cam.querySelector('span').textContent=names[view];
    cam.setAttribute('aria-label',names[view]+' view. Switch to '+names[(view+1)%views.length]+' camera');
    cam.title='Switch to '+names[(view+1)%views.length]+' view (C)';
    resize();
  }
  cam.addEventListener('pointerenter',()=>{if(active&&view===0)scene.chaseCar()});
  cam.onclick=()=>camera((view+1)%views.length);
  // Account for elapsed time at each speed change and lifecycle boundary,
  // even if no animation frame was delivered immediately before it.
  function advanceTo(t){
    const dt=Math.max(0,(t-lastTime)/1000);
    if(dt){
      speed=meter.drive(dt,speed,options[desired]);
      lastTime=t;
    }
    return dt;
  }
  function step(t){
    if(!running)return;
    const initial=speed,dt=advanceTo(t);
    draw(Math.min(.2,dt),dt?(speed-initial)/dt:0);
    frameId=requestAnimationFrame(step);
  }
  // Keep ambient Web Audio separate from the station. On touch devices
  // its context can be created on the first gesture, without a start screen.
  function enableAmbience(){
    if(!running||!window.DriveSound)return;
    if(!sound){
      sound=new DriveSound();
      sound.setVolume(volume/100);
    }
    if(!sound.running)sound.start(official.active());
    else if(sound.ctx?.state==='suspended')sound.ctx.resume().catch(()=>{});
  }
  addEventListener('pointerup',enableAmbience);
  addEventListener('keydown',enableAmbience);
  // Only the driver's physical interactions make a sound. Automatic
  // station changes and synthetic clicks should stay quiet.
  document.addEventListener('click',event=>{
    if(!event.isTrusted||view!==0||!running)return;
    const b=event.target.closest('button');
    if(!b)return;
    if(b.id==='driveNotes'||b.id==='fold')sound?.touch('book');
    else if(b.id==='volume'||b.id==='tune')sound?.touch('dial');
    else if(['officialAlpha','reconnect','read','station'].includes(b.id))sound?.touch('key');
  },true);
  function syncRun(){
    if(!active)return;
    const on=!paused&&!document.hidden&&!away;
    if(on===running)return;
    if(running)advanceTo(performance.now());
    running=on;
    body.classList.toggle('parked',!on);
    const text=on?'Pause drive':'Resume drive';
    pauseButton.title=text+' (Space)';pauseButton.setAttribute('aria-label',text);
    if(on){
      lastTime=performance.now();
      if(sound)enableAmbience();
      frameId=requestAnimationFrame(step);
    }else{
      cancelAnimationFrame(frameId);
      meter.flush();
      sound?.pause();
    }
  }
  pauseButton.onclick=()=>{
    paused=!paused;
    syncRun();
    if(running)enableAmbience();
  };
  async function enterRoad(){
    retryButton.hidden=true;
    try{
      const [road]=await Promise.all([MountainRoad.create(canvas),loadSeat()]);
      scene=road;
      speed=0;meter.start();
      if(cluster)cluster.rpm=810;
      $('road').hidden=$('driveTools').hidden=false;
      body.classList.add('driving');active=true;
      camera(0);
      observer.observe(canvas);
      syncRun();
    }catch(error){
      // The tuner and notes remain available if a road texture is missing.
      active=false;
      observer.disconnect();
      body.classList.remove('driving','parked','pov');delete body.dataset.camera;
      $('road').hidden=$('driveTools').hidden=true;
      retryButton.hidden=false;
      notify('The road could not load.');
      console.warn(error);
    }
  }
  retryButton.onclick=enterRoad;
  document.addEventListener('visibilitychange',syncRun);
  addEventListener('pagehide',e=>{
    away=true;syncRun();meter.flush();
    if(!e.persisted)sound?.destroy();
  });
  addEventListener('pageshow',()=>{away=false;syncRun()});
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||mirrors.isOpen||(e.target.closest('#mirrorTools')&&e.key!=='ArrowRight')||journal.open||snapshot.open||!active||e.altKey||e.metaKey||e.ctrlKey)return;
    syncMotion();
    if(e.key==='Escape'){if(running)pauseButton.click();return}
    if(e.target.closest('input,textarea,[role=slider]'))return;
    if(full&&wide.matches&&!reduceMotion.matches&&!e.repeat&&!official.expanded()){
      const code=e.key.toLowerCase();
      if(code==='g'){gaze.toggle.click();e.preventDefault();return}
      const glance={arrowleft:'left',arrowright:'mirror',d:'dials'}[code];
      if(glance==='mirror'){lookAtMirror();e.preventDefault();return}
      if(glance&&running){gaze.glance(glance);e.preventDefault();return}
    }
    switch(e.key.toLowerCase()){
      case 'c':cam.click();break;
      case 'arrowup':$('faster').click();break;
      case 'arrowdown':$('slower').click();break;
      case ' ':if(e.target.closest('button')&&e.target!==pauseButton)return;
        if(!e.repeat)pauseButton.click();break;
      default:return;
    }
    e.preventDefault();
  });
  setLevel(Number.isFinite(volume)?volume:50);
  cruise(2);
  enterRoad();
})();

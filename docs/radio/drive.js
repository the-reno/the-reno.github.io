'use strict';
(() => {
  const body=document.body, startButton=$('driveStart'), pauseButton=$('drivePause');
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
  let loaded,releaseTimer,attempt=0;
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
  const shaft=cabin.querySelector('.shaft'),mirror=cabin.querySelector('.rear-view');
  const fob=cabin.querySelector('.ignition'),light=cabin.querySelector('.sunlight');
  const journalCover=document.querySelector('.notebook'),key=startButton.querySelector('b');
  const dash=$('dashboard'),reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  // Keep the same powered radio element when entering the driver's seat.
  const wide=matchMedia('(min-width:800px) and (aspect-ratio > 6/5)');
  const rear=$('rearGlass'),wing=$('sideGlass');
  const gaze=new DriverGlances(),reflection=cabin.querySelector('.reflection'),knees=cabin.querySelector('.knees');
  cabin.querySelectorAll('[data-look]').forEach(button=>{
    button.onclick=()=>{
      if(full&&running&&!reduceMotion.matches)gaze.glance(button.dataset.look);
    };
  });
  for(const event of ['pointermove','pointerdown','focusin']){
    dash.addEventListener(event,()=>{gaze.quiet=2.8},{passive:true});
  }
  let seating,cluster,full=false,reflect=0;
  async function loadSeat(){
    if(!wide.matches)return;
    if(!seating){
      const assets=['seat.webp','vence-gt.webp','vence-mirror.webp','vence-blink.webp','driver-denim.webp','rear-mirror.webp'];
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
    full=view===0&&wide.matches&&!!cluster;
    body.classList.toggle('pov',full);
    reflect=0;
  }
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
    cluster.paint(speed,meter.total,sound?.rpm||fallback,meter.seconds,dt,scene.lateralG,meter.trip);
    reflect-=dt;
    if(reflect<=0){
      scene.rear(rear,meter.route,speed);
      scene.rear(wing,meter.route,speed,true);
      reflect=1/24;
    }
  }
  let lookUp,steer=0,lean=0,pitch=0,swing=0,rate=0,shade=0,rightShade=0;
  function resetMotion(){
    lookUp?.cancel();lookUp=null;
    gaze.reset();
    steer=lean=pitch=swing=rate=shade=rightShade=0;
    for(const el of [cabin,light,wheel,fob,interior,key,shaft,mirror,reflection,knees])el.removeAttribute('style');
    dash.style.removeProperty('--shade');
  }
  function followRoad(dt,accel){
    speedDial.style.setProperty('--pointer',speedAngle(speed)+'deg');
    const follow=(a,b,k)=>a+(b-a)*(-Math.expm1(-dt*k));
    steer=follow(steer,scene.steer*Math.min(1,speed/10),9);
    if(!view)wheel.style.transform='rotate('+steer.toFixed(2)+'deg)';
    if(reduceMotion.matches)return;
    lean=follow(lean,scene.lateralG,5.3);
    pitch=follow(pitch,accel/3.6,4.6);
    shade=follow(shade,scene.shade,14);
    rightShade=follow(rightShade,scene.passengerShade,13);
    // Short substeps keep the damped pendulum stable on slower phones.
    for(let t=dt;t>0;t-=1/90){
      const h=Math.min(t,1/90);
      rate+=h*(72*(scene.lateralG*25+scene.heave*.55-swing)-4.7*rate);
      swing+=h*rate;
    }
    if(view)return;
    const look=full?scene.look:0;
    const gx=full?gaze.x:0, gy=full?gaze.y:0;
    const roll=-lean*.87-look*.26;
    const lift=pitch*(full ? .20:.066)-scene.heave*.28;
    // The nearer steering shaft moves a little further than the dash as
    // the driver's head leans. Stay inside the bleed even in tight bends.
    const side=full?(-look*.61+lean*.22-gx*1.8):lean*.55;
    const rise=lift-(gy>0?6.1:2.0)*gy;
    const perspective=gx?' perspective(140vw) rotateY('+(-gx*5.4).toFixed(3)+'deg)':'';
    cabin.style.transform='translate3d('+side.toFixed(3)+(full?'vw,':'vmin,')+rise.toFixed(3)+'vmin,0) rotate('+(roll+gx*.34).toFixed(3)+'deg) scale('+(full?'1.021':'1.014')+')'+perspective;
    if(full){
      shaft.style.translate=(-look*.46-gx*.78).toFixed(3)+'vw '+(pitch*.17-gy*.9).toFixed(3)+'vmin';
      mirror.style.translate=(-look*.12-gx*.45).toFixed(3)+'vw '+(-Math.min(0,gy)*1.4).toFixed(3)+'vmin';
      reflection.style.setProperty('--blink',gaze.lids.toFixed(2));
      mirror.style.scale=(1+Math.max(gx,0)*.041).toFixed(3);
      reflection.style.translate=(look*4.8+gx*9).toFixed(2)+'% '+(gy*6-scene.heave*.5).toFixed(2)+'%';
      knees.style.setProperty('--pedal',(-pitch*.75+scene.heave*.10).toFixed(3)+'vmin');
    }
    key.style.transform=fob.style.transform='rotate('+limit(swing,-17,17).toFixed(2)+'deg)';
    light.style.opacity=(.4*(1-shade)).toFixed(2);
    light.style.transform='translate3d('+((scene.sun-.33)*85).toFixed(2)+'%,0,0)';
    const dim=(shade*(full ? .46:.35)).toFixed(2);
    interior.style.setProperty('--shade',dim);
    dash.style.setProperty('--shade',(rightShade*.44).toFixed(2));
  }
  reduceMotion.addEventListener('change',resetMotion);
  function draw(dt=0,accel=0){
    if(full&&!reduceMotion.matches&&dt){
      const busy=!$('alphaPanel').hidden;
      gaze.step(dt,scene,busy);
    }
    scene.draw(meter.route,views[view],speed,full ? .382 : undefined,gaze.x,gaze.y);
    const n=String(Math.round(speed));
    if(speedText.textContent!==n)speedText.textContent=n;
    followRoad(dt,accel);
    sound?.update(speed,views[view],official.active());
    updateDisplays(dt);
  }
  function resize(){
    if(!active)return;
    scene.resize(canvas.clientWidth,canvas.clientHeight);draw();
  }
  const observer=new ResizeObserver(resize);
  function camera(i){
    lookUp?.cancel();lookUp=null;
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
  function step(t){
    if(!active||!running)return;
    const dt=lastTime==null?0:Math.max(0,(t-lastTime)/1000);
    lastTime=t;
    // Integrate at most 50 ms per acceleration step, then coast the
    // remaining time. A frame dropped on a slower device costs no mileage.
    const target=options[desired],initial=speed;
    let travel=0,left=dt;
    while(left>0&&speed!==target){
      const a=speed<target?11-.049*speed:-13;
      const untilTarget=(target-speed)/a;
      const h=Math.min(left,.05,untilTarget);
      const next=h===untilTarget?target:speed+a*h;
      travel+=h*(speed+next)/7.2;
      speed=next;
      left-=h;
    }
    meter.advance(travel+left*speed/3.6,dt);
    // Bound suspension substeps after a long frame without losing road time.
    draw(Math.min(.2,dt),dt?(speed-initial)/dt:0);
    frameId=requestAnimationFrame(step);
  }
  function run(on){
    running=on;
    if(lookUp&&lookUp.playState!=='finished')on?lookUp.play():lookUp.pause();
    body.classList.toggle('parked',!running);
    const text=on?'Pause drive':'Resume drive';
    pauseButton.title=text+' (Space)';pauseButton.setAttribute('aria-label',text);
    lastTime=null;
    cancelAnimationFrame(frameId);
    if(on){
      sound?.start(official.active()).then(ok=>{if(!ok&&running&&active&&volume)notify('Road audio unavailable in this browser.')});
      frameId=requestAnimationFrame(step);
    }else{
      meter.flush();
      sound?.pause();
    }
  }
  pauseButton.onclick=()=>run(!running);
  function exit(){
    attempt++;active=running=false; cancelAnimationFrame(frameId);
    meter.flush();
    resetMotion();
    // Brief restarts can reuse the scene. Release the large backing stores
    // when the radio is left playing alone.
    clearTimeout(releaseTimer);
    releaseTimer=setTimeout(()=>{
      if(active||startButton.disabled)return;
      loaded=scene=seating=cluster=null;
      canvas.width=canvas.height=1;
      $('instruments').width=$('instruments').height=1;
    },20000);
    observer.disconnect();sound?.destroy();sound=null;
    body.classList.remove('driving','parked','pov');delete body.dataset.camera;
    $('road').hidden=$('driveTools').hidden=true;
    journalCover.inert=startButton.inert=false;
    startButton.disabled=false;startButton.querySelector('span').textContent='Start';
    clearTimeout(alertTimer);$('toast').hidden=true;
    startButton.focus({preventScroll:true});
  }
  startButton.onclick=async()=>{
    if(active||startButton.disabled)return;
    clearTimeout(releaseTimer);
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
      const [road]=await Promise.all([loaded,ignition,loadSeat()]);
      if(ticket!==attempt)return;
      scene=road;
      speed=0;meter.start();
      if(cluster)cluster.rpm=810;
      const restingY=dash.getBoundingClientRect().top;
      startButton.inert=true;
      $('road').hidden=$('driveTools').hidden=false;
      body.classList.add('driving');active=true;
      camera(0);
      // Lift the driver's gaze from the key towards the road. The dashboard
      // keeps its own suspension transform underneath this one-off movement.
      if(!reduceMotion.matches){
        const dy=restingY-dash.getBoundingClientRect().top;
        lookUp=full?cabin.animate([{scale:'1.055',translate:'0 -2.1vh'},{scale:'1',translate:'0 0'}],
          {duration:600,easing:'cubic-bezier(.21,.66,.23,1)'}):cabin.animate([{translate:'0 '+dy+'px'},{translate:'0 0'}],
          {duration:1020,easing:'cubic-bezier(.34,.08,.2,1)'});
        swing=-5;rate=20;
      }
      observer.observe(canvas);
      running=true;lastTime=null;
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
    if(full&&!reduceMotion.matches&&!e.repeat&&$('alphaPanel').hidden){
      const code=e.key.toLowerCase();
      if(code==='g'){gaze.toggle.click();e.preventDefault();return}
      const glance={arrowleft:'left',arrowright:'mirror',d:'dials'}[code];
      if(glance&&running){gaze.glance(glance);e.preventDefault();return}
    }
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

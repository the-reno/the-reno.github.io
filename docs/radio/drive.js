'use strict';
(() => {
  const body=document.body, startButton=$('driveStart'), pauseButton=$('drivePause');
  const views=['driver','chase','road'], names=['Driver','Chase','Road'];
  const options=[30,50,70,90,110], canvas=$('routeCanvas');
  let scene, sound, running=false, active=false, view=0, speed=0, distance=0, lastTime=0, frameId;
  let desired=2, volume=limit(Number(read('ambience',50)),0,100), previous=volume||50;
  const level=$('ambience'), speedText=$('tripSpeed'), mileage=$('tripDistance');
  const player=$('roadPlayer'), station=$('rideStation'), cam=$('cameraView');
  const speedDial=$('speedDial'), interior=document.querySelector('.interior');
  // Angles at each 20 km/h mark on the photographed instrument.
  const needleDegrees=[139,162,188,214,241,267,295];
  function speedAngle(kmh){
    const tick=limit(kmh/20,0,needleDegrees.length-1);
    const left=Math.min(needleDegrees.length-2,Math.floor(tick));
    return needleDegrees[left]+(tick-left)*(needleDegrees[left+1]-needleDegrees[left]);
  }
  let loaded,attempt=0;
  // The receiver and its Web Audio output stay mounted throughout the drive.
  function syncRadio(){
    if(!active||!view)return;
    const label=localLabel(rx,hz)||rx.city;
    station.firstElementChild.textContent=label;
    station.lastElementChild.textContent=format(hz).join(' ');
    station.title='Dashboard · '+$('state').textContent;
    const button=$('ridePower');
    button.setAttribute('aria-pressed',String(!!client));
    button.setAttribute('aria-label',$('power').getAttribute('aria-label'));
    button.title=$('state').textContent+' · '+button.getAttribute('aria-label');
  }
  const changes=new MutationObserver(syncRadio);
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
  $('ridePrev').onclick=()=>$('prev').click();
  $('rideNext').onclick=()=>$('next').click();
  $('ridePower').onclick=()=>$('power').click();
  station.onclick=()=>{camera(0);cam.focus({preventScroll:true})};
  function draw(){
    scene.draw(distance,views[view],speed);
    const n=String(Math.round(speed)), trip=(distance/1000).toFixed(1)+' km';
    if(speedText.textContent!==n)speedText.textContent=n;
    if(mileage.textContent!==trip)mileage.textContent=trip;
    if(!view){
      speedDial.style.setProperty('--pointer',speedAngle(speed)+'deg');
      interior.style.setProperty('--shade',String(scene.shade*.24));
    }
    sound?.update(speed,views[view],live&&vol>0);
  }
  function resize(){
    if(!active)return;
    scene.resize(canvas.clientWidth,canvas.clientHeight);draw();
  }
  const observer=new ResizeObserver(resize);
  function camera(i){
    view=i;
    body.dataset.camera=views[view]; player.hidden=!view;
    cam.querySelector('span').textContent=names[view];
    cam.setAttribute('aria-label',names[view]+' view. Switch to '+names[(view+1)%views.length]+' camera');
    cam.title='Switch to '+names[(view+1)%views.length]+' view (C)';
    syncRadio();resize();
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
    draw();
    frameId=requestAnimationFrame(step);
  }
  function run(on){
    running=on;
    body.classList.toggle('parked',!running);
    const text=on?'Pause drive':'Resume drive';
    pauseButton.title=text+' (Space)';pauseButton.setAttribute('aria-label',text);
    lastTime=0;
    cancelAnimationFrame(frameId);
    if(on){
      sound?.start().then(ok=>{if(!ok&&running&&active&&volume)notify('Road audio unavailable in this browser.')});
      frameId=requestAnimationFrame(step);
    }else sound?.pause();
  }
  pauseButton.onclick=()=>run(!running);
  function exit(){
    attempt++;active=running=false; cancelAnimationFrame(frameId);
    observer.disconnect();changes.disconnect();sound?.destroy();sound=null;
    body.classList.remove('driving','parked');delete body.dataset.camera;
    $('road').hidden=$('driveTools').hidden=true;
    startButton.disabled=false;startButton.querySelector('span').textContent='Start drive';
    clearTimeout(alertTimer);$('toast').hidden=true;
    startButton.focus({preventScroll:true});
  }
  startButton.onclick=async()=>{
    if(active||startButton.disabled)return;
    window.scrollTo(0,0);
    startButton.disabled=true;
    startButton.querySelector('span').textContent='Starting…';
    const ticket=++attempt;
    try{
      if(window.DriveSound){
        sound=new DriveSound();
        sound.setVolume(volume/100);
        // Unlock on the original tap, including iOS, before waiting for textures.
        sound.start().then(ok=>{if(!ok&&ticket===attempt&&volume)notify('Road audio unavailable in this browser.')});
      }
      loaded??=MountainRoad.create(canvas);
      scene=await loaded;
      if(ticket!==attempt)return;
      distance=0;speed=0;
      $('road').hidden=$('driveTools').hidden=false;
      body.classList.add('driving');active=true;
      camera(0);
      observer.observe(canvas);
      for(const el of [$('power'),$('number'),$('city'),$('state')])changes.observe(el,{childList:true});
      running=true;lastTime=0;
      pauseButton.title='Pause drive (Space)';pauseButton.setAttribute('aria-label','Pause drive');
      frameId=requestAnimationFrame(step);
      pauseButton.focus({preventScroll:true});
      if(document.hidden)run(false);
    }catch(error){
      loaded=null;exit();notify('The road could not load. Try starting again.');
      console.warn(error);
    }
  };
  $('driveExit').onclick=exit;
  let officialUntil=0,returnToDrive=false;
  $('officialAlpha').addEventListener('click',()=>{
    if(active&&running)officialUntil=Date.now()+4000
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&running){
      returnToDrive=Date.now()<officialUntil;officialUntil=0;
      run(false)
    }else if(!document.hidden&&returnToDrive){
      returnToDrive=false;if(active&&!running)run(true)
    }
  });
  addEventListener('pagehide',()=>{if(active||startButton.disabled)exit()});
  for(const id of ['pin','home']){
    $(id).addEventListener('click',()=>{if(active)exit()},true);
  }
  document.addEventListener('keydown',e=>{
    if(!active||form.open||e.altKey||e.metaKey||e.ctrlKey)return;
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

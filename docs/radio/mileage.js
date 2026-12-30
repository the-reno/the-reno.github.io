'use strict';
// Store metres, including partial turns of the last drum. Keep the current
// drive separate so changing camera or radio state never resets the trip.
window.MaverickMeter=class MaverickMeter {
  constructor(){
    this.key='ronu.sdr.odometer-m';
    this.saved=this.pending=this.trip=this.seconds=this.unsavedTime=0;
    this.sync();
    this.origin=this.saved;
    this.mode=0;
    this.labels=['ODO','TRIP','TIME'];
    this.next=['Show trip distance','Show driving time','Show total distance'];
    this.values=[$('odoTotal'),$('tripDistance'),$('tripTime')];
    $('meter').onclick=()=>{
      this.mode=(this.mode+1)%3;
      this.values.forEach((el,i)=>el.hidden=i!==this.mode);
      $('meterLabel').textContent=this.labels[this.mode];
      $('meter').title=this.next[this.mode];
    };
    addEventListener('storage',e=>{
      if(e.key===this.key||e.key===null){
        this.sync();
        this.show();
      }
    });
    this.show();
  }
  sync(write=false){
    try{
      // Only merge this tab's uncommitted metres. Ignore stale storage events.
      const n=Number(localStorage.getItem(this.key));
      if(Number.isFinite(n)&&n>this.saved&&n<1e12)this.saved=n;
      if(write&&this.pending){
        localStorage.setItem(this.key,String(this.total));
        this.saved=this.total;
        this.pending=0;
      }
    }catch{
      if(write&&!this.warned){
        notify('Storage unavailable. Mileage will stay in this tab.');
        this.warned=true;
      }
    }
  }
  get total(){return this.saved+this.pending}
  get route(){return this.origin+this.trip}
  start(){
    this.sync();
    this.origin=this.total;
    this.trip=this.seconds=0;
    this.show();
  }
  drive(dt,speed,target){
    if(!Number.isFinite(dt)||dt<=0||!Number.isFinite(speed)||speed<0||
       !Number.isFinite(target)||target<0)return speed;
    // Integrate speed in km/h over elapsed seconds, then convert to metres.
    // Split at cruise speed so a long frame travels the same distance as
    // multiple short ones, even when accelerating or braking.
    let t=0,area=0;
    if(speed<target){
      // dv/dt = 11 − 0.049 v. Integrate the exponential response exactly.
      const k=.049,a=11-k*speed;
      const reach=target<11/k?-Math.log1p(-k*(target-speed)/a)/k:Infinity;
      t=Math.min(dt,reach);
      const ramp=-Math.expm1(-k*t)/k;
      area=speed*t+a*(t-ramp)/k;
      speed=t===reach?target:speed+a*ramp;
    }else if(speed>target){
      const reach=(speed-target)/13;
      t=Math.min(dt,reach);
      const next=t===reach?target:speed-13*t;
      area=t*(speed+next)/2;
      speed=next;
    }
    const metres=(area+(dt-t)*speed)/3.6;
    this.trip+=metres;
    this.pending+=metres;
    this.seconds+=speed===0?t:dt;
    this.unsavedTime+=dt;
    if(this.unsavedTime>=2||this.odoTicks!==this.tenths)this.flush();
    this.show();
    return speed;
  }
  flush(){
    this.unsavedTime=0;
    if(this.pending)this.sync(true);
  }
  // Ignore sub-micrometre / sub-microsecond drift at exact display boundaries.
  get odoTicks(){return Math.floor((this.total+1e-6)/100)}
  show(){
    const h=this.odoTicks,trip=Math.floor((this.trip+1e-6)/10),seconds=Math.floor(this.seconds+1e-6);
    if(h!==this.tenths){
      this.tenths=h;
      const km=String(Math.floor(h/10)).padStart(5,'0');
      this.values[0].textContent=km+'.'+h%10+' km';
      const park=$('parkMeter');
      if(park){
        $('parkMileage').textContent=km.slice(-5);
        $('tenths').textContent=h%10;
        park.title='Odometer · '+this.values[0].textContent;
        park.setAttribute('aria-label','Odometer '+this.values[0].textContent);
      }
    }
    if(trip!==this.hundredths){
      this.hundredths=trip;
      this.values[1].textContent=(trip/100).toFixed(2)+' km';
    }
    if(seconds!==this.clock){
      this.clock=seconds;
      const pad=n=>String(n).padStart(2,'0');
      this.values[2].textContent=(seconds>=3600?pad(Math.floor(seconds/3600))+':':'')+
        pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60);
    }
  }
};

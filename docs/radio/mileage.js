'use strict';
// Store metres, including partial turns of the last drum. Keep the current
// drive separate so changing camera or radio state never resets the trip.
window.MaverickMeter=class MaverickMeter {
  constructor(){
    this.key='ronu.sdr.odometer-m';
    this.saved=this.read();
    this.pending=this.trip=this.seconds=this.unsavedTime=0;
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
        this.saved=this.read();
        this.show();
      }
    });
    this.show();
  }
  read(){
    try{
      const n=Number(localStorage.getItem(this.key));
      return Number.isFinite(n)&&n>=0&&n<1e12?n:0;
    }catch{return this.saved||0}
  }
  get total(){return this.saved+this.pending}
  get route(){return this.origin+this.trip}
  start(){
    this.saved=this.read();
    this.origin=this.total;
    this.trip=this.seconds=0;
    this.show();
  }
  advance(metres,dt){
    this.trip+=metres;
    this.pending+=metres;
    this.seconds+=dt;
    this.unsavedTime+=dt;
    if(this.unsavedTime>=2||Math.floor(this.total/100)!==this.tenths)this.flush();
    this.show();
  }
  flush(){
    this.unsavedTime=0;
    if(!this.pending)return;
    try{
      // Merge just the distance driven here with the last value from other tabs.
      const sum=Math.max(this.saved,this.read())+this.pending;
      localStorage.setItem(this.key,String(sum));
      this.saved=sum;
      this.pending=0;
    }catch{
      if(!this.warned)notify('Storage unavailable. Mileage will stay in this tab.');
      this.warned=true;
    }
  }
  show(){
    const h=Math.floor(this.total/100),trip=Math.floor(this.trip/10),seconds=Math.floor(this.seconds);
    if(h!==this.tenths){
      this.tenths=h;
      const km=String(Math.floor(h/10)).padStart(5,'0');
      this.values[0].textContent=km+'.'+h%10+' km';
      $('parkMileage').textContent=km.slice(-5);
      $('tenths').textContent=h%10;
      $('parkMeter').title='Odometer · '+this.values[0].textContent;
      $('parkMeter').setAttribute('aria-label','Odometer '+this.values[0].textContent);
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

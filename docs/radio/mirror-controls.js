'use strict';
// Offsets are physical glass angles in degrees. Store each mirror independently of the trip.
window.MirrorControls=class MirrorControls{
  constructor(onChange,hand){
    this.hand=hand;
    this.onChange=onChange;
    this.panel=$('mirrorPanel');
    this.select=$('mirrorSelect');
    this.button=$('mirrorAdjust');
    this.inputs={horizontal:$('mirrorHorizontal'),vertical:$('mirrorVertical')};
    this.angles={};
    const saved=read('mirrors.v1',{});
    for(const key of ['rear','wing']){
      this.angles[key]={};
      for(const [axis,input] of Object.entries(this.inputs)){
        const val=saved?.[key]?.[axis];
        this.angles[key][axis]=Number.isFinite(val)?limit(val,+input.min,+input.max):0;
      }
    }
    this.available=false;
    this.active='rear';
    this.button.onclick=()=>this.isOpen?this.close(true):this.open(this.active,this.button);
    $('mirrorClose').onclick=()=>this.close(true);
    this.select.onchange=()=>{this.active=this.select.value;this.update()};
    for(const [axis,input] of Object.entries(this.inputs)){
      input.oninput=()=>{
        this.angles[this.active][axis]=input.valueAsNumber;
        this.update();
      };
      input.onchange=()=>save('mirrors.v1',this.angles);
    }
    for(const [look,key] of [['mirror','rear'],['left','wing']]){
      const glass=document.querySelector('[data-look='+look+']');
      let drag=null;
      glass.onpointerdown=event=>{
        if(!this.available||!event.isPrimary||event.button!==0)return;
        this.open(key,glass);
        drag={id:event.pointerId,x:event.clientX,y:event.clientY,...this.angles[key]};
        glass.setPointerCapture(event.pointerId);
        hand.hold(true);
      };
      glass.onpointermove=event=>{
        if(!drag||drag.id!==event.pointerId||!this.isOpen||key!==this.active)return;
        const box=glass.getBoundingClientRect();
        this.setOffset('horizontal',drag.horizontal+14*(event.clientX-drag.x)/box.width);
        this.setOffset('vertical',drag.vertical-8*(event.clientY-drag.y)/box.height);
        this.update();
      };
      glass.onlostpointercapture=()=>{
        if(!drag)return;
        drag=null;
        save('mirrors.v1',this.angles);
        hand.hold(false);
      };
    }
    for(const input of Object.values(this.inputs)){
      input.addEventListener('pointerdown',()=>{this.update();hand.hold(true)});
    }
    for(const event of ['pointerup','pointercancel'])window.addEventListener(event,()=>hand.hold(false));
    $('mirrorReset').onclick=()=>{
      this.angles[this.active]={horizontal:0,vertical:0};
      this.update();save('mirrors.v1',this.angles);
    };
    document.addEventListener('keydown',event=>{
      if(this.isOpen&&event.key==='Escape'){
        event.preventDefault();this.close(true);
      }
    });
    document.addEventListener('pointerdown',event=>{
      if(this.isOpen&&!event.target.closest('#mirrorPanel,#mirrorTools,[data-look]'))this.close(false);
    });
    const screen=$('screenToggle');
    screen.hidden=!document.fullscreenEnabled;
    const syncScreen=()=>{
      const on=!!document.fullscreenElement;
      screen.title=on?'Exit full screen':'Full screen';
      screen.setAttribute('aria-label',screen.title);
      screen.setAttribute('aria-pressed',String(on));
    };
    screen.onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      }catch{notify('Full screen is unavailable in this window.')}
    };
    document.addEventListener('fullscreenchange',syncScreen);
    syncScreen();
  }
  setOffset(axis,value){
    const input=this.inputs[axis],step=Number(input.step);
    this.angles[this.active][axis]=limit(Math.round(value/step)*step,+input.min,+input.max);
  }
  update(){
    this.showValues();
    this.onChange(this.active);
    this.hand.move(this.active,this.angles[this.active]);
  }
  get isOpen(){return !this.panel.hidden}
  setAvailable(value){
    this.available=value;
    this.button.hidden=!value;
    if(!value)this.close(false);
  }
  open(key,trigger){
    if(!this.available)return;
    this.active=key;
    this.returnFocus=trigger;
    this.panel.hidden=false;
    this.button.setAttribute('aria-expanded','true');
    this.update();
    this.select.focus({preventScroll:true});
  }
  close(returnFocus){
    if(!this.isOpen)return;
    this.panel.hidden=true;
    this.hand.release();
    document.body.removeAttribute('data-adjust-mirror');
    this.button.setAttribute('aria-expanded','false');
    if(returnFocus)(this.returnFocus||this.button).focus({preventScroll:true});
  }
  showValues(){
    this.select.value=this.active;
    if(this.isOpen)document.body.dataset.adjustMirror=this.active;
    for(const [axis,input] of Object.entries(this.inputs)){
      const value=this.angles[this.active][axis];
      input.value=value;
      $(axis+'Value').value=(value>0?'+':'')+value+'°';
    }
  }
};

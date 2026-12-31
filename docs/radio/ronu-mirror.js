'use strict';
// Blender pose sheet of Ronu at 23. Rows turn his neck and head. Columns
// move his gaze or lower his lids independently, using the V5 eye material.
window.RonuMirror=class RonuMirror{
  constructor(onReady){
    this.onReady=onReady;
    this.pose=document.createElement('canvas');
    this.pose.width=240;this.pose.height=322;
    this.g=this.pose.getContext('2d');
  }
  load(){
    if(this.image)return;
    const image=this.image=new Image();
    image.onload=()=>{this.ready=true;this.onReady()};
    image.src='v113-glance.webp';
  }
  sample(gaze,shade){
    const quantize=x=>Math.round(Math.max(0,Math.min(1,x))*64)/64;
    const head=quantize(gaze.mirrorHead)*7,eyes=quantize(gaze.mirrorEyes),blink=quantize(gaze.lids);
    const shadow=Math.round(Math.max(0,Math.min(1,shade))*8)/8;
    const key=[head,eyes,blink,shadow].join('/');
    if(key===this.last)return;
    this.last=key;
    const g=this.g,w=this.pose.width,h=this.pose.height;
    g.clearRect(0,0,w,h);
    // Add weighted premultiplied samples so a moving hairline retains its opacity.
    g.globalCompositeOperation='lighter';
    const h0=Math.floor(head),e0=Math.floor(eyes*4);
    const stamp=(row,column,weight)=>{
      if(weight<=0)return;
      g.globalAlpha=weight;
      g.drawImage(this.image,column*w,row*h,w,h,0,0,w,h);
    };
    for(let i=0;i<2;i++){
      const row=Math.min(7,h0+i),weight=i?head-h0:1-(head-h0);
      const fraction=eyes*4-e0;
      stamp(row,e0,weight*(1-blink)*(1-fraction));
      stamp(row,Math.min(4,e0+1),weight*(1-blink)*fraction);
      stamp(row,5,weight*blink*(1-eyes));
      stamp(row,6,weight*blink*eyes);
    }
    g.globalCompositeOperation='source-atop';
    g.globalAlpha=.09+shadow*.24;
    g.fillStyle='#352d29';g.fillRect(0,0,w,h);
    g.globalAlpha=1;
    g.globalCompositeOperation='source-over';
  }
  draw(canvas,optics,focal,gaze,shade){
    const w=canvas.width,h=canvas.height,f=w*focal;
    const [ox,oy,oz]=optics.origin;
    // Project the seated subject from the same virtual eye as the reflected road.
    // Position the facial midline left of the POV camera in the V5 framing.
    const depth=oy+.018;
    const x=w*.5+f*((-.074-ox)/depth-optics.x);
    const y=h*.5-f*((1.34-oz)/depth-optics.z);
    const unit=f*.335/(440*depth);
    const left=x+(42-223)*unit,top=y+(8-196)*unit;
    const width=300*unit,height=402*unit;
    // Above the collar, the sheet has clear padding beyond the temple.
    // Leave the portrait unloaded while the neutral mirror sees only the road.
    const upperFaceOnly=y+(310-196)*unit>=h;
    const rightEdge=upperFaceOnly?x+(318-223)*unit:left+width;
    if(rightEdge<=0||left>=w||top+height<=0||top>=h)return;
    if(!this.ready){this.load();return}
    this.sample(gaze,shade);
    canvas.getContext('2d').drawImage(this.pose,left,top,width,height);
  }
};

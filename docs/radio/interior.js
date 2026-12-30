'use strict';
// The watch in the V5 portrait is already tilted towards the steering wheel.
// Paint in its local plane and project back into the same 76 × 64 crop.
window.RonuWatch=class RonuWatch {
  constructor(wheel){
    const face=this.canvas=document.createElement('canvas');
    face.width=304;face.height=256;
    face.className='watch-face';
    this.revision=0;
    this.g=face.getContext('2d');
    if(!this.g)return;
    this.dial=new Image();
    this.dial.onload=()=>{
      this.ready=true;
      wheel.append(face);
      this.update(...(this.pending||[0,0,0,.5,true]));
    };
    this.dial.src='v6-dial.webp';
  }
  update(seconds,steer,shade,sun,still){
    if(!this.ready){
      if(this.g)this.pending=[seconds,steer,shade,sun,still];
      return;
    }
    // The automatic movement advances in fifths of a second from the pose
    // in the portrait. Pause and page visibility share the trip clock.
    const beat=still?0:Math.floor(seconds*5);
    const shift=still?0:Math.round(steer*1.2+(sun-.5)*32);
    const light=still?6:Math.round(10-8*shade);
    if(beat===this.beat&&shift===this.shift&&light===this.light)return;
    this.beat=beat;this.shift=shift;this.light=light;
    const t=16*3600+49*60+8+beat/5;
    const g=this.g;
    const face=()=>{
      g.setTransform(4,0,0,4,152,125);
      g.transform(1,.10,.20,.804,0,0);
    };
    g.save();
    g.clearRect(0,0,304,256);
    face();
    g.beginPath();g.arc(0,0,30.2,0,Math.PI*2);g.clip();
    g.setTransform(1,0,0,1,0,0);
    g.drawImage(this.dial,0,0,304,256);
    face();
    function hand(period,length,width){
      g.save();
      g.rotate((t%period)*2*Math.PI/period);
      g.beginPath();
      g.moveTo(0,-length);
      g.lineTo(width,-length+3);g.lineTo(width*.71,3.9);
      g.lineTo(-width*.71,3.9);g.lineTo(-width,-length+3);g.closePath();
      g.shadowColor='#38261bad';g.shadowOffsetY=3;g.shadowBlur=3;
      g.fillStyle='#181d24';g.fill();g.shadowColor='transparent';
      g.fillStyle='#f1dcb9';g.fillRect(-width*.46,-length+3,width*.92,length-7);
      g.restore();
    }
    hand(43200,18.7,1.48);
    hand(3600,25.4,1.08);
    g.rotate((t%60)*Math.PI/30);
    g.fillStyle='#8d2818';g.fillRect(-.28,-26.8,.56,34);
    g.fillRect(-.57,4,1.14,3);
    g.beginPath();g.arc(0,0,1.79,0,2*Math.PI);
    g.fillStyle='#322019';g.fill();
    g.beginPath();g.arc(0,0,1.08,0,2*Math.PI);
    g.fillStyle='#c8a271';g.fill();
    face();
    const glint=g.createLinearGradient(shift-21,-12,shift+21,12);
    glint.addColorStop(0,'#fff2c900');glint.addColorStop(.45,'#fff2c91c');
    glint.addColorStop(.51,'#fffbea39');glint.addColorStop(.58,'#fff2c91c');
    glint.addColorStop(1,'#fff2c900');
    g.globalAlpha=light*.075;g.fillStyle=glint;g.fillRect(-32,-32,64,64);
    g.restore();
    this.revision++;
  }
};

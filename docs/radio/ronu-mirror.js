'use strict';
// The V5 reflection is a fixed projection onto the glass. The occluding
// lids and the irises have their own motion, independent of the bezel.
window.RonuMirror=(()=>{
  const limit=(n,min,max)=>Math.min(max,Math.max(min,n));
  function stops(a,list){
    for(const [at,color] of list)a.addColorStop(at,color);
    return a;
  }
  function eye(g,far,dx,dy,closed,light){
    // Work in the supersampled camera coordinates. The reflected left
    // eye is foreshortened where the face turns away from the glass.
    g.save();
    g.translate(far?603:345,far?285:269);
    if(far){g.rotate(.05);g.scale(.81,.93)}
    const cx=dx*(far ? .90 : 1),cy=dy;

    function edge(t){
      g.moveTo(-58,7);
      g.bezierCurveTo(-22,-11+41*t,15,-32+63*t,38,-5+24*t);
      g.quadraticCurveTo(44,4+9*t,53,16);
    }
    const lid=limit(closed+(far ? .035 : 0)*Math.sin(Math.PI*closed),0,1);
    const low=far ? .65 : 1;
    const turn=Math.min(1,Math.hypot(cx,cy)/8);
    g.globalAlpha=low*turn*.66;
    g.save();
    g.beginPath();edge(0);
    g.bezierCurveTo(28,22,-19,33,-58,7);g.closePath();g.clip();
    // Warm reflected sky on the sclera. The outer corners stay dark.
    g.fillStyle=stops(g.createRadialGradient(-5,14,5,-3,16,63),[
      [0,'#bf9375'],[.50,'#8f634b'],[.86,'#54301b'],[1,'#250b05']]);
    g.fillRect(-70,-26,140,56);
    g.globalAlpha=turn*.88;
    const iris=stops(g.createRadialGradient(cx,cy+9,5,cx,cy,30),[
      [0,'#241208'],[.44,'#401c09'],[.83,'#1c0904'],[1,'#130905']]);
    g.fillStyle=iris;
    g.beginPath();g.ellipse(cx,cy,29.5,30,0,0,Math.PI*2);g.fill();
    g.fillStyle='#090604';
    g.beginPath();g.arc(cx,cy,14.5,0,Math.PI*2);g.fill();
    g.globalAlpha=turn*.82;
    g.fillStyle=stops(g.createLinearGradient(0,-10,0,15),[
      [0,'#0d0502ef'],[.5,'#190a05a1'],[1,'#14070300']]);
    g.fillRect(-66,-23,130,50);
    // Small corneal highlights, brightest on the side facing the window.
    g.globalAlpha=low*light*.8;
    const gx=cx*.65-9,gy=cy*.72-4;
    g.fillStyle=stops(g.createRadialGradient(gx,gy,0,gx,gy,6),[
      [0,'#fff3dbe6'],[.38,'#f8e8be94'],[1,'#dbeaff00']]);
    g.fillRect(gx-6,gy-6,12,12);
    g.restore();
    g.globalAlpha=1;
    if(lid>.015){
      // One curved sweep from the upper fold to the lower waterline.
      // Feather the lower waterline where the two lids meet.
      g.beginPath();
      g.moveTo(-58,7);g.bezierCurveTo(-23,31-lid*6,25,30-lid*6,53,16);
      g.lineWidth=9;g.strokeStyle=far?'#401908':'#7b3f1b';
      g.globalAlpha=lid*.72;g.stroke();
      g.beginPath();edge(lid);
      g.bezierCurveTo(46,-44,-22,-35,-58,7);g.closePath();
      g.fillStyle=stops(g.createRadialGradient(-9,13,0,-6,14,69),far?[
        [0,'#713819'],[.48,'#4f220d'],[.82,'#2d0e04'],[1,'#270f0500']]:[
        [0,'#91522b'],[.48,'#693112'],[.82,'#401703'],[1,'#310e0300']]);
      g.globalAlpha=Math.min(1,lid*5);g.fill();
      g.beginPath();edge(lid);
      g.lineWidth=5.6;g.lineCap='round';g.strokeStyle='#2b0d0799';g.stroke();
      g.strokeStyle='#170603bf';g.lineWidth=2.4;g.stroke();
    }
    g.restore();
  }

  return class RonuMirror{
    constructor(element){
      const canvas=document.createElement('canvas');
      canvas.width=448;canvas.height=96;
      this.g=canvas.getContext('2d');
      if(!this.g)return;
      this.g.translate(-240,-224);
      element.append(canvas);
      element.classList.add('optics');
      this.element=element;
      this.reset();
    }
    reset(){
      this.x=this.y=this.dim=0;
      this.last='';
      this.update({dt:0});
    }
    update({dt=0,look=0,x=0,y=0,lids=0,heave=0,shade=0,sun=.5}){
      if(!this.g)return;
      // Lead the head near the start of a glance. In the mirror the
      // horizontal direction reverses. Keep the irises inside the eye.
      const follow=-Math.expm1(-Math.min(dt,.2)*30);
      this.x+=(limit(-7.5*Math.tanh(2.7*x)-2.7*look,-8,8)-this.x)*follow;
      this.y+=(limit(6*Math.tanh(2.5*y)+heave*.35,-5,6)-this.y)*follow;
      this.dim+=(shade-this.dim)*(-Math.expm1(-dt*9));
      const dx=Math.round(this.x*4)/4,dy=Math.round(this.y*4)/4;
      const blink=Math.round(limit(lids,0,1)*32)/32;
      const dark=Math.round(this.dim*24)/24;
      const light=Math.round(16*limit(.82-.52*dark-.5*Math.abs(sun-.5),.2,.85))/16;
      const key=[dx,dy,blink,light,dark].join('/');
      if(this.last===key)return;
      this.last=key;
      this.element.style.filter=dark?'brightness('+(1-.18*dark).toFixed(3)+')':'none';
      this.g.clearRect(240,224,448,96);
      for(const far of [false,true])eye(this.g,far,dx,dy,blink,light);
    }
  };
})();

'use strict';
// The V5 bezel, markings and metal hubs are rendered in Blender. This
// transparent 550 × 190 inset uses the same 1920 × 1080 camera coordinates.
window.MaverickGauges=class MaverickGauges {
  constructor(canvas){
    canvas.width=1100;
    canvas.height=380;
    this.ctx=canvas.getContext('2d');
    this.ctx.setTransform(2,0,0,2,-900,-1010);
    this.rpm=810;
  }

  // Angles are measured clockwise from the top of each dial. Foreshorten
  // the tips to follow the projected ellipses on the sloping gauge panel.
  needle(x,angle,reach){
    const g=this.ctx;
    const a=angle*Math.PI/180,up=Math.cos(a)*reach;
    const dx=Math.sin(a)*reach+(x-718)*.00018*up;
    const dy=-.963*up;
    const len=Math.hypot(dx,dy);
    g.save();
    g.translate(x,612);
    g.rotate(Math.atan2(dy,dx));
    // Leave the original central pin visible on top of the luminous pointer.
    g.beginPath();
    g.moveTo(6.5,0);g.lineTo(len,0);
    if(reach>40){g.moveTo(-7.5,0);g.lineTo(-9.5,0)}
    g.lineCap='round';
    g.shadowColor='#ff3c08';g.shadowBlur=7;
    g.strokeStyle='#ff4b24';g.lineWidth=2.9;g.stroke();
    g.shadowBlur=0;
    g.strokeStyle='#ffcf9e';g.lineWidth=1.4;g.stroke();
    g.restore();
  }

  // A full rotation of the units drum is one kilometre. Only the final
  // nine metres of each tenth pull the next digit into place.
  odometer(metres){
    const g=this.ctx;
    const turns=(metres+1e-6)/100,count=Math.floor(turns);
    const phase=Math.max(0,(turns-count-.91)/.09);
    let tick=phase*phase*(3-2*phase);
    g.save();
    g.beginPath();g.rect(781,635.5,44,11);g.clip();
    g.textAlign='center';g.textBaseline='middle';g.font='bold 9px monospace';
    g.fillStyle='#140c07';g.fillRect(781,635.5,44,11);
    for(let i=5,power=1;i>=0;i--,power*=10){
      const digit=Math.floor(count/power)%10,x=785.5+7*i;
      g.fillStyle=i===5?'#ffcc8e':'#ffe2b9';
      g.fillText(digit,x,641.5-11*tick);
      if(tick)g.fillText((digit+1)%10,x,652.5-11*tick);
      if(digit!==9)tick=0;
    }
    g.restore();
  }

  paint(kmh,metres,rpm,seconds,dt,lateral,trip){
    this.rpm+=((rpm||810)-this.rpm)*(-Math.expm1(-dt/.086));
    this.ctx.clearRect(450,505,550,190);
    this.odometer(metres);
    // The Blender faces span ±124° and ±65° respectively.
    this.needle(631.94,-124+248*Math.min(1,this.rpm/7000),61.5);
    this.needle(804.22,-124+248*Math.min(1,kmh/200),61.5);
    const fuel=Math.max(.06,.775-trip/490000);
    this.needle(513.5,-65+130*fuel+lateral*5,36);
    this.needle(922.66,-65+58*(1-Math.exp(-seconds/120)),36);
  }
};

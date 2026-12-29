'use strict';
// Coordinates follow the circular bezels on the 1672 × 941 dash plate.
// Paint the markings just once. Only the odometer, needles and lamps change.
window.MaverickGauges=class MaverickGauges {
  constructor(canvas){
    // Allocate the face only for the desktop driver's seat.
    canvas.width=1340;canvas.height=500;
    this.ctx=canvas.getContext('2d');
    this.faces=document.createElement('canvas');
    this.faces.width=canvas.width; this.faces.height=canvas.height;
    this.rpm=820;
    const g=this.faces.getContext('2d');
    g.scale(2,2); g.translate(-315,-565);
    const circle=(x,y,r,color)=>{
      g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=color;g.fill();
    };
    const label=(value,x,y,size,color='#f9d5a0',font='Arial')=>{
      g.fillStyle=color;g.font='600 '+size+'px '+font;
      g.textAlign='center';g.textBaseline='middle';
      g.save();g.translate(x,y);g.scale(.78,1);g.fillText(value,0,0);g.restore();
    };
    const dial=(x,y,r,max,step,tach)=>{
      const face=g.createRadialGradient(x+8,y+52,0,x,y,r);
      face.addColorStop(0,'#29221c');face.addColorStop(.75,'#181511');face.addColorStop(1,'#0b0908');
      circle(x,y,r,face);
      // Original metric instruments. Tick marks and needles use the same sweep.
      for(let k=0;k<=max;k+=step){
        const a=(140+260*k/max)*Math.PI/180, major=k%(step*5)===0;
        const c=Math.cos(a),s=Math.sin(a),len=major?11:5;
        const color=tach&&k>=54?'#ed512f':major?'#ffe4b2':'#c09d73';
        g.beginPath();g.moveTo(x+c*84,y+s*84);g.lineTo(x+c*(84-len),y+s*(84-len));
        g.lineWidth=major?2.1:1.25;g.strokeStyle=color;g.stroke();
        if(major)label(k,x+61*c,y+61*s,17,color);
      }
      label(tach?'rpm × 100':'km/h',x,y+29,tach?13:14);
      if(!tach){
        g.fillStyle='#66503c';g.fillRect(x-37,y+50,74,18);
        g.fillStyle='#080605';g.fillRect(x-36,y+51,72,16);
      }
    };
    dial(573,689,96.5,70,2,true);
    dial(789,689,96.5,200,4,false);
    // Preserve the embossed symbols and painted scales on the small dials.
    for(const [x,y,r] of [[401,710,36],[947,675,24],[947,765,24]]){
      g.save();g.translate(x,y);g.rotate(-2.39);
      g.fillStyle='#181410';g.fillRect(-4,-5,r+4,10);g.restore();
    }
  }
  paint(kmh,metres,rpm,seconds,dt,lateral,trip){
    const g=this.ctx;
    this.rpm+=((rpm||820)-this.rpm)*(-Math.expm1(-dt/.086));
    g.clearRect(0,0,this.faces.width,this.faces.height);
    g.drawImage(this.faces,0,0);
    g.save();g.scale(2,2);g.translate(-315,-565);
    const needle=(x,y,len,degrees,hub)=>{
      g.save();g.translate(x,y);g.rotate(degrees*Math.PI/180);
      g.shadowColor='#060300';g.shadowOffsetY=3;g.shadowBlur=5;
      g.fillStyle='#e14b26';g.beginPath();g.moveTo(0,-2.4);g.lineTo(len,-1.1);
      g.lineTo(len,1);g.lineTo(0,2.4);g.closePath();g.fill();
      g.shadowColor='transparent';g.strokeStyle='#ff9d5b';g.lineWidth=.65;g.stroke();
      const cap=g.createLinearGradient(-hub,-hub,hub,hub);
      cap.addColorStop(0,'#595046');cap.addColorStop(.54,'#282420');cap.addColorStop(1,'#0d0c0a');
      g.beginPath();g.arc(0,0,hub,0,Math.PI*2);g.fillStyle=cap;g.fill();
      g.lineWidth=hub>8?1.6:.9;g.strokeStyle=hub>8?'#c0a983':'#372e27';g.stroke();g.restore();
    };
    // Six mechanical rollers. The pale tenths drum pulls the next one
    // along only on rollover, over the last few metres of each tenth.
    const turns=metres/100,count=Math.floor(turns);
    const phase=Math.max(0,(turns-count-.91)/.09);
    let tick=phase*phase*(3-2*phase);
    g.textAlign='center';g.textBaseline='middle';g.font='bold 13px monospace';
    g.save();g.beginPath();g.rect(753,741,72,15);g.clip();
    for(let i=5,power=1;i>=0;i--,power*=10){
      const digit=Math.floor(count/power)%10,x=754+11.8*i;
      g.fillStyle=i===5?'#dfd1af':'#211d18';g.fillRect(x,741,10.8,15);
      g.fillStyle=i===5?'#271a11':'#f5e2c3';
      g.fillText(digit,x+5.5,749-15*tick);
      if(tick)g.fillText((digit+1)%10,x+5.5,764-15*tick);
      if(digit!==9)tick=0;
    }
    const lip=g.createLinearGradient(0,741,0,756);
    lip.addColorStop(0,'#0a0705bb');lip.addColorStop(.45,'#0a070500');lip.addColorStop(1,'#0a07057a');
    g.fillStyle=lip;g.fillRect(753,741,72,15);g.restore();
    needle(573,689,83,140+260*Math.min(1,this.rpm/7000),10);
    needle(789,689,83,140+260*kmh/200,10);
    const running=1-Math.exp(-seconds*3.1);
    const fuel=Math.max(.06,.74-trip/490000);
    needle(401,710,39,-137+running*(fuel*94+lateral*6),6);
    needle(947,675,29,-137+running*(12+33*(1-Math.exp(-seconds/120))),5);
    needle(947,765,29,-137+running*(25+Math.min(42,this.rpm*.014)),5);
    // Catch the sun in the gauge glass, without lighting up the whole face.
    for(const x of [573,789]){
      const light=g.createLinearGradient(x-52,594,x+25,764);
      light.addColorStop(0,'#fff2d116');light.addColorStop(.41,'#fff2d103');light.addColorStop(1,'#ee9b6309');
      g.fillStyle=light;g.beginPath();g.arc(x,689,96,0,Math.PI*2);g.fill();
    }
    if(seconds<1.15){
      for(const x of [472,889]){
        g.globalAlpha=Math.max(0,Math.min(1,((x===472?.85:1.15)-seconds)*4));
        const glow=g.createRadialGradient(x,601,0,x,601,30);
        glow.addColorStop(0,'#fffad1');glow.addColorStop(.25,'#ffc143ea');
        glow.addColorStop(.48,'#ff690c91');glow.addColorStop(1,'#ff550000');
        g.fillStyle=glow;g.fillRect(x-30,571,60,60);
      }
    }
    g.restore();
  }
};

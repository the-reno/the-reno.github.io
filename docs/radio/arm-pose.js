'use strict';
// Joint landmarks in the two original texture plates, ordered from the grip
// through the wrist and elbow to the end of the sleeve.
window.RonuArmPose=(()=>{
  const closed={
    rear:[[942,221],[1072,454],[1110,651],[1185,960]],
    wing:[[490,210],[383,402],[306,601],[158,960]]
  };
  const open={
    rear:[[982,226],[1157,484],[1203,767],[1289,1024]],
    wing:[[547,209],[398,429],[274,757],[163,1024]]
  };
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=x=>{const n=Math.max(0,Math.min(1,x));return n*n*(3-2*n)};
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const radians=n=>n*Math.PI/180;

  function reachPhase(key,progress){
    // TREEDEO.ST, Pexels 9474637: the wrist settles at the rim before the
    // pads finish closing. On release the fingers separate before the arm drops.
    const rear=key==='rear';
    const u=rear?Math.min(1,progress/.82):progress;
    const travel=u*u*u*(10+u*(-15+6*u));
    const pinch=rear?smooth((progress-.78)/.22):smooth((travel-.65)/.35);
    return {travel,pinch};
  }

  function joints(key,t,steer,contact,angles){
    const right=key==='rear',side=right?1:-1;
    const rest=closed[key].map(([x,y])=>[x,y+380]);
    const [grip,wrist,elbow,shoulder]=rest.map(([x,y],i)=>{
      const turn=radians(steer)*[1,1,.22,0][i],dx=x-718,dy=y-707;
      return [718+dx*Math.cos(turn)-dy*Math.sin(turn),707+dx*Math.sin(turn)+dy*Math.cos(turn)];
    });
    // Lift off the leather, travel in an arc, then seat the pads on the rim.
    const arc=Math.sin(Math.PI*t),wristTurn=smooth((t-.07)/.85);
    const p=[mix(grip[0],contact.x,t)+side*(right?46:24)*arc,
      mix(grip[1],contact.y,t)-(right?58:34)*arc];
    const start=Math.atan2(wrist[1]-grip[1],wrist[0]-grip[0]);
    const finish=radians((right?103:65)+angles.horizontal*.57+angles.vertical*.48);
    const turn=mix(start,finish,wristTurn),restSpan=dist(grip,wrist);
    const contactSpan=Math.max(restSpan*.64,Math.min(restSpan*.91,contact.width*(right?.52:.98)));
    const span=restSpan/(1+t*(restSpan/contactSpan-1));
    const w=[p[0]+span*Math.cos(turn),p[1]+span*Math.sin(turn)];
    const s=[mix(shoulder[0],right?1080:180,t),mix(shoulder[1],1240,t)];
    // Two-link elbow in the camera plane. The upper arm comes forward as
    // Ronu leans, while the projected wrist-to-elbow length stays bounded.
    const dx=s[0]-w[0],dy=s[1]-w[1],d=Math.max(1,Math.hypot(dx,dy));
    const fore=mix(dist(wrist,elbow),restSpan*(right?1.53:1.58),t);
    const upper=Math.min(d+fore-1,Math.max(d-fore+18*t, mix(dist(elbow,shoulder),restSpan*1.70,t)));
    const along=(d*d+fore*fore-upper*upper)/(2*d);
    const out=Math.sqrt(Math.max(0,fore*fore-along*along));
    const ex=w[0]+(along*dx+out*dy)/d,ey=w[1]+(along*dy-out*dx)/d;
    const e=[mix(elbow[0]+(w[0]-wrist[0])*.46,ex,t),mix(elbow[1]+(w[1]-wrist[1])*.46,ey,t)];
    // At an oblique window, let the elbow absorb the last few degrees of
    // the reach. Protect the wrist even in the tall, expanded windscreen.
    const flex=Math.atan2(e[1]-w[1],e[0]-w[0])-turn;
    const excess=Math.max(0,Math.abs(flex)-radians(17));
    if(excess){
      const relaxed=Math.sign(flex)*(radians(17)+radians(10)*(1-Math.exp(-excess/radians(10))));
      const heading=turn+mix(flex,relaxed,smooth(t/.09)),length=dist(w,e);
      e[0]=w[0]+length*Math.cos(heading);e[1]=w[1]+length*Math.sin(heading);
    }
    return [p,w,e,s];
  }

  function bone(a,b,p,q,width){
    const l=dist(a,b),d=dist(p,q);
    const u=(b[0]-a[0])/l,v=(b[1]-a[1])/l,ux=(q[0]-p[0])/d,uy=(q[1]-p[1])/d;
    const stretch=d/l;
    const xx=stretch*ux*u+width*uy*v,xy=stretch*ux*v-width*uy*u;
    const yx=stretch*uy*u-width*ux*v,yy=stretch*uy*v+width*ux*u;
    return [xx,yx,xy,yy,p[0]-xx*a[0]-xy*a[1],p[1]-yx*a[0]-yy*a[1]];
  }

  // Both triangles share the same destination corners. Only the short wrist
  // and elbow transition zones need tessellation; the hand stays one image.
  function jointBand(g,img,density,x0,x1,y0,y1,top,bottom){
    const h=y1-y0,b=1.4;
    for(let x=x0;x<x1;x+=88){
      const end=Math.min(x1,x+88),w=end-x;
      for(const lower of [false,true]){
        const edge=lower?bottom:top,ref=lower?end:x;
        const vx=((bottom[0]-top[0])*ref+bottom[2]*y1-top[2]*y0+bottom[4]-top[4])/h;
        const vy=((bottom[1]-top[1])*ref+bottom[3]*y1-top[3]*y0+bottom[5]-top[5])/h;
        const y=lower?y1:y0;
        g.save();g.transform(edge[0],edge[1],vx,vy,edge[4]+(edge[2]-vx)*y,edge[5]+(edge[3]-vy)*y);
        g.beginPath();
        if(lower){
          g.moveTo(end+b,y1+b);g.lineTo(x-b-b*w/h,y1+b);g.lineTo(end+b,y0-b-b*h/w);
        }else{
          g.moveTo(x-b,y0-b);g.lineTo(end+b+b*w/h,y0-b);g.lineTo(x-b,y1+b+b*h/w);
        }
        g.closePath();g.clip();
        g.drawImage(img,(x-b)*density,(y0-b)*density,(w+2*b)*density,(h+2*b)*density,
          x-b,y0-b,w+2*b,h+2*b);
        g.restore();
      }
    }
  }

  function draw(g,img,key,mode,pose,t,watch,pinch){
    const isOpen=mode==='open',ref=(isOpen?open:closed)[key],right=key==='rear';
    const width=isOpen?1536:1440,height=isOpen?1024:960,density=img.width/width;
    const x0=right?width/2:0,x1=x0+width/2;
    const scale=dist(pose[0],pose[1])/dist(ref[0],ref[1]);
    const bones=ref.slice(0,3).map((p,i)=>bone(p,ref[i+1],pose[i],pose[i+1],scale*(1+[0,.10,.24][i]*t)));
    const strip=(start,end,matrix)=>{
      g.save();g.transform(...matrix);
      g.drawImage(img,x0*density,start*density,(x1-x0)*density,(end-start)*density,x0,start,x1-x0,end-start);
      g.restore();
    };
    const hand=(end,matrix)=>{
      if(!isOpen){strip(0,end,matrix);return}
      const gripY=ref[0][1];
      const flex=y=>{
        const d=y-gripY;
        return y-.42*pinch*d*Math.exp(-((d/58)**2));
      };
      // Close the pads only after the wrist has arrived at the bezel.
      const top=gripY-117,bottom=gripY+117;
      strip(0,top+.8,matrix);
      g.save();g.transform(...matrix);
      for(let y=top;y<bottom;y+=9){
        const next=Math.min(bottom,y+9),a=flex(y),b=flex(next);
        g.drawImage(img,x0*density,y*density,(x1-x0)*density,(next-y+.7)*density,x0,a,x1-x0,b-a+.7);
      }
      g.restore();strip(bottom-.6,end,matrix);
    };
    let from=0;
    for(let i=0;i<2;i++){
      const joint=ref[i+1],radius=i?78:39;
      const start=joint[1]+(i?-radius:24),end=start+2*radius;
      if(i===0)hand(start+.7,bones[i]);
      else strip(from,start+.7,bones[i]);
      let top=bones[i];
      const left=Math.max(x0,joint[0]-236),rightEdge=Math.min(x1,joint[0]+236);
      for(let y=start;y<end;y+=16){
        const next=Math.min(y+16,end),s=smooth((next-start)/(end-start));
        const bottom=bones[i].map((n,k)=>mix(n,bones[i+1][k],s));
        jointBand(g,img,density,left,rightEdge,y,next,top,bottom);top=bottom;
      }
      from=end-.7;
    }
    strip(from,height,bones[2]);
    if(right&&watch?.ready){
      g.save();g.transform(...bones[0]);
      if(isOpen){
        g.translate(1157,484);g.rotate(.34);g.drawImage(watch.canvas,-44,-37,88,74);
      }else g.drawImage(watch.canvas,1034,422,76,64);
      g.restore();
    }
  }
  return {joints,draw,smooth,reachPhase};
})();

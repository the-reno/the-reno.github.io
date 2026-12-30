'use strict';
// Coordinates are in metres, with the camera, steering pivot and steering axis
// exported from the same Blender scene as the two Cycles texture passes.
window.VenceDriver=class VenceDriver {
  constructor(canvas){
    this.canvas=canvas;
    this.angle=0;
    this.ready=false;
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();
      this.ready=false;
      canvas.parentNode.classList.remove('mesh-ready');
    });
    canvas.addEventListener('webglcontextrestored',()=>this.mount());
  }

  // Reuse the indexed triangles, accumulating area-weighted surface normals
  // only at mount. No second copy of the driver mesh on the network.
  static normals(p,triangles){
    const n=new Float32Array(p.length);
    for(let i=0;i<triangles.length;i+=3){
      const a=3*triangles[i],b=3*triangles[i+1],c=3*triangles[i+2];
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
      for(let j=i;j<i+3;j++){
        const k=3*triangles[j];
        n[k]+=nx;n[k+1]+=ny;n[k+2]+=nz;
      }
    }
    for(let i=0;i<n.length;i+=3){
      const length=Math.hypot(n[i],n[i+1],n[i+2])||1;
      n[i]/=length;n[i+1]/=length;n[i+2]/=length;
    }
    return n;
  }

  async mount(){
    const c=this.canvas;
    try{
      const gl=c.getContext('webgl',{alpha:true,antialias:true,depth:true,failIfMajorPerformanceCaveat:true});
      if(!gl)return;
      this.gl=gl;
      const [model,...textures]=await Promise.all([
        fetch('v5-driver.bin').then(response=>{
          if(!response.ok)throw Error('Driver model unavailable');
          return response.arrayBuffer();
        }),
        ...['wheel','arms'].map(async part=>{
          const im=new Image();
          im.src='v6-'+part+'.webp';
          await im.decode();
          return im;
        })
      ]);
      if(gl.isContextLost())return;
      const prog=gl.createProgram();
      function attach(type,source){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(prog,shader);
        gl.deleteShader(shader);
      }
      attach(gl.VERTEX_SHADER,`
        attribute vec3 position, normal;
        uniform vec2 daylight;
        varying vec3 tint;
        uniform mat4 projection;
        uniform vec3 pivot, axis;
        uniform float angle, arms, liftedHand;
        uniform vec4 crop;
        varying vec3 uv;
        vec3 rotateAxis(vec3 v){
          float co=cos(angle);
          return v*co+cross(axis,v)*sin(angle)+axis*dot(axis,v)*(1.-co);
        }
        vec3 turn(vec3 p){return pivot+rotateAxis(p-pivot);}
        vec2 pixels(vec4 p){
          return vec2(960.,540.)+vec2(960.,-540.)*p.xy/p.w;
        }
        void main(){
          vec3 p=position/25000.;
          vec4 rest=projection*vec4(p,1.);
          // Project from the original camera, even as the geometry moves.
          uv=vec3((pixels(rest)-crop.xy)/crop.zw,1.)*rest.w;
          vec3 moved=turn(p);
          if(arms>.5){
            // Fingers and watch stay rigid at the rim. Transfer the wrist's
            // displacement towards each elbow, keeping both sleeves anchored.
            vec3 wrist=vec3(sign(p.x)*.1806,.5086,.9316);
            vec3 follow=p+(turn(wrist)-wrist)*smoothstep(.185,.49,p.y);
            moved=mix(follow,moved,smoothstep(.32,.48,p.y));
          }
          // Raking light from the windscreen rolls over the knuckles.
          // At the elbows the dashboard cuts off the low direct sun.
          vec3 n=mix(normal,rotateAxis(normal),mix(1.,smoothstep(.32,.48,p.y),arms));
          vec3 light=normalize(vec3(.34+daylight.x,.38,.81));
          float lit=smoothstep(-.22,.91,dot(n,light));
          float window=smoothstep(.83,1.015,moved.z-.08*moved.x);
          float glow=daylight.y*lit*window;
          tint=vec3(.855,.845,.85)+vec3(.237,.213,.17)*glow+vec3(.048,.055,.071)*lit;
          vec4 clip=projection*vec4(moved,1.);
          vec2 xy=(pixels(clip)-vec2(0.,345.))/vec2(1440.,735.);
          gl_Position=vec4((xy*vec2(2.,-2.)+vec2(-1.,1.))*clip.w,clip.zw);
          if(arms>.5 && liftedHand*p.x>0.)gl_Position=vec4(2.,2.,2.,1.);
        }`);
      attach(gl.FRAGMENT_SHADER,`
        precision highp float;
        uniform sampler2D image, dial;
        uniform vec4 crop;
        uniform float arms;
        varying vec3 tint;
        varying vec3 uv;
        void main(){
          vec2 st=uv.xy/uv.z;
          vec4 texel=texture2D(image,st);
          if(texel.a<.28)discard;
          // Follow the actual wrist even when the steering axis tilts.
          vec2 w=(st*crop.zw+crop.xy-vec2(1034.,802.))/vec2(76.,64.);
          if(arms>.5 && w.x>=0. && w.x<=1. && w.y>=0. && w.y<=1.){
            vec4 face=texture2D(dial,w);
            texel.rgb=mix(texel.rgb,face.rgb,face.a);
          }
          gl_FragColor=vec4(texel.rgb*tint,1.);
        }`);
      gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const loc=name=>gl.getUniformLocation(prog,name);
      gl.uniformMatrix4fv(loc('projection'),false,new Float32Array(model,0,16));
      gl.uniform3fv(loc('pivot'),new Float32Array(model,64,3));
      gl.uniform3fv(loc('axis'),new Float32Array(model,76,3));
      this.handLoc=loc('liftedHand');
      this.angleLoc=loc('angle');this.arms=loc('arms');this.crop=loc('crop');
      this.position=gl.getAttribLocation(prog,'position');
      this.normal=gl.getAttribLocation(prog,'normal');
      this.daylight=loc('daylight');
      gl.enableVertexAttribArray(this.normal);
      gl.enableVertexAttribArray(this.position);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(loc('dial'),1);
      gl.activeTexture(gl.TEXTURE1);
      this.dial=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,this.dial);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.activeTexture(gl.TEXTURE0);
      this.watchVersion=0;
      const buffer=(target,data)=>{
        const out=gl.createBuffer();gl.bindBuffer(target,out);
        gl.bufferData(target,data,gl.STATIC_DRAW);
        return out;
      };
      let offset=88;
      this.parts=textures.map((im,i)=>{
        const [vertices,count]=new Uint32Array(model,offset,2);
        offset+=8;
        const points=new Int16Array(model,offset,vertices*3);
        const vertex=buffer(gl.ARRAY_BUFFER,points);
        offset+=vertices*6;
        const triangles=new Uint16Array(model,offset,count);
        const index=buffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
        const normal=buffer(gl.ARRAY_BUFFER,VenceDriver.normals(points,triangles));
        offset=(offset+count*2+3)&~3;
        const tex=gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
        // Lens coordinates stay at V5 scale even for supersampled passes.
        return {vertex,normal,index,tex,count,crop:[i?0:378,380,i?1440:680,i?960:660]};
      });
      this.ready=true;
      this.last=null;
      this.draw(this.angle);
      if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error('WebGL initialization failed');
      c.parentNode.classList.add('mesh-ready');
    }catch(e){
      this.ready=false;
      c.parentNode.classList.remove('mesh-ready');
      console.warn('Using the rendered V5 steering layer.',e);
    }
  }

  liftHand(side){
    if(this.liftedHand===side)return;
    this.liftedHand=side;
    this.last=null;
    this.draw(this.angle);
  }

  draw(degrees,watch=this.watch,sun=this.sun??.5,shade=this.shade??0){
    this.angle=degrees;
    this.watch=watch;
    const relight=sun!==this.sun||shade!==this.shade;
    this.sun=sun;this.shade=shade;
    if(!this.ready)return;
    const changed=watch&&this.watchVersion!==watch.revision;
    if(!relight&&!changed&&this.last!==null&&Math.abs(this.last-degrees)<.025)return;
    this.last=degrees;
    const gl=this.gl;
    if(changed){
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,this.dial);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,watch.canvas);
      gl.activeTexture(gl.TEXTURE0);
      this.watchVersion=watch.revision;
    }
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(this.angleLoc,degrees*Math.PI/180);
    gl.uniform1f(this.handLoc,this.liftedHand||0);
    gl.uniform2f(this.daylight,(sun-.5)*2.4,1-.78*shade);
    this.parts.forEach(({vertex,normal,index,tex,count,crop},i)=>{
      gl.uniform1f(this.arms,i);
      gl.uniform4fv(this.crop,crop);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
      gl.vertexAttribPointer(this.position,3,gl.SHORT,false,0,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,normal);
      gl.vertexAttribPointer(this.normal,3,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
    });
  }
};

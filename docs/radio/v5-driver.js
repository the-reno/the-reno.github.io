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
          im.src='v5-'+part+'.webp';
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
        attribute vec3 position;
        uniform mat4 projection;
        uniform vec3 pivot, axis;
        uniform float angle, arms;
        uniform vec4 crop;
        varying vec3 uv;
        vec3 turn(vec3 p){
          vec3 v=p-pivot;
          float co=cos(angle);
          return pivot+v*co+cross(axis,v)*sin(angle)+axis*dot(axis,v)*(1.-co);
        }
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
          vec4 clip=projection*vec4(moved,1.);
          vec2 xy=(pixels(clip)-vec2(0.,345.))/vec2(1440.,735.);
          gl_Position=vec4((xy*vec2(2.,-2.)+vec2(-1.,1.))*clip.w,clip.zw);
        }`);
      attach(gl.FRAGMENT_SHADER,`
        precision highp float;
        uniform sampler2D image;
        varying vec3 uv;
        void main(){
          vec4 texel=texture2D(image,uv.xy/uv.z);
          if(texel.a<.28)discard;
          gl_FragColor=vec4(texel.rgb,1.);
        }`);
      gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const loc=name=>gl.getUniformLocation(prog,name);
      gl.uniformMatrix4fv(loc('projection'),false,new Float32Array(model,0,16));
      gl.uniform3fv(loc('pivot'),new Float32Array(model,64,3));
      gl.uniform3fv(loc('axis'),new Float32Array(model,76,3));
      this.angleLoc=loc('angle');this.arms=loc('arms');this.crop=loc('crop');
      this.position=gl.getAttribLocation(prog,'position');
      gl.enableVertexAttribArray(this.position);
      gl.enable(gl.DEPTH_TEST);
      const buffer=(target,data)=>{
        const out=gl.createBuffer();gl.bindBuffer(target,out);
        gl.bufferData(target,data,gl.STATIC_DRAW);
        return out;
      };
      let offset=88;
      this.parts=textures.map((im,i)=>{
        const [vertices,count]=new Uint32Array(model,offset,2);
        offset+=8;
        const vertex=buffer(gl.ARRAY_BUFFER,new Int16Array(model,offset,vertices*3));
        offset+=vertices*6;
        const index=buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(model,offset,count));
        offset=(offset+count*2+3)&~3;
        const tex=gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
        return {vertex,index,tex,count,crop:[i?0:378,380,im.width,im.height]};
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

  draw(degrees){
    this.angle=degrees;
    if(!this.ready||(this.last!==null&&Math.abs(this.last-degrees)<.025))return;
    this.last=degrees;
    const gl=this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(this.angleLoc,degrees*Math.PI/180);
    this.parts.forEach(({vertex,index,tex,count,crop},i)=>{
      gl.uniform1f(this.arms,i);
      gl.uniform4fv(this.crop,crop);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
      gl.vertexAttribPointer(this.position,3,gl.SHORT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
    });
  }
};

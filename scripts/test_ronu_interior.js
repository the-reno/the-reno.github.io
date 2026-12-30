'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

// The Blender export stores a column-major projection, pivot, axis and
// two indexed meshes. Each position component is in units of 1/25000 m.
const data=fs.readFileSync(path.join(__dirname,'../docs/radio/v5-driver.bin'));
const header=Array.from({length:22},(_,i)=>data.readFloatLE(i*4));
const projection=header.slice(0,16),pivot=header.slice(16,19),axis=header.slice(19);
let offset=88;
function mesh(){
  const vertices=data.readUInt32LE(offset),count=data.readUInt32LE(offset+4);
  offset+=8;
  const xyz=Array.from({length:vertices},(_,i)=>
    [0,2,4].map(c=>data.readInt16LE(offset+i*6+c)/25000));
  offset+=vertices*6;
  const indices=Array.from({length:count},(_,i)=>data.readUInt16LE(offset+i*2));
  offset=(offset+count*2+3)&~3;
  assert.equal(indices.length%3,0);
  for(const i of indices)assert.ok(i<vertices,'Invalid triangle index');
  const pixels=xyz.map(p=>project(projection,p));
  return {xyz,pixels,indices};
}
const wheel=mesh(),arms=mesh();

function project(m,[x,y,z]){
  const at=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12];
  return [960*(1+at(0)/at(3)),540*(1-at(1)/at(3))];
}

function near(actual,expected,tolerance=2){
  assert.equal(actual.length,expected.length);
  expected.forEach((v,i)=>assert.ok(Math.abs(actual[i]-v)<=tolerance,
    'Expected ['+expected+'] within '+tolerance+', got ['+actual+']'));
}

function extent(points){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [x,y] of points){
    left=Math.min(left,x);top=Math.min(top,y);
    right=Math.max(right,x);bottom=Math.max(bottom,y);
  }
  return [left,top,right,bottom];
}

// Identify the strap and case by connected triangles.
// A new mesh export can change ordering and decimation.
function components({xyz,pixels,indices}){
  const parent=xyz.map((_,i)=>i),groups=new Map();
  function root(i){
    while(i!==parent[i])i=parent[i]=parent[parent[i]];
    return i;
  }
  for(let i=0;i<indices.length;i+=3){
    const a=root(indices[i]);
    parent[root(indices[i+1])]=a;
    parent[root(indices[i+2])]=a;
  }
  for(const i of new Set(indices)){
    const j=root(i);
    if(!groups.has(j))groups.set(j,[]);
    groups.get(j).push(pixels[i]);
  }
  return Array.from(groups.values(),extent);
}

test('V5 lens, steering axis and projected wheel silhouette',()=>{
  assert.equal(offset,data.length);
  near(pivot,[0,.639,.972],.0001);
  near(axis,[0,.96457,-.26384],.0001);
  near(project(projection,pivot),[718,707],1);
  near(extent(Array.from(new Set(wheel.indices),i=>wheel.pixels[i])),[427,420,1009,1011]);
});

test('Ronu grips the rim in the approved positions and wears the watch on his right',()=>{
  const {xyz,pixels}=arms,bounds=components(arms);
  const vertices=Array.from(new Set(arms.indices));
  for(const side of [-1,1]){
    // A plane at 58 cm isolates the fingers and palms from sleeves and wrists.
    const grip=vertices.filter(i=>xyz[i][0]*side>0&&xyz[i][1]>.58);
    near(extent(grip.map(i=>pixels[i])),side<0?[340,578,512,774]:[924,594,1094,790],4);
    // A projected overlap could conceal a hand floating off the rim.
    const rim=wheel.xyz.filter(p=>p[0]*side>.12);
    const touches=grip.some(i=>{
      const [x,y,z]=xyz[i];
      return rim.some(p=>(p[0]-x)**2+(p[1]-y)**2+(p[2]-z)**2 < .003**2);
    });
    assert.ok(touches,'No grip vertex within 3 mm of rim on side '+side);
  }
  for(const box of [[1033,806,1109,871],[990,827,1135,923]]){
    assert.ok(bounds.some(b=>b.every((v,i)=>Math.abs(v-box[i])<3)),'Missing right wrist component '+box);
  }
});

test('The two passes and their fallback share the same camera scale',()=>{
  // Read WebP pixel dimensions without a graphics library.
  function image(name){
    const p=fs.readFileSync(path.join(__dirname,'../docs/radio/v6-'+name+'.webp'));
    assert.equal(p.toString('ascii',8,12),'WEBP');
    if(p.toString('ascii',12,16)==='VP8X')
      return [p.readUIntLE(24,3)+1,p.readUIntLE(27,3)+1];
    assert.equal(p.toString('ascii',12,16),'VP8 ');
    return [p.readUInt16LE(26)&16383,p.readUInt16LE(28)&16383];
  }
  assert.deepEqual(image('wheel'),[680*1.5,660*1.5]);
  assert.deepEqual(image('arms'),[1440*1.5,960*1.5]);
  assert.deepEqual(image('driver'),image('arms'));
  assert.deepEqual(image('dial'),[76*4,64*4]);
  assert.deepEqual(image('eyes'),[576,255]);
});

test('Lighting has finite, normalized surface normals without moving vertices',()=>{
  const window={};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../docs/radio/v5-driver.js'),'utf8'),{window});
  for(const {xyz,indices} of [wheel,arms]){
    const points=Int16Array.from(xyz.flat(),n=>Math.round(n*25000));
    const before=points.slice();
    const normals=window.VenceDriver.normals(points,indices);
    assert.deepEqual(points,before);
    let valid=0;
    for(let i=0;i<normals.length;i+=3){
      const m=Math.hypot(normals[i],normals[i+1],normals[i+2]);
      assert.ok(m===0||Math.abs(m-1)<1e-5);
      if(m)valid++;
    }
    assert.ok(valid>xyz.length*.9);
  }
});

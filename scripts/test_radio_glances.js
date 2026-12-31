'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const scope={window:{},document:{body:{dataset:{}}},read:()=>false,$:()=>({setAttribute(){}})};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../docs/radio/glances.js'),'utf8'),scope);
function sample(hz,stopAt=Infinity){
  const gaze=new scope.window.DriverGlances();
  gaze.glance('mirror');
  const frames=[];
  for(let i=1;i<=Math.ceil(3.2*hz);i++){
    if(i===Math.round(stopAt*hz))gaze.release();
    gaze.step(1/hz,{steer:0,lateralG:0},false,true);
    frames.push([gaze.mirrorHead,gaze.mirrorEyes,gaze.x]);
  }
  return frames;
}
test('mirror checks have an independent fixation and settle at road pose at every refresh rate',()=>{
  for(const hz of [25,60,120]){
    const frames=sample(hz),at=t=>frames[Math.round(t*hz)-1];
    assert.ok(at(.40)[0]>.15 && at(.40)[1]===0);
    assert.ok(at(1.22)[1]>.99 && at(1.22)[0]>.99);
    assert.ok(at(2.16)[1]===0 && at(2.16)[0]>.45);
    assert.deepEqual(at(3),[0,0,0]);
  }
});
test('interrupting a mirror glance returns continuously from the current pose',()=>{
  for(const t of [.3,.8,1.4,2.2]){
    const frames=sample(60,t),i=Math.round(t*60)-1;
    for(let k=i;k<frames.length;k++)for(let axis=0;axis<2;axis++){
      assert.ok(frames[k][axis]<=frames[k-1][axis]+1e-10);
      assert.ok(frames[k-1][axis]-frames[k][axis]<.16);
    }
    assert.deepEqual(frames.at(-1),[0,0,0]);
  }
});

test('the road-facing mirror skips the portrait download until angled inward',()=>{
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../docs/radio/ronu-mirror.js'),'utf8'),scope);
  const mirror=Object.create(scope.window.RonuMirror.prototype);
  let requests=0;mirror.load=()=>requests++;
  const glass={width:480,height:96};
  mirror.draw(glass,{origin:[.34,1.65,1.49],x:-.015,z:-.026},2.7,{},0);
  assert.equal(requests,0);
  mirror.draw(glass,{origin:[.54,1.61,1.61],x:-.27,z:-.17},2.7,{},0);
  assert.equal(requests,1);
});

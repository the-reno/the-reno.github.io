'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const scope={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../docs/radio/arm-pose.js'),'utf8'),scope);
const {joints,reachPhase}=scope.window.RonuArmPose;

for(const [mirror,x,y,width] of [['rear',1346,158,371],['wing',208,530,166]]){
  test(mirror+' reaches the bezel from the turning wheel without a folding wrist',()=>{
    for(const extra of [0,130,390]){
      const target={x,y:y-(mirror==='rear'?extra:0),width};
      for(const steering of [-16,0,16])for(const horizontal of [-7,7])for(const vertical of [-4,4]){
        for(let frame=0;frame<=80;frame++){
          const progress=frame/80;
          const [grip,wrist,elbow,shoulder]=joints(mirror,progress,steering,target,{horizontal,vertical});
          assert.ok([...grip,...wrist,...elbow,...shoulder].every(Number.isFinite));
          const angle=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
          if(progress>=.09)assert.ok(Math.abs(angle(wrist,elbow)-angle(grip,wrist))<=27*Math.PI/180+1e-8);
          if(frame===80)assert.ok(Math.hypot(grip[0]-target.x,grip[1]-target.y)<1e-7);
          assert.ok(shoulder[1]>1080);
        }
        // Changing the saved mirror angle cannot move the hand resting on the rim.
        const home=joints(mirror,0,steering,target,{horizontal,vertical});
        assert.deepEqual(home,joints(mirror,0,steering,target,{horizontal:0,vertical:0}));
      }
    }
  });
}

test('center fingertips release before the wrist leaves the frame',()=>{
  const samples=Array.from({length:101},(_,i)=>reachPhase('rear',i/100));
  assert.equal(samples[0].travel,0);
  assert.equal(samples[0].pinch,0);
  assert.equal(samples[100].pinch,1);
  for(let i=1;i<samples.length;i++){
    assert.ok(samples[i].travel>=samples[i-1].travel-1e-12);
    assert.ok(samples[i].pinch>=samples[i-1].pinch);
  }
  assert.equal(samples[78].pinch,0);
  assert.equal(samples[82].travel,1);
  assert.ok(samples[82].pinch<.1);
  assert.equal(samples[92].travel,1);
  assert.ok(samples[92].pinch>samples[82].pinch);
});

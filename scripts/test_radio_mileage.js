'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'docs/radio/mileage.js'),'utf8');
const key='ronu.sdr.odometer-m';

function setup(store=new Map(),parked=false){
  const ids=['meter','meterLabel','odoTotal','tripDistance','tripTime'];
  if(parked)ids.push('parkMeter','parkMileage','tenths');
  const elements=Object.fromEntries(ids.map(id=>[id,{setAttribute(k,v){this[k]=v}}]));
  const events={},alerts=[],window={};
  const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  vm.runInNewContext(source,{window,localStorage,$:id=>elements[id],
    addEventListener:(name,fn)=>events[name]=fn,notify:m=>alerts.push(m)});
  const meter=new window.MaverickMeter();
  meter.start();
  return {meter,store,elements,localStorage,alerts,events};
}
function near(actual,expected){
  assert.ok(Math.abs(actual-expected)<1e-7,actual+' differs from '+expected);
}

test('distance is speed times actual driving time across all cruise speeds',()=>{
  const {meter,elements}=setup();
  for(const speed of [30,50,70,90,110]){
    meter.start();
    assert.equal(meter.drive(3600,speed,speed),speed);
    near(meter.trip,speed*1000);
    assert.equal(elements.tripTime.textContent,'01:00:00');
  }
  near(meter.total,350000);
  assert.equal(elements.odoTotal.textContent,'00350.0 km');
  elements.meter.onclick();
  assert.equal(elements.meterLabel.textContent,'TRIP');
  assert.equal(elements.tripDistance.textContent,'110.00 km');
  elements.meter.onclick();
  assert.equal(elements.meterLabel.textContent,'TIME');
  elements.meter.onclick();
  assert.equal(elements.meterLabel.textContent,'ODO');
});

test('acceleration, braking and cruise are independent of rendering frame rate',()=>{
  function simulate(fps){
    const {meter}=setup();
    let v=0;
    for(const [duration,target] of [[20,70],[2,110],[8,30],[9,90],[10,0]]){
      const steps=fps?duration*fps:1;
      for(let i=0;i<steps;i++)v=meter.drive(duration/steps,v,target);
    }
    assert.equal(v,0);
    near(meter.seconds,39+90/13); // Driving ends when braking reaches zero.
    return meter.total;
  }
  const reference=simulate(0);
  near(simulate(10),reference);
  near(simulate(60),reference);
  near(simulate(144),reference);
  const {meter}=setup();
  assert.equal(meter.drive(5,90,64),64);
  near(meter.total,(2*77+3*64)/3.6);
  const v=meter.drive(2,0,70);
  near(v,11/.049*(1-Math.exp(-.049*2)));
  near(meter.trip,(2*77+3*64+(22-v)/.049)/3.6);
});

test('display rolls over on time across fractional frames',()=>{
  const {meter,elements}=setup();
  for(let i=0;i<36*60;i++)meter.drive(1/60,70,70);
  assert.equal(elements.odoTotal.textContent,'00000.7 km');
  assert.equal(elements.tripDistance.textContent,'0.70 km');
  assert.equal(elements.tripTime.textContent,'00:36');
});

test('paused and reloaded drives keep fractional metres and exclude time not driven',()=>{
  const store=new Map([[key,'99.25']]);
  const {meter,elements}=setup(store,true);
  meter.drive(.125,36,36);
  assert.equal(elements.odoTotal.textContent,'00000.1 km');
  assert.equal(elements.parkMeter['aria-label'],'Odometer 00000.1 km');
  meter.drive(.125,36,36);
  meter.flush();
  meter.flush();
  near(Number(store.get(key)),101.75);
  for(const dt of [0,-1,NaN,Infinity])meter.drive(dt,36,36);
  meter.drive(60,0,0);
  near(meter.total,101.75);
  near(meter.seconds,.25);
  const reloaded=setup(store).meter;
  near(reloaded.route,101.75);
  near(reloaded.trip,0);
  near(reloaded.seconds,0);
  reloaded.drive(.375,36,36);
  near(reloaded.total,105.5);
});

test('a temporary storage failure keeps pending distance until writes recover',()=>{
  const {meter,store,localStorage,alerts}=setup(new Map([[key,'101.75']]));
  const write=localStorage.setItem;
  localStorage.setItem=()=>{throw new Error('blocked')};
  meter.drive(4,36,36);
  meter.drive(4,36,36);
  assert.equal(alerts.length,1);
  near(meter.total,181.75);
  near(Number(store.get(key)),101.75);
  localStorage.setItem=write;
  meter.flush();
  near(Number(store.get(key)),181.75);
});

test('blocked reads never overwrite an unknown previous value',()=>{
  const {meter,store,localStorage}=setup(new Map([[key,'10']]));
  const read=localStorage.getItem;
  localStorage.getItem=()=>{throw new Error('blocked')};
  store.set(key,'400');
  meter.drive(2,36,36);
  near(Number(store.get(key)),400);
  localStorage.getItem=read;
  meter.flush();
  near(Number(store.get(key)),420);
});

test('other tabs can advance the reading without resetting a live trip',()=>{
  const {meter,store,events}=setup(new Map([[key,'320']]));
  meter.drive(.5,36,36);
  store.set(key,'333');
  events.storage({key});
  near(meter.total,338);
  near(meter.route,325);
  store.set(key,'300');
  events.storage({key});
  near(meter.total,338);
  meter.flush();
  near(Number(store.get(key)),338);
});

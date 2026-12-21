import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createWeatherFront}=require('../src/game/weather.js');

function forecast(seed,season,pace){
  const plan=createWeatherFront(seed);
  let name='clear';
  return Array.from({length:100},()=>{
    const step=plan(name,season,pace);
    assert.notEqual(step.next,name);
    assert.ok(step.stay>=25&&step.stay<=175&&step.duration>=30&&step.duration<=90);
    if(season==='winter')assert.ok(!['drizzle','rain','storm'].includes(step.next));
    else assert.ok(!['snow','blizzard'].includes(step.next));
    name=step.next;
    return step;
  });
}
const random=Math.random;
try{
  Math.random=()=>{throw new Error('Weather consumed simulation randomness');};
  const normal=forecast(42,'summer','normal');
  assert.deepEqual(normal,forecast(42,'summer','normal'));
  assert.notDeepEqual(normal,forecast(99,'summer','normal'));
  assert.ok(normal.some(e=>e.next==='storm'));
  const winter=forecast(42,'winter','normal');
  assert.ok(winter.some(e=>e.next==='blizzard'));
  const slow=forecast(42,'spring','slow'),fast=forecast(42,'autumn','fast');
  assert.ok(slow.every((v,i)=>v.stay>fast[i].stay&&v.duration>=fast[i].duration));
}finally{Math.random=random;}
console.log('Weather schedules passed: seasons, pace, seed isolation, transitions.');

import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const perf=require('../src/game/performance.js');
const {mouseLookDelta,createFrameDiagnostics,playerHorizontalBasis,ADAPTIVE_WINDOW_SECONDS,ADAPTIVE_RECOVERY_WINDOWS}=perf;
assert.equal(typeof mouseLookDelta,'function','mouse input guard missing');
assert.deepEqual(mouseLookDelta(10,-5,.002,5),{yaw:-.02,pitch:.01});
assert.deepEqual(mouseLookDelta(0,0,.002,0),{yaw:0,pitch:0});
for(const v of [NaN,Infinity,-Infinity])assert.equal(mouseLookDelta(v,0,.002,0),null);
assert.equal(mouseLookDelta(10,0,.002,200),null,'stale input must not turn player');
assert.equal(mouseLookDelta(10000,0,.002,0),null,'anomalous event must not turn player');
assert.equal(mouseLookDelta(0,10000,.002,0),null);
assert.equal(mouseLookDelta(1,1,NaN,0),null);
assert.ok(mouseLookDelta(120,-80,.002,10),'ordinary fast flick remains valid');
for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2,5]) {
 const b=playerHorizontalBasis(yaw);
 assert.ok(Math.abs(Math.hypot(b.x,b.z)-1)<1e-12);
 assert.ok(Math.abs(b.x+Math.sin(yaw))<1e-12);
 assert.ok(Math.abs(b.z+Math.cos(yaw))<1e-12);
}
assert.equal(ADAPTIVE_WINDOW_SECONDS,2);
assert.equal(ADAPTIVE_RECOVERY_WINDOWS,6);
for(const fps of [10,15,20,30,60]){
 const meter=perf.createFrameMeter(ADAPTIVE_WINDOW_SECONDS);
 let state={level:0,slow:0,fast:0},elapsed=0;
 while(elapsed<4-1e-8){
   elapsed+=1/fps;const sample=meter.observe(1/fps);
   if(sample)state=perf.stepAdaptiveWindow(state,sample.fps,ADAPTIVE_RECOVERY_WINDOWS);
 }
 assert.equal(state.level,fps<20?2:fps<34?1:0,'wrong adaptive state at '+fps);
}
let state={level:2,slow:0,fast:0};
for(let i=0;i<5;i++){state=perf.stepAdaptiveWindow(state,60,6);assert.equal(state.level,2);}
state=perf.stepAdaptiveWindow(state,60,6);assert.equal(state.level,1);
const diag=createFrameDiagnostics(2048);
for(let i=0;i<2000;i++)diag.record(i%100===0?100:10,2,3,4,5,6);
diag.rejectMouse();diag.rejectMouse();
const s=diag.snapshot();
assert.equal(s.frames,2000);assert.equal(s.p99Ms,10);assert.equal(s.maxMs,100);
assert.equal(s.slowFrames50ms,20);assert.equal(s.rejectedMouse,2);
assert.equal(s.cpu.boars.meanMs,4);assert.equal(s.cpu.render.meanMs,6);
assert.ok(s.onePercentLowFps>0&&s.pointOnePercentLowFps>0);
for(let i=0;i<2100;i++)diag.record(16,0,0,0,0,0);
assert.equal(diag.snapshot().frames,2048);assert.equal(diag.snapshot().maxMs,16);
diag.reset();assert.equal(diag.snapshot().frames,0);
const rt=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8');
assert.match(rt,/mouseLookDelta\(e\.movementX,e\.movementY/);
assert.match(rt,/playerHorizontalBasis\(playerObj\.rotation\.y/);
assert.match(rt,/createFrameMeter\(ADAPTIVE_WINDOW_SECONDS\)/);
assert.match(rt,/stepAdaptiveWindow\([^\n]+ADAPTIVE_RECOVERY_WINDOWS\)/);
console.log('Performance/input stability contracts PASS');

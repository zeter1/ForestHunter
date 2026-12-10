import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Pure gates; used by the independent hardware runner and offline negative tests.
const finite=(x,min=0,max=Infinity)=>Number.isFinite(x)&&x>=min&&x<=max;
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const numeric=s=>typeof s==='string'&&/^-?[0-9]+([.][0-9]+)?$/.test(s)?Number(s):NaN;

export function parseNvidiaRow(line){
  const c=line.split(',').map(x=>x.trim());
  if(c.length!==13)return null;
  const [index,temperature,graphicsMHz,memoryMHz,gpuUtil,memoryUtil,powerW,vramMiB]=[2,5,6,7,8,9,10,11].map(i=>numeric(c[i]));
  const at=Date.parse(c[0]);
  if(!Number.isFinite(at)||!Number.isFinite(Date.parse(c[1].replaceAll('/','-').replace(' ','T')))||
    !Number.isInteger(index)||index<0||!c[3]||!/^P[0-9]+$/.test(c[4])||
    !finite(temperature,0,150)||!finite(graphicsMHz)||!finite(memoryMHz)||
    !finite(gpuUtil,0,100)||!finite(memoryUtil,0,100)||!finite(powerW)||!finite(vramMiB)||
    !/^[0-9]+([.][0-9]+)+$/.test(c[12]))return null;
  return {at,index,gpuName:c[3],pstate:c[4],temperature,graphicsMHz,memoryMHz,gpuUtil,memoryUtil,powerW,vramMiB,driver:c[12]};
}
export function validHostRow(row,logicalCpus){
  return !!row&&finite(row.startedAt)&&finite(row.endedAt)&&row.endedAt>row.startedAt&&
    Array.isArray(row.perCore)&&row.perCore.length===logicalCpus&&row.perCore.every(x=>finite(x,0,100))&&
    finite(row.mean,0,100)&&Math.abs(row.mean-row.perCore.reduce((a,b)=>a+b,0)/logicalCpus)<1e-6&&
    finite(row.totalRamBytes,1)&&finite(row.freeRamBytes,0,row.totalRamBytes);
}
function checkStats(stats,raw,count,label,positive=false){
  assert.ok(Array.isArray(raw)&&raw.length===count&&count>0,label+' raw count');
  assert.ok(raw.every(x=>finite(x)&&(!positive||x>0)),label+' raw values');
  assert.equal(stats?.n,count,label+' stats count');
  for(const key of ['mean','p50','p90','p95','p99','max'])assert.ok(finite(stats[key])&&(!positive||stats[key]>0),label+' '+key);
  assert.ok(stats.p50<=stats.p90&&stats.p90<=stats.p95&&stats.p95<=stats.p99&&stats.p99<=stats.max,label+' percentile order');
}
export function validateIndependentReport(r,config,variant){
  assert.equal(r.schema,8);assert.equal(r.independent,variant);
  const scenarios=config.FOREST_GPU_SCENARIOS.split(','),qualities=config.FOREST_GPU_QUALITIES.split(',');
  assert.deepEqual(r.scenarios,scenarios);assert.deepEqual(r.qualities,qualities);
  assert.deepEqual(r.samples.map(s=>s.scenario+'/'+s.q).sort(),scenarios.flatMap(s=>qualities.map(q=>s+'/'+q)).sort(),'fixture set');
  for(const [key,envKey] of Object.entries({width:'WIDTH',height:'HEIGHT',dpr:'DPR',level:'LEVEL',seed:'SEED',stride:'QUERY_STRIDE',repeat:'REPEAT',fxFrames:'FX_FRAMES',fxWarmFrames:'FX_WARM_FRAMES'}))
    assert.equal(r[key],Number(config['FOREST_GPU_'+envKey]),key);
  assert.equal(r.hardware,true);assert.equal(r.uncapped,config.FOREST_GPU_UNCAPPED==='1');
  const args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer'];
  if(r.uncapped)args.push('--disable-frame-rate-limit','--disable-gpu-vsync');
  assert.deepEqual(r.args,args,'browser flags');
  assert.ok(typeof r.browserVersion==='string'&&r.browserVersion.length&&typeof r.browserExecutable==='string'&&r.browserExecutable.length);
  assert.ok(isHash(r.runtimeHashes?.source)&&isHash(r.runtimeHashes?.served),'runtime hashes');
  assert.equal(r.runtimeHashes.candidateCode,variant==='min-one-light');
  assert.equal(r.gpu?.timerQuery,true);assert.equal(r.gpu?.three,'128');assert.match(r.gpu.webgl,/WebGL 2/i);assert.match(r.gpu.renderer,/Direct3D11|D3D11/i);
  assert.ok(finite(r.gpu.firstHunt?.submitMs)&&finite(r.gpu.firstHunt?.updateMs),'first hunt');
  assert.deepEqual(r.initial?.reservedFlash,{visible:variant==='min-one-light',active:false,intensity:0});
  assert.equal(r.pausedRenders,0);
  const warmFingerprints={};
  for(const s of r.samples){
    const fixture=s.scenario+'/'+s.q;
    assert.equal(s.variant,variant);assert.ok(isHash(s.fingerprint));assert.ok(Array.isArray(s.drawEvidence)&&s.drawEvidence.length>0,fixture+' draw evidence');
    const required={cold:'whole',warm:'none',whole:'whole',cpu:'none',passes:'passes'};
    if(config.FOREST_GPU_SHADOW==='1'&&['high','ultra'].includes(s.q))required.shadow='shadow';
    for(const name of ['cold','warm','whole','cpu','passes','shadow'])assert.equal(Boolean(s[name]),Object.hasOwn(required,name),fixture+' '+name+' presence');
    for(const [name,mode] of Object.entries(required)){
      const w=s[name],label=fixture+' '+name,n=w.frames;
      assert.equal(w.mode,mode,label);assert.ok(Number.isInteger(n)&&n>1,label+' frames');
      assert.equal(w.quality,s.q);assert.equal(w.adaptive,r.level);
      assert.deepEqual(w.viewport,[r.width,r.height]);assert.ok(finite(w.ratio,0.01));
      assert.deepEqual(w.buffer,[Math.floor(r.width*w.ratio),Math.floor(r.height*w.ratio)],label+' buffer');
      assert.ok(Number.isInteger(w.programs)&&w.programs>0&&Number.isInteger(w.memory?.geometries)&&w.memory.geometries>=0&&Number.isInteger(w.memory?.textures)&&w.memory.textures>=0,label+' resources');
      assert.ok(finite(w.elapsed,0.001)&&finite(w.fps,0.001),label+' time');
      for(const key of ['intervals','submit','update','envUpdate']){
        const count=key==='intervals'?n-1:n;
        checkStats(w[key==='intervals'?'frame':key],w.raw?.[key],count,label+' '+key);
      }
      assert.ok(finite(w.frame.low1Fps,0.001)&&finite(w.frame.low01Fps,0.001),label+' lows');
      assert.deepEqual(w.frame.over?.map(x=>x.ms),[16.67,33.33,50]);assert.ok(w.frame.over.every(x=>Number.isInteger(x.count)&&x.count>=0&&x.count<n&&finite(x.ratio,0,1)));
      const q=w.query;
      for(const key of ['issued','valid','notScheduled','skipped','discarded','disjoint'])assert.ok(Number.isInteger(q?.[key])&&q[key]>=0,label+' query '+key);
      assert.equal(q.skipped+q.discarded+q.disjoint,0,label+' query failures');assert.equal(q.issued,q.valid,label+' valid queries');
      const labels=Object.keys(w.raw?.gpu||{});assert.deepEqual(Object.keys(w.gpu||{}).sort(),[...labels].sort());
      const scheduled=Math.ceil(n/r.stride);
      let expected=0;
      if(mode==='none'){assert.equal(labels.length,0);assert.equal(q.notScheduled,0);}
      else{
        const primary=mode==='whole'?'frame':mode==='passes'?'main':'shadow';
        assert.ok(labels.includes(primary),label+' missing '+primary);
        assert.ok(labels.every(x=>mode==='passes'?['main','scatter','composite'].includes(x):x===primary),label+' GPU labels');
        for(const pass of labels){
          const raw=w.raw.gpu[pass];assert.ok(raw.length<=scheduled,label+' unexpected samples');
          if(pass===primary||s.scenario==='forest-fx')assert.equal(raw.length,scheduled,label+' '+pass+' scheduled samples');
          checkStats(w.gpu[pass],raw,raw.length,label+' '+pass,true);expected+=raw.length;
        }
        if(mode==='passes'&&s.scenario==='forest-fx')assert.deepEqual([...labels].sort(),[...new Set(s.drawEvidence.map(x=>x.label))].sort(),label+' expected pass labels');
        if(mode!=='passes')assert.equal(q.notScheduled,n-scheduled,label+' not scheduled');
        else if(s.scenario==='forest-fx')assert.equal(q.notScheduled,labels.length*(n-scheduled),label+' not scheduled');
      }
      assert.equal(q.valid,expected,label+' GPU count');
      if(s.scenario==='forest-fx'){
        assert.equal(n,name==='cold'?60:name==='warm'?r.fxWarmFrames:r.fxFrames);
        assert.equal(w.fxViolations,0);assert.equal(w.fxStates?.length,n);
        assert.ok(w.fxStates.some(x=>x.f===4&&x.e===3)&&w.fxStates.some(x=>x.f===0&&x.e===0),label+' FX phase coverage');
        if(name==='warm')warmFingerprints[fixture]=createHash('sha256').update(JSON.stringify(w.fxStates)).digest('hex');
      }
    }
  }
  return warmFingerprints;
}
export function matchedEnvironment(runs){
  if(!runs.length||!runs.every(r=>isHash(r.runtimeHashes?.source)&&isHash(r.runtimeHashes?.served)))return false;
  const signature=r=>JSON.stringify([r.browserVersion,r.browserExecutable,r.browserArgs,r.runtimeHashes.source,r.backend?.renderer,r.backend?.webgl,r.backend?.three,r.backend?.timerQuery]);
  if(new Set(runs.map(signature)).size!==1)return false;
  const served={};
  for(const variant of ['baseline','min-one-light']){
    const subset=runs.filter(r=>r.variant===variant);
    if(!subset.length||!subset.every(r=>r.runtimeHashes.candidateCode===(variant==='min-one-light'))||new Set(subset.map(r=>r.runtimeHashes.served)).size!==1)return false;
    served[variant]=subset[0].runtimeHashes.served;
  }
  return served.baseline!==served['min-one-light']&&new Set(runs.map(r=>JSON.stringify(r.warmFingerprints))).size===1;
}

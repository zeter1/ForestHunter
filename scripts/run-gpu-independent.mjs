import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { cpus, freemem, totalmem, platform, release } from 'node:os';
import { mkdirSync, mkdtempSync, writeFileSync, appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseNvidiaRow, validHostRow, validateIndependentReport, matchedEnvironment } from './gpu-independent-gates.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const env=process.env;
const smoke=env.FOREST_GPU_INDEPENDENT_SMOKE==='1';
const blocks=(env.FOREST_GPU_INDEPENDENT_ORDER||(smoke?'AB':'ABBA,BAAB')).split(',');
assert.ok(blocks.length&&blocks.every(b=>smoke?b==='AB'||b==='BA':b==='ABBA'||b==='BAAB'));
const base=resolve(root,env.QA_OUTPUT||'qa-output/cycle-09-2m-independent-hardware');
mkdirSync(base,{recursive:true});
const out=mkdtempSync(join(base,'run-'));
const config={
  FOREST_GPU_HARDWARE:'1',FOREST_GPU_UNCAPPED:env.FOREST_GPU_UNCAPPED||'0',
  FOREST_GPU_WIDTH:env.FOREST_GPU_WIDTH||'1920',FOREST_GPU_HEIGHT:env.FOREST_GPU_HEIGHT||'1080',
  FOREST_GPU_DPR:'1',FOREST_GPU_LEVEL:'0',FOREST_GPU_SEED:'123456789',
  FOREST_GPU_QUALITIES:env.FOREST_GPU_QUALITIES||'ultra',
  FOREST_GPU_SCENARIOS:env.FOREST_GPU_SCENARIOS||'forest,forest-fx',
  FOREST_GPU_REPEAT:'1',FOREST_GPU_MS:env.FOREST_GPU_MS||'10000',
  FOREST_GPU_CPU_MS:env.FOREST_GPU_CPU_MS||'10000',FOREST_GPU_PASS_MS:env.FOREST_GPU_PASS_MS||'10000',
  FOREST_GPU_WARMUP_MS:env.FOREST_GPU_WARMUP_MS||'10000',
  FOREST_GPU_FX_FRAMES:env.FOREST_GPU_FX_FRAMES||'660',FOREST_GPU_FX_WARM_FRAMES:env.FOREST_GPU_FX_WARM_FRAMES||'660',
  FOREST_GPU_SHADOW:env.FOREST_GPU_SHADOW||'0',FOREST_GPU_QUERY_STRIDE:env.FOREST_GPU_QUERY_STRIDE||(env.FOREST_GPU_UNCAPPED==='1'?'7':'1'),
};
const thresholds={gpuRelativePercent:5,cpuSubmitRelativePercent:5,cpuSubmitAbsoluteMs:.3,softwareFpsRelativePercent:5};
const summary={schema:3,smoke,environment:{node:process.version,platform:platform(),release:release(),logicalCpus:cpus().length,totalRamBytes:totalmem(),driver:execFileSync('nvidia-smi',['--query-gpu=driver_version','--format=csv,noheader'],{encoding:'utf8'}).trim(),gitHead:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),codeHashes:Object.fromEntries(['scripts/run-gpu-independent.mjs','scripts/gpu-independent-gates.mjs','scripts/run-browser-qa.mjs','tests/gpu-performance-browser.mjs','src/game/runtime.js','src/game/environment.js','src/game/performance.js','src/game/weather.js','src/game/volumetric.js','src/game/post-processing.js'].map(p=>[p,createHash('sha256').update(readFileSync(join(root,p))).digest('hex')]))},startedAt:new Date().toISOString(),blocks,config,thresholds,
  method:'Each A/B launch uses a new Node suite and Chromium process; one fixed variant from FX init. Matched seed and scene/FX fingerprints. OS/driver caches untouched. Medians by independent launch and balanced block; no pooling frames across runs. CPU-only submit is primary CPU comparison. FX windows use equal full 60-frame cycles. RAF and uncapped must be reported separately. Telemetry uses local NVIDIA timestamp and host receipt ISO time; it is not per-frame clock proof.',runs:[],comparisons:[]};
const save=()=>writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2));
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const med=a=>{const s=[...a].sort((a,b)=>a-b),n=s.length;return n?(s[Math.floor((n-1)/2)]+s[Math.floor(n/2)])/2:null;};
const pct=(a,p)=>{const s=[...a].sort((a,b)=>a-b);return s.length?s[Math.ceil(p*s.length)-1]:null;};
const diff=(a,b)=>a===null||b===null||a===0?null:100*(b-a)/a;
const telemetryFields='timestamp,index,name,pstate,temperature.gpu,clocks.gr,clocks.mem,utilization.gpu,utilization.memory,power.draw,memory.used,driver_version';
// Process snapshots are outside timed windows; no WMI queries inside them.
function processSnapshot(){
  try{
    const rows=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','Get-Process | Select-Object Id,ProcessName,CPU,WorkingSet64 | ConvertTo-Json -Compress'],{encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:4*1024*1024}));
    return {at:new Date().toISOString(),rows:Array.isArray(rows)?rows:[rows]};
  }catch(e){return {at:new Date().toISOString(),error:String(e),rows:[]};}
}
function hostTelemetry(dir){
  const file=join(dir,'host-telemetry.jsonl');
  writeFileSync(file,'');
  let previous=cpus().map(c=>c.times),previousAt=Date.now(),count=0;
  const sample=()=>{
    const now=Date.now(),current=cpus().map(c=>c.times);
    const perCore=current.map((c,i)=>{
      const p=previous[i],total=Object.keys(c).reduce((sum,k)=>sum+c[k]-p[k],0);
      return total>0?100*(1-(c.idle-p.idle)/total):null;
    });
    const usable=perCore.filter(Number.isFinite);
    appendFileSync(file,JSON.stringify({startedAt:previousAt,endedAt:now,perCore,mean:usable.length?usable.reduce((a,b)=>a+b,0)/usable.length:null,freeRamBytes:freemem(),totalRamBytes:totalmem()})+'\n');
    previous=current;previousAt=now;count++;
  };
  const timer=setInterval(sample,1000);
  return ()=>{clearInterval(timer);return count;};
}
function telemetry(dir){
  const child=spawn('nvidia-smi',['--query-gpu='+telemetryFields,'--format=csv,noheader,nounits','--loop-ms=1000'],{windowsHide:true});
  const csv=join(dir,'telemetry.csv'),log=join(dir,'telemetry.log');writeFileSync(csv,'received_utc,'+telemetryFields+'\n');
  let buf='',count=0,error=null;
  child.stdout.on('data',c=>{buf+=c.toString();let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(line){appendFileSync(csv,new Date().toISOString()+','+line+'\n');count++;}}});
  child.stderr.on('data',c=>appendFileSync(log,c));
  child.on('error',e=>{error=String(e);appendFileSync(log,error+'\n');});
  const stopped=new Promise(r=>child.on('close',(code,signal)=>r({code,signal})));
  return async()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();return {...await stopped,count,error};};
}
function execute(dir,variant){
  const childEnv={...env,...config,QA_OUTPUT:dir,FOREST_GPU_INDEPENDENT_VARIANT:variant};
  for(const key of ['FOREST_GPU_MIN_ONE_ABBA','FOREST_GPU_STATIC_ABBA','FOREST_GPU_SKY_ABBA','FOREST_GPU_FLASH_ABBA','FOREST_GPU_FACTORIAL','FOREST_GPU_ADAPTIVE_STRESS','FOREST_GPU_LOD_COST'])delete childEnv[key];
  return new Promise(resolveResult=>{
    const child=spawn(process.execPath,['scripts/run-browser-qa.mjs','--gpu-performance'],{cwd:root,env:childEnv,windowsHide:true});
    const log=join(dir,'runner.log');
    for(const [stream,target] of [[child.stdout,process.stdout],[child.stderr,process.stderr]])stream.on('data',c=>{appendFileSync(log,c);target.write(c);});
    child.on('error',e=>appendFileSync(log,String(e)+'\n'));
    child.on('close',(code,signal)=>resolveResult({code,signal}));
  });
}
function extract(r,dir){
  return r.samples.map(s=>{
    const cpu=s.cpu||s.whole,phase={};
    if(s.scenario==='forest-fx')for(let i=0;i<cpu.fxStates.length;i++){
      const x=cpu.fxStates[i],k=x.f+'+'+x.e;
      (phase[k]??=[]).push(cpu.raw.submit[i]);
    }
    const windows=Object.fromEntries(['cold','warm','whole','cpu','passes','shadow'].filter(k=>s[k]).map(k=>{
      const w=s[k];return [k,{startedAt:w.startedAt,endedAt:w.endedAt,firstFrameAt:w.firstFrameAt,lastFrameAt:w.lastFrameAt,elapsed:w.elapsed,frames:w.frames,query:w.query,buffer:w.buffer,quality:w.quality,adaptive:w.adaptive,ratio:w.ratio,programs:w.programs,memory:w.memory,heap:w.heap,fxViolations:w.fxViolations}];
    }));
    return {scenario:s.scenario,q:s.q,fingerprint:s.fingerprint,buffer:s.whole.buffer,windows,drawEvidence:s.drawEvidence,
      canvasSha256:sha(join(dir,s.scenario+'-'+s.q+'-'+s.variant+'-canvas.png')),
      phase:Object.fromEntries(Object.entries(phase).map(([k,a])=>[k,{n:a.length,p50:pct(a,.5),p95:pct(a,.95),max:pct(a,1)}])),
      metrics:{fps:s.whole.fps,frameMean:s.whole.frame.mean,frameP50:s.whole.frame.p50,frameP90:s.whole.frame.p90,frameP95:s.whole.frame.p95,frameP99:s.whole.frame.p99,frameMax:s.whole.frame.max,low1:s.whole.frame.low1Fps,low01:s.whole.frame.low01Fps,over:s.whole.frame.over,
        gpuP50:s.whole.gpu.frame?.p50??null,gpuP95:s.whole.gpu.frame?.p95??null,cpuSubmitP50:cpu.submit.p50,cpuSubmitP95:cpu.submit.p95,cpuSubmitP99:cpu.submit.p99,cpuUpdateP50:cpu.update.p50,cpuUpdateP95:cpu.update.p95,cpuUpdateP99:cpu.update.p99,mainP50:s.passes?.gpu.main?.p50??null,mainP95:s.passes?.gpu.main?.p95??null,scatterP50:s.passes?.gpu.scatter?.p50??null,compositeP50:s.passes?.gpu.composite?.p50??null,shadowP50:s.shadow?.gpu.shadow?.p50??null,shadowP95:s.shadow?.gpu.shadow?.p95??null,programs:s.whole.programs,heap:s.whole.heap}};
  });
}
function summarize(){
  const groups=new Map();
  for(const r of summary.runs.filter(r=>r.code===0&&!r.error))for(const s of r.samples){const k=s.scenario+'/'+s.q;(groups.get(k)||groups.set(k,[]).get(k)).push({r,s});}
  summary.comparisons=[...groups].map(([fixture,rows])=>{
    const A=rows.filter(x=>x.r.variant==='baseline'),B=rows.filter(x=>x.r.variant==='min-one-light');
    const metrics=Object.fromEntries(Object.keys(rows[0].s.metrics).filter(k=>k!=='over').map(k=>{
      const vals=xs=>xs.map(x=>x.s.metrics[k]).filter(Number.isFinite),a=med(vals(A)),b=med(vals(B));
      return [k,{baseline:a,candidate:b,deltaPercent:diff(a,b),deltaMs:a===null||b===null?null:b-a,baselineRuns:vals(A),candidateRuns:vals(B),
        blocks:blocks.map((order,i)=>{const x=med(vals(A.filter(x=>x.r.block===i))),y=med(vals(B.filter(x=>x.r.block===i)));return {order,complete:rows.filter(x=>x.r.block===i).length===order.length,baseline:x,candidate:y,deltaPercent:diff(x,y),delta:x===null||y===null?null:y-x};})}];
    }));
    const singleton=k=>new Set(rows.map(x=>JSON.stringify(k(x)))).size===1;
    return {fixture,nBaseline:A.length,nCandidate:B.length,sceneMatch:singleton(x=>x.s.fingerprint),fxMatch:singleton(x=>x.r.fxFingerprints),bufferMatch:singleton(x=>x.s.buffer),canvasBytesMatch:singleton(x=>x.s.canvasSha256),drawEvidenceMatch:singleton(x=>x.s.drawEvidence.map(({frame,...counters})=>counters)),metrics};
  });
}
console.log('Independent QA artifacts:',out);save();
for(let block=0;block<blocks.length;block++)for(let index=0;index<blocks[block].length;index++){
  const variant=blocks[block][index]==='A'?'baseline':'min-one-light';
  const dir=join(out,'block-'+(block+1)+'-'+(index+1)+'-'+variant);mkdirSync(dir);
  const rec={block,index,variant,dir,startedAt:new Date().toISOString()};summary.runs.push(rec);save();
  console.log('Independent launch',block+1,index+1,variant);
  const beforeProcesses=processSnapshot();writeFileSync(join(dir,'processes-before.json'),JSON.stringify(beforeProcesses,null,2));
  const stop=telemetry(dir),stopHost=hostTelemetry(dir);
  try{
    Object.assign(rec,await execute(dir,variant));
    const nested=readdirSync(dir).filter(n=>n.startsWith('run-'));assert.equal(nested.length,1);
    const artifact=join(dir,nested[0],'gpu-performance-browser');rec.artifact=artifact;
    const r=JSON.parse(readFileSync(join(artifact,'gpu-performance-report.json'),'utf8'));
    assert.equal(r.independent,variant);
    assert.deepEqual(r.scenarios,config.FOREST_GPU_SCENARIOS.split(','));
    assert.deepEqual(r.qualities,config.FOREST_GPU_QUALITIES.split(','));
    assert.equal(r.samples.length,r.scenarios.length*r.qualities.length);
    assert.deepEqual([...new Set(r.samples.map(s=>s.scenario+'/'+s.q))].sort(),r.scenarios.flatMap(s=>r.qualities.map(q=>s+'/'+q)).sort());
    assert.deepEqual(r.errors,[]);assert.deepEqual(r.shaderErrors,[]);assert.ok(!r.error);
    assert.equal(r.runtimeHashes.candidateCode,variant==='min-one-light');
    rec.warmFingerprints=validateIndependentReport(r,config,variant);rec.browserArgs=r.args;rec.browserVersion=r.browserVersion;rec.browserExecutable=r.browserExecutable;rec.runtimeHashes=r.runtimeHashes;rec.backend=r.gpu;rec.sceneFingerprints=r.sceneFingerprints;rec.fxFingerprints=r.fxFingerprints;rec.samples=extract(r,artifact);rec.errors=r.errors;rec.shaderErrors=r.shaderErrors;rec.resize=r.resize;rec.syncProbe=r.syncProbe;rec.fixtureClock=r.fixtureClock;
    for(const s of rec.samples)for(const [name,w] of Object.entries(s.windows)){
      assert.equal(w.fxViolations,0);assert.equal(w.query.issued,w.query.valid+w.query.discarded);
      assert.ok(Number.isFinite(w.elapsed)&&w.elapsed>0&&w.frames>1);
      assert.ok(Number.isFinite(w.firstFrameAt)&&Number.isFinite(w.lastFrameAt));
      assert.ok(Math.abs(w.lastFrameAt-w.firstFrameAt-w.elapsed)<1);
      if(name==='cpu'||name==='warm'){for(const k of ['issued','valid','notScheduled','skipped','discarded','disjoint'])assert.equal(w.query[k],0);}
      if(s.scenario==='forest-fx')assert.equal(w.frames,Number(name==='cold'?60:name==='warm'?config.FOREST_GPU_FX_WARM_FRAMES:config.FOREST_GPU_FX_FRAMES));
      if(name==='whole'){assert.equal(w.query.issued+w.query.notScheduled+w.query.skipped,w.frames);}
      if(name==='whole'||name==='passes'||name==='shadow'){assert.ok(w.query.valid>0);assert.equal(w.query.disjoint,0);assert.equal(w.query.skipped,0);assert.equal(w.query.discarded,0);}
    }
  }catch(e){rec.error=String(e);console.error(rec.error);}
  finally{rec.hostTelemetryCount=stopHost();rec.telemetry=await stop();
    const afterProcesses=processSnapshot();writeFileSync(join(dir,'processes-after.json'),JSON.stringify(afterProcesses,null,2));
    const previous=new Map(beforeProcesses.rows.map(row=>[row.Id,row]));
    rec.processSnapshotErrors=[beforeProcesses.error,afterProcesses.error].filter(Boolean);
    rec.processCpuDeltas=afterProcesses.rows.filter(row=>previous.get(row.Id)?.ProcessName===row.ProcessName&&typeof row.CPU==='number'&&typeof previous.get(row.Id).CPU==='number').map(row=>({pid:row.Id,name:row.ProcessName,cpuSeconds:row.CPU-previous.get(row.Id).CPU})).filter(row=>row.cpuSeconds>=0).sort((a,b)=>b.cpuSeconds-a.cpuSeconds).slice(0,20);const lines=readFileSync(join(dir,'telemetry.csv'),'utf8').trim().split(/\r?\n/).slice(1);const validRows=lines.map(parseNvidiaRow).filter(Boolean);rec.telemetry.valid=validRows.length;rec.telemetry.invalid=lines.length-validRows.length;
    rec.telemetry.driverMatch=validRows.length>0&&validRows.every(row=>row.driver===summary.environment.driver);
    const allHostRows=readFileSync(join(dir,'host-telemetry.jsonl'),'utf8').trim().split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line);}catch{return null;}});
    const hostRows=allHostRows.filter(row=>validHostRow(row,summary.environment.logicalCpus));rec.hostTelemetryInvalid=allHostRows.length-hostRows.length;rec.hostTelemetryRecorded=allHostRows.length;
    rec.windowChecks=(rec.samples||[]).flatMap(s=>Object.entries(s.windows).filter(([name])=>['warm','whole','cpu','passes','shadow'].includes(name)).map(([name,w])=>{
      const gpu=validRows.filter(row=>row.at>=w.firstFrameAt&&row.at<=w.lastFrameAt),host=hostRows.filter(row=>row.startedAt>=w.firstFrameAt&&row.endedAt<=w.lastFrameAt&&Number.isFinite(row.mean));
      const coverageMin=Math.max(1,Math.floor(w.elapsed/1000)-2);
      const gpuMedian=key=>med(gpu.map(row=>row[key]).filter(Number.isFinite));
      return {fixture:s.scenario+'/'+s.q,window:name,elapsedMs:w.elapsed,durationPass:w.elapsed>=10000&&w.elapsed<=30000,gpuSamples:gpu.length,hostSamples:host.length,coverageMin,coveragePass:gpu.length>=coverageMin&&host.length>=coverageMin,pstates:[...new Set(gpu.map(row=>row.pstate))],graphicsMHz:gpuMedian('graphicsMHz'),memoryMHz:gpuMedian('memoryMHz'),gpuUtil:gpuMedian('gpuUtil'),memoryUtil:gpuMedian('memoryUtil'),powerW:gpuMedian('powerW'),temperature:gpuMedian('temperature'),vramMiB:gpuMedian('vramMiB'),hostCpuMedian:med(host.map(row=>row.mean)),freeRamMin:host.length?Math.min(...host.map(row=>row.freeRamBytes)):null};
    }));
    rec.finishedAt=new Date().toISOString();summarize();save();}
}
summary.finishedAt=new Date().toISOString();
const expectedFixtures=config.FOREST_GPU_SCENARIOS.split(',').length*config.FOREST_GPU_QUALITIES.split(',').length;
const expectedRuns=blocks.reduce((n,b)=>n+b.length,0);
summary.functionalPass=summary.runs.length===expectedRuns&&summary.runs.every(r=>r.code===0&&!r.error&&r.samples?.length===expectedFixtures);
summary.matched=summary.functionalPass&&summary.comparisons.length===expectedFixtures&&summary.comparisons.every(c=>c.nBaseline===expectedRuns/2&&c.nCandidate===expectedRuns/2&&c.sceneMatch&&c.fxMatch&&c.bufferMatch&&c.drawEvidenceMatch);
summary.visualPass=summary.matched&&summary.comparisons.every(c=>c.canvasBytesMatch);
summary.environmentMatch=summary.functionalPass&&matchedEnvironment(summary.runs);
summary.telemetryPass=summary.functionalPass&&summary.runs.every(r=>r.telemetry.valid>0&&!r.telemetry.invalid&&!r.telemetry.error&&r.telemetry.driverMatch&&r.hostTelemetryCount>0&&r.hostTelemetryInvalid===0&&r.hostTelemetryRecorded===r.hostTelemetryCount&&r.telemetry.valid===r.telemetry.count);
summary.timingPass=summary.functionalPass&&summary.runs.every(r=>r.samples.every(s=>{
  const names=r.windowChecks.filter(w=>w.fixture===s.scenario+'/'+s.q).map(w=>w.window);
  const required=['warm','whole','cpu','passes'];
  if(config.FOREST_GPU_SHADOW==='1'&&['high','ultra'].includes(s.q))required.push('shadow');
  return required.every(name=>names.includes(name));
})&&r.windowChecks.every(w=>w.durationPass&&w.coveragePass));
summary.designPass=!smoke&&blocks.includes('ABBA')&&blocks.includes('BAAB');
summary.codeUnchanged=Object.entries(summary.environment.codeHashes).every(([p,hash])=>sha(join(root,p))===hash);
summary.measurementEligible=summary.designPass&&summary.matched&&summary.visualPass&&summary.environmentMatch&&summary.telemetryPass&&summary.timingPass&&summary.codeUnchanged;
summary.decision=smoke?'SMOKE_ONLY':summary.measurementEligible?'ELIGIBLE_FOR_MANUAL_REVIEW':'INCONCLUSIVE';

save();console.log(JSON.stringify({functionalPass:summary.functionalPass,matched:summary.matched,visualPass:summary.visualPass,environmentMatch:summary.environmentMatch,telemetryPass:summary.telemetryPass,timingPass:summary.timingPass,measurementEligible:summary.measurementEligible,decision:summary.decision,runs:summary.runs.length,comparisons:summary.comparisons.map(c=>({fixture:c.fixture,nBaseline:c.nBaseline,nCandidate:c.nCandidate,sceneMatch:c.sceneMatch,fxMatch:c.fxMatch,canvasBytesMatch:c.canvasBytesMatch,gpuP50:c.metrics.gpuP50,gpuP95:c.metrics.gpuP95,cpuSubmitP95:c.metrics.cpuSubmitP95}))},null,2));
if(!summary.functionalPass||!summary.matched||!summary.visualPass||!summary.environmentMatch||!summary.codeUnchanged||(!smoke&&!summary.measurementEligible))process.exitCode=1;


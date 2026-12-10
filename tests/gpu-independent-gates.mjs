import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseNvidiaRow, validHostRow, validateIndependentReport, matchedEnvironment } from '../scripts/gpu-independent-gates.mjs';

const roots=process.argv.slice(2);
assert.ok(roots.length,'Pass completed schema-2 independent forest-fx AB/BA run directories');
let positive=0,negative=0,gpuRows=0,legacyGpuRows=0,hostRows=0;
function reject(fn,label){assert.throws(fn,undefined,label);negative++;}
function no(value,label){assert.equal(value,false,label);negative++;}
for(const root of roots){
  const summary=JSON.parse(readFileSync(join(root,'summary.json'),'utf8'));
  const runs=[];
  for(const entry of summary.runs){
    const dir=entry.dir;
    const r=JSON.parse(readFileSync(join(entry.artifact,'gpu-performance-report.json'),'utf8'));
    const warmFingerprints=validateIndependentReport(r,summary.config,entry.variant);positive++;
    runs.push({...entry,browserArgs:r.args,warmFingerprints});
    const mutate=(change,label)=>{const copy=structuredClone(r);change(copy);reject(()=>validateIndependentReport(copy,summary.config,entry.variant),label);};
    mutate(x=>x.samples=[],'missing fixture');
    mutate(x=>delete x.samples[0].cold,'missing cold window');
    mutate(x=>delete x.samples[0].warm,'missing warm window');
    mutate(x=>x.samples[0].cpu.submit.p95=null,'missing CPU p95');
    mutate(x=>x.samples[0].whole.raw.submit[0]=NaN,'invalid raw sample');
    mutate(x=>x.samples[0].whole.raw.gpu.frame.pop(),'missing frame query');
    mutate(x=>delete x.samples[0].passes.gpu.main,'missing main pass');
    mutate(x=>x.samples[0].warm.fxViolations=1,'warm FX invariant');
    mutate(x=>x.samples[0].whole.buffer[0]++,'buffer mismatch');
    mutate(x=>x.args.pop(),'flags mismatch');
    mutate(x=>x.runtimeHashes.served=null,'missing runtime hash');
    const csv=readFileSync(join(dir,'telemetry.csv'),'utf8').trim().split(/\r?\n/);const lines=csv.slice(1);
    if(!csv[0].includes('driver_version')){
      for(const line of lines){assert.equal(parseNvidiaRow(line),null,'legacy row without driver provenance');legacyGpuRows++;}
    }else{
      for(const line of lines){assert.ok(parseNvidiaRow(line),'valid historical NVIDIA row');gpuRows++;}
      for(const index of [0,1,2,4,5,6,7,8,9,10,11,12]){
        const c=lines[0].split(',');c[index]='N/A';no(Boolean(parseNvidiaRow(c.join(','))),'invalid NVIDIA field '+index);
      }
    }
    const host=readFileSync(join(dir,'host-telemetry.jsonl'),'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
    for(const row of host){assert.ok(validHostRow(row,summary.environment.logicalCpus),'valid host row');hostRows++;}
    no(validHostRow(null,summary.environment.logicalCpus),'null host sample');
    for(const change of [x=>x.perCore[0]=null,x=>x.perCore.pop(),x=>x.mean=Infinity,x=>x.freeRamBytes=x.totalRamBytes+1,x=>x.endedAt=x.startedAt]){
      const copy=structuredClone(host[0]);change(copy);no(validHostRow(copy,summary.environment.logicalCpus),'invalid host sample');
    }
  }
  assert.ok(matchedEnvironment(runs),'matched historical environment');positive++;
  const mismatch=structuredClone(runs);mismatch[0].runtimeHashes.served=runs[1].runtimeHashes.served;
  no(matchedEnvironment(mismatch),'same served hash across variants');
  const sameVariant=structuredClone(runs);sameVariant.push(structuredClone(sameVariant[0]));sameVariant.at(-1).runtimeHashes.served='0'.repeat(64);
  no(matchedEnvironment(sameVariant),'different served hashes within one variant');
  const flags=structuredClone(runs);flags[0].browserArgs=[];no(matchedEnvironment(flags),'browser flag drift');
  const warm=structuredClone(runs);warm[0].warmFingerprints.changed='different';no(matchedEnvironment(warm),'warm FX mismatch');
}
console.log(JSON.stringify({status:'PASS',positive,negative,gpuRows,legacyGpuRows,hostRows,method:'Offline replay of prior evidence plus deliberate malformed mutations; not a fresh browser or performance result.'},null,2));

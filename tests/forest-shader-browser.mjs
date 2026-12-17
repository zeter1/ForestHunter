import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,installSafePointerLock} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const hardware=process.env.FOREST_GPU_HARDWARE==='1';
const args=hardware?['--use-angle=d3d11','--disable-software-rasterizer']:['--use-angle=swiftshader','--enable-unsafe-swiftshader'];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,chromiumSandbox:true,args});
const errors=[],warnings=[],results=[];
try{
 // Keep the live menu preview from claiming the zero-flash variants before
 // the measured first draw. The full game still uses the user's motion setting.
 const ctx=await browser.newContext({reducedMotion:'reduce',viewport:{width:1280,height:720},deviceScaleFactor:1});
 await installSafePointerLock(ctx,true);
 await ctx.addInitScript(()=>{
   let seed=123456789;
   Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 });
 const page=await ctx.newPage();observePage(page,errors);
 page.on('console',m=>{if(/GL_INVALID|shader error|precompile failed/i.test(m.text()))warnings.push(m.text());});
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
  const marker='init();\n}';assert.equal(source.split(marker).length,2);
  const hook=`init();
  gamePaused=true;
  const stats=()=>({...FX.preparation,programs:renderer.info.programs.length,
    held:renderer.info.programs.filter(p=>p.forestOwner).length,
    unfinished:renderer.info.programs.filter(p=>p.forestFinish).length});
  window.__shaderQA={
    stats,quality:q=>{setQuality(q,true);return stats();},
    stop:()=>renderer.cancelForestPrograms(),
    test:(flashes,explosions)=>{
      FX.update(2);camera.updateMatrixWorld(true);
      const point=new THREE.Vector3(.2,.1,-3).applyMatrix4(camera.matrixWorld);
      for(let i=0;i<flashes;i++)FX.flash(point);
      for(let i=0;i<explosions;i++)FX.explosion(point);
      const before=stats(),start=performance.now();
      environment.renderFrame(camera);
      const submit=performance.now()-start,after=stats();
      const slots=[...FX.flashPool,...FX.explosionLightPool];
      return {flashes,explosions,before,after,submit,
        lit:slots.filter(f=>f.active&&f.light.visible&&f.light.intensity>0).length};
    }
  };
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(new URL('?perf=1',process.env.FOREST_URL).href);
 await page.waitForFunction(()=>window.__shaderQA);
 const backend=await page.evaluate(()=>window.forestPerformanceSnapshot().renderer);
 if(hardware)assert.match(backend,/NVIDIA|Radeon|Intel/i);
 console.log('Renderer',backend);
 const call=(fn,...a)=>page.evaluate(([f,args])=>window.__shaderQA[f](...args),[fn,a]);
 const finish=()=>page.waitForFunction(()=>window.__shaderQA.stats().done&&window.__shaderQA.stats().unfinished===0);
 const start=await call('stats');
 assert.ok('submitted' in start,'This specialist test requires KHR_parallel_shader_compile');
 await page.waitForFunction(()=>window.__shaderQA.stats().submitted>0);
 await call('quality','high');await call('quality','medium');
 for(const q of ['medium','high']){
   if(q==='high')await call('quality',q);
   await finish();
   const ready=await call('stats');
   assert.ok(ready.ready>0&&ready.held>0&&ready.unfinished===0);
   for(const [f,e] of [[0,0],[1,0],[1,1],[4,3],[0,3]]){
    const row=await call('test',f,e);results.push({q,...row});
    assert.equal(row.lit,f+e);
    assert.ok(row.after.hits>row.before.hits,'no prepared programs reused');
    assert.equal(row.after.early,row.before.early);
    const repeat=await call('test',f,e);
    assert.equal(repeat.after.programs,row.after.programs);
    console.log(q,f,e,'submit',row.submit.toFixed(1),'hits',row.after.hits-row.before.hits,'new',row.after.programs-row.before.programs);
   }
 }
 const peak=await call('stats');
 for(const q of ['medium','high']){
   await call('quality',q);await finish();
   const cycle=await call('stats');
   assert.equal(cycle.unfinished,0);
   if(q==='high')assert.equal(cycle.programs,peak.programs,'identical high profile must not grow');
 }
 const before=await call('stats');await call('stop');const after=await call('stats');
 assert.equal(after.held,0);assert.equal(before.programs-after.programs,before.held);
 assert.deepEqual(errors,[]);assert.deepEqual(warnings,[]);
}finally{
 writeFileSync(join(out,'shader-results.json'),JSON.stringify({results,errors,warnings},null,2));
 await browser.close();
}

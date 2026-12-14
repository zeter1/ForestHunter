import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {syncPeakLightSlots} from './peak-light-policy.mjs';
import {observePage,installSafePointerLock,captureBrowserFailure} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const env=process.env,hardware=env.FOREST_GPU_HARDWARE==='1';
const repeat=Number(env.FOREST_COLD_REPEAT||3),seed=Number(env.FOREST_GPU_SEED||123456789);
assert.ok(Number.isInteger(repeat)&&repeat>0&&repeat<=10);
const modes=(env.FOREST_COLD_MODES||'control,trace').split(',');
assert.ok(modes.length&&modes.every(x=>['control','trace','no-logs','compile','stable-flash','min-one-light','peak-hold'].includes(x)));
// Explicit trace policy permits matched, minimally instrumented A/B runs.
const tracePolicy=env.FOREST_COLD_TRACE||'auto';
assert.ok(['auto','off','on'].includes(tracePolicy));
assert.ok(tracePolicy!=='off'||modes.every(m=>['control','stable-flash','min-one-light','peak-hold'].includes(m)),'diagnostic modes require tracing');
const traceFor=mode=>tracePolicy==='on'||(tracePolicy==='auto'&&mode!=='control');
const out=env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const args=hardware?['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-webgl','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
const combat=env.FOREST_COLD_COMBAT==='1',firstUse=env.FOREST_COLD_FIRST_USE||'shot',extended=env.FOREST_COLD_EXTENDED==='1';
assert.ok(['shot','explosion'].includes(firstUse));assert.ok(combat||(!modes.some(m=>['stable-flash','min-one-light','peak-hold'].includes(m))&&firstUse==='shot'&&!extended));
const programSnapshots=env.FOREST_COLD_PROGRAM_SNAPSHOTS==='1',combined=env.FOREST_COLD_COMBINED==='1';
assert.ok(!programSnapshots||tracePolicy==='on','program snapshots require separate traced profiling');
assert.ok(!combined||combat,'combined FX fixtures require combat');
const fixedAdaptive=env.FOREST_COLD_FIXED_ADAPTIVE==='1';
assert.ok(!fixedAdaptive||(combined&&programSnapshots),'fixed adaptive is restricted to combined program profiling');

const report={schema:5,programSnapshots,combined,fixedAdaptive,hardware,repeat,seed,args,combat,firstUse,extended,tracePolicy,runs:[],method:'Fresh Chromium process/context for each sample; OS/driver caches untouched. 1280x720 DPR1, default Medium, real UI clicks, simulated Pointer Lock. Alternating mode order. no-logs and compile are diagnostic-only served-response variants; no-logs defers link validation until after timing, compile includes the complete compile call in frame submit. GL API wall time is not isolated driver compilation or GPU execution. Next RAF is a presentation opportunity, not actual screen presentation. No GPU queries, readback or screenshot inside timing windows. min-one-light is a QA-only served-response variant preserving all active lights, reserving one idle zero-intensity slot only when no active lights. Explosion, rain and boss probes are direct production-function fixtures, not input or natural progression. Optional combined/maximum fixtures invoke production FX at the render boundary; program snapshots outside submit are profiling only, not clean timing. Trace policy auto preserves the historical instrumentation asymmetry; use off for matched latency and on for matched profiling. Peak-hold is a QA-only hypothesis: retain peak visible FX count during a continuous active burst using zero-intensity inactive slots, release to one at idle. Optional fixed adaptive is profiling only.'};
const save=()=>writeFileSync(join(out,'cold-start-report.json'),JSON.stringify(report,null,2));
for(let i=0;i<repeat;i++)for(const mode of i%2?[...modes].reverse():modes){
 const browser=await chromium.launch({executablePath:env.CHROME_PATH||undefined,headless:true,args});
 const run={i,mode,traceEnabled:traceFor(mode),chromium:browser.version(),errors:[],shaderErrors:[]};report.runs.push(run);
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
  await installSafePointerLock(ctx,true);
  await ctx.addInitScript(({trace,seed,probe,programSnapshots})=>{
   const phases={},tasks=[],events={},programs=new Map();let phase='boot',current=null,recording=true,armedShot=null;
   const now=()=>performance.now(),bucket=()=>({start:now(),frames:[],outside:{}});
   phases.boot=bucket();
   Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
   const add=(b,k,ms)=>{const a=b[k]??={n:0,total:0,max:0};a.n++;a.total+=ms;a.max=Math.max(a.max,ms);};
   if(trace){
    const methods=['createShader','shaderSource','compileShader','getShaderParameter','getShaderInfoLog','createProgram','deleteProgram','attachShader','bindAttribLocation','linkProgram','getProgramParameter','getProgramInfoLog','getActiveUniform','getUniformLocation','getActiveAttrib','getAttribLocation','useProgram','createTexture','texImage2D','texSubImage2D','texStorage2D','generateMipmap','createBuffer','bufferData','bufferSubData','createFramebuffer','framebufferTexture2D','createRenderbuffer','renderbufferStorage','checkFramebufferStatus','drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','getParameter','getExtension','readPixels','finish','flush'];
    const wrapped=new Map();
    for(const proto of [globalThis.WebGLRenderingContext?.prototype,globalThis.WebGL2RenderingContext?.prototype].filter(Boolean))for(const method of methods){
     let owner=proto;while(owner&&!Object.hasOwn(owner,method))owner=Object.getPrototypeOf(owner);
     if(!owner||typeof owner[method]!=='function')continue;
     const keys=wrapped.get(owner)||new Set();if(keys.has(method))continue;keys.add(method);wrapped.set(owner,keys);
     const original=owner[method];
     owner[method]=function(...args){
      if(method==='createProgram'){const t=now(),p=original.apply(this,args);if(p)programs.set(p,{gl:this,deleted:false});if(recording)add(current?.gl||phases[phase].outside,method,now()-t);return p;}
      if(method==='deleteProgram'){const p=programs.get(args[0]);if(p)p.deleted=true;}
      if(!recording)return original.apply(this,args);
      const b=current?.gl||phases[phase].outside,t=now();
      try{return original.apply(this,args);}finally{
       const key=method==='getProgramParameter'||method==='getShaderParameter'?method+':0x'+Number(args[1]).toString(16):method;
       add(b,key,now()-t);
      }
     };
    }
   }
   if(PerformanceObserver.supportedEntryTypes.includes('longtask'))new PerformanceObserver(list=>{for(const e of list.getEntries())tasks.push({start:e.startTime,duration:e.duration});}).observe({type:'longtask',buffered:true});
   const begin=name=>{phase=name;phases[name]=bucket();recording=true;};
   const mark=name=>{events[name]=now();};
   document.addEventListener('click',e=>{
    if(e.target.closest('#hunt-btn')){begin('menu');mark('huntMenuClick');}
    if(e.target.closest('#start-btn')){begin('hunt');mark('startClick');}
    if(e.target.closest('#resume-btn')){begin('resume');mark('resumeClick');}
   },true);
   document.addEventListener('mousedown',e=>{if(armedShot&&e.button===0&&document.pointerLockElement){begin(armedShot);mark(armedShot+'Input');armedShot=null;}},true);
   document.addEventListener('change',e=>{if(e.target.matches('.quality-select')&&e.target.value==='high'){begin('high');mark('highChange');}},true);
   window.__coldQA={
    phases,events,mark,begin,checkSlots:probe==='peak-hold'||programSnapshots,armShot:name=>{armedShot=name;},
    frame:(fn,meta,precompile,snapshotPrograms)=>{
     const p=phases[phase];if(p.frames.length>=8)return fn();
     const before=programSnapshots?snapshotPrograms():null;
     const f={start:now(),meta,gl:{}};current=f;recording=true;
     try{if(probe==='compile'&&['hunt','high'].includes(phase)&&p.frames.length===0){const t=now();precompile();f.precompileMs=now()-t;}return fn();}finally{f.end=now();f.submit=f.end-f.start;current=null;if(before){const after=snapshotPrograms(),ids=new Set(before.map(p=>p.id));f.programs={before:before.length,after:after.length,created:after.filter(p=>!ids.has(p.id))};}p.frames.push(f);if(p.frames.length>=8)recording=false;requestAnimationFrame(()=>{f.nextRaf=now();});}
    },
    snapshot:()=>({phases,events,tasks,navigation:performance.getEntriesByType('navigation')[0]?.toJSON()}),
    audit:()=>{recording=false;const failures=[];let checked=0,deleted=0;for(const [p,rec] of programs){if(rec.deleted){deleted++;continue;}checked++;if(!rec.gl.getProgramParameter(p,rec.gl.LINK_STATUS))failures.push(rec.gl.getProgramInfoLog(p));}return {created:programs.size,checked,deleted,failures};}
   };
  },{trace:run.traceEnabled,seed,probe:mode,programSnapshots});
  const page=await ctx.newPage();observePage(page,run.errors);
  page.on('console',m=>{if(m.type()==='error'&&/WebGL|GLSL|Shader Error/i.test(m.text()))run.shaderErrors.push(m.text());});
  await page.route('**/src/game/runtime.js',async route=>{
   const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
   const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'runtime marker: '+a);return s.replace(a,b);};
   let body=once(source,'function init(){','function init(){ window.__coldQA.mark("initStart");');
   if(mode==='stable-flash'){
    body=once(body,"const L=new THREE.PointLight(0xffaa44,0,12);\n      L.visible=false;scene.add(L);","const L=new THREE.PointLight(0xffaa44,0,12);\n      L.visible=i===0;scene.add(L);");
    body=once(body,"for(const f of this.flashPool){\n      if(!f.active)continue;\n      f.life-=dt;\n      if(f.life<=0){f.light.intensity=0;f.light.visible=false;f.active=false;}","for(const f of this.flashPool){\n      if(!f.active)continue;\n      f.life-=dt;\n      if(f.life<=0){f.light.intensity=0;f.light.visible=f===this.flashPool[0];f.active=false;}");
   }
   if(mode==='min-one-light'||mode==='peak-hold'){
    body=once(body,"const L=new THREE.PointLight(0xffaa44,0,12);\n      L.visible=false;scene.add(L);","const L=new THREE.PointLight(0xffaa44,0,12);\n      L.visible=i===0;scene.add(L);");
    const sync=mode==='peak-hold'
     ? '  '+syncPeakLightSlots.toString().replace(/^function syncPeakLightSlots/,'_syncLightSlots')+','
     : '  _syncLightSlots(){const first=this.flashPool[0];first.light.visible=first.active||(!this.flashPool.some(f=>f.active)&&!this.explosionLightPool.some(f=>f.active));},';
    body=once(body,'  _get(){return this.pool.find(p=>!p.active)||null;},',sync+'\n  _get(){return this.pool.find(p=>!p.active)||null;},');
    body=once(body,'f.active=true; f.life=0.065;','f.active=true; f.life=0.065;this._syncLightSlots();');
    body=once(body,'f.active=true; f.life=0.18;','f.active=true; f.life=0.18;this._syncLightSlots();');
    body=once(body,'    for(const f of this.muzzleMeshPool){','    this._syncLightSlots();\n    for(const f of this.muzzleMeshPool){');
   }
   if(fixedAdaptive)body=once(body,'    updateAdaptivePerformance(rawDt);','    /* QA-only: fixed adaptive level 0 for program attribution. */');
   if(mode==='no-logs')body=once(body,"renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',precision:'highp'});","renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',precision:'highp'});if(renderer.debug.checkShaderErrors!==true)throw new Error('Expected r128 shader diagnostics');renderer.debug.checkShaderErrors=false;");
   body=once(body,"document.documentElement.dataset.forestBoot='ready';","document.documentElement.dataset.forestBoot='ready';window.__coldQA.mark('bootReady');");
   body=once(body,'environment.renderFrame(camera);sceneDirty=false;','if(window.__coldQA.pendingCombined){const counts=window.__coldQA.pendingCombined;window.__coldQA.pendingCombined=null;if(!active||FX.flashPool.some(f=>f.active)||FX.explosionLightPool.some(f=>f.active))throw Error("Combined fixture requires active idle hunt");camera.updateMatrixWorld(true);const point=(x,y,z)=>new THREE.Vector3(x,y,-z).applyMatrix4(camera.matrixWorld);for(let i=0;i<counts[0];i++)FX.flash(point((i-(counts[0]-1)/2)*.8,-.1,2+i*.5));for(let i=0;i<counts[1];i++)FX.explosion(point((i-(counts[1]-1)/2)*1.5,-.3,5+i));}window.__coldQA.frame(()=>environment.renderFrame(camera),{active,mode,quality:SETTINGS.quality,adaptive:PERF.adaptiveLevel,flashActive:FX.flashPool.filter(f=>f.active).length,flashVisible:FX.flashPool.filter(f=>f.light.visible).length,explosionActive:FX.explosionLightPool.filter(f=>f.active).length,explosionVisible:FX.explosionLightPool.filter(f=>f.light.visible).length,invalidSlots:window.__coldQA.checkSlots?([...FX.flashPool,...FX.explosionLightPool].filter(f=>f.active?!f.light.visible:f.light.intensity!==0).length):null,particles:FX.pool.filter(f=>f.active).length,rainVisible:!!scene.getObjectByName("forest-weather-rain")?.visible,bossVisible:!!(bossBoar&&!bossBoar.removed&&bossBoar.mesh.visible),muzzle:FX.muzzleMeshPool.filter(f=>f.active).length,shells:FX.shellPool.filter(f=>f.active).length,tracers:FX.tracerPool.filter(f=>f.active).length},()=>renderer.compile(scene,camera),()=>renderer.info.programs.map(p=>({id:p.id,name:p.name,cacheKey:p.cacheKey,usedTimes:p.usedTimes})));sceneDirty=false;');
   body=once(body,'init();\n}','init();\nwindow.__coldQA.backend=()=>{const gl=renderer.getContext(),d=gl.getExtension("WEBGL_debug_renderer_info");return {renderer:gl.getParameter(d?d.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION),three:THREE.REVISION,parallel:!!gl.getExtension("KHR_parallel_shader_compile"),compile:typeof renderer.compile,compileAsync:typeof renderer.compileAsync,shaderCheck:renderer.debug.checkShaderErrors,compileSource:renderer.compile.toString(),programs:renderer.info.programs.length,quality:SETTINGS.quality,resources:{...renderer.info.memory}};};\nwindow.__coldQA.fixture=name=>{if(!gameStarted||gamePaused||gameOver)throw Error("Active hunt required");window.__coldQA.begin(name);window.__coldQA.mark(name+"Fixture");camera.updateMatrixWorld(true);if(name==="combined"||name==="maximum-fx"){window.__coldQA.pendingCombined=name==="combined"?[1,1]:[4,3];}else if(name.startsWith("explosion-")){const p=new THREE.Vector3(0,0,-4).applyMatrix4(camera.matrixWorld);p.y=.65;explode(p);}else if(name==="rain"){environment.weather().setTarget("rain",0);}else if(name==="boss"){if(bossActive)throw Error("Boss already active");spawnBoss();if(!bossBoar)throw Error("Boss spawn failed");const p=new THREE.Vector3(0,0,-9).applyMatrix4(camera.matrixWorld);p.y=0;bossBoar.mesh.position.copy(p);bossBoar.mesh.lookAt(playerObj.position.x,0,playerObj.position.z);}else throw Error("Unknown fixture "+name);};\n}');
   await route.fulfill({response,body});
  });
  const start=Date.now();
  await page.goto(env.FOREST_URL||'http://127.0.0.1:8765/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready',null,{timeout:30000});
  run.wallBootMs=Date.now()-start;
  await page.locator('#hunt-btn').click();
  const confirm=page.locator('[data-action="choose-start"]');await confirm.waitFor({state:'visible'});
  await page.evaluate(()=>window.__coldQA.mark('huntMenuVisible'));
  await confirm.click();
  const waitFrames=name=>page.waitForFunction(n=>window.__coldQA.phases[n]?.frames.length>=8&&window.__coldQA.phases[n].frames[7].nextRaf,name);
  await waitFrames('hunt');
  const shot=async name=>{const ammo=await page.locator('#cur-ammo').textContent();await page.evaluate(n=>window.__coldQA.armShot(n),name);await page.mouse.down({button:'right'});await page.mouse.click(640,360);await page.mouse.up({button:'right'});await waitFrames(name);await page.waitForFunction(a=>Number(document.querySelector('#cur-ammo').textContent)<Number(a),ammo);const frames=await page.evaluate(n=>window.__coldQA.phases[n].frames,name);assert.ok(frames.some(f=>f.meta.flashActive>0),'first shot must render active light');assert.ok(frames.some(f=>f.meta.muzzle>0||f.meta.shells>0||f.meta.tracers>0),'first shot must render combat FX');};
  const phaseNames=['hunt'];
  const effect=async(name,predicate)=>{await page.evaluate(n=>window.__coldQA.fixture(n),name);await waitFrames(name);const frames=await page.evaluate(n=>window.__coldQA.phases[n].frames,name);assert.ok(frames.some(predicate),name+' fixture did not render');phaseNames.push(name);};
  const blast=async(name)=>{await effect(name,f=>f.meta.explosionActive>0&&f.meta.particles>0);await page.waitForTimeout(1000);};
  const combatAt=async(q)=>{if(firstUse==='explosion')await blast('explosion-'+q);const name='shot-'+q+(firstUse==='explosion'?'-after-explosion':'');await shot(name);phaseNames.push(name);};
  if(combat){await combatAt('medium');await page.waitForTimeout(1500);}
  await page.evaluate(()=>document.exitPointerLock());
  await page.locator('#pause-screen').waitFor({state:'visible'});
  await page.locator('#pause-screen [data-action="settings"]').click();
  await page.locator('#menu-dialog .quality-select').selectOption('high');
  await page.waitForFunction(()=>window.__coldQA.phases.high?.frames.some(f=>f.nextRaf),null,{timeout:30000});
  await page.keyboard.press('Escape');
  await page.locator('#resume-btn').click();
  await waitFrames('resume');
  phaseNames.push('high','resume');
  if(combat)await combatAt('high');
  if(combined){
   for(const [name,flash,explosion] of [['combined',1,1],['maximum-fx',4,3]]){
    await page.waitForTimeout(1000);
    await effect(name,f=>f.meta.flashActive===flash&&f.meta.explosionActive===explosion);
    const frame=await page.evaluate(n=>window.__coldQA.phases[n].frames[0],name);
    assert.equal(frame.meta.flashActive,flash);assert.equal(frame.meta.explosionActive,explosion);
    assert.equal(frame.meta.flashVisible,flash);assert.equal(frame.meta.explosionVisible,explosion);
   }
  }
  if(extended){await page.waitForTimeout(1000);await effect('rain',f=>f.meta.rainVisible);await effect('boss',f=>f.meta.bossVisible);}
  run.trace=await page.evaluate(()=>window.__coldQA.snapshot());
  run.backend=await page.evaluate(()=>window.__coldQA.backend());
  run.programAudit=await page.evaluate(()=>window.__coldQA.audit());
  assert.deepEqual(run.programAudit.failures,[]);
  assert.equal(run.backend.shaderCheck,mode!=='no-logs');
  if(run.traceEnabled){assert.ok(run.programAudit.checked>0);assert.equal(run.programAudit.checked,run.backend.programs);if(mode==='no-logs')assert.equal(run.programAudit.deleted,0);}
  if(!run.traceEnabled)assert.equal(run.programAudit.created,0,'untraced run must not wrap program creation');
  assert.equal(run.backend.three,'128');assert.equal(run.backend.quality,'high');
  assert.match(run.backend.renderer,hardware?/NVIDIA|AMD|Intel|Radeon|GeForce/i:/SwiftShader/i);
  if(hardware)assert.doesNotMatch(run.backend.renderer,/swiftshader|software|llvmpipe|basic render/i);
  assert.equal(run.trace.phases.hunt.frames[0].meta.quality,'medium');
  assert.equal(run.trace.phases.high.frames[0].meta.quality,'high');
  assert.ok(run.trace.phases.hunt.frames.some(f=>f.meta.active));
  assert.deepEqual(run.errors,[]);assert.deepEqual(run.shaderErrors,[]);
  const summary=Object.fromEntries(phaseNames.map(n=>{const p=run.trace.phases[n],f=p.frames[0];return [n,{submit:f.submit,fromEvent:f.end-p.start,nextRaf:f.nextRaf-p.start,precompileMs:f.precompileMs??null,maxSubmit:Math.max(...p.frames.map(f=>f.submit)),maxInterval:Math.max(0,...p.frames.slice(1).map((f,i)=>f.start-p.frames[i].start)),gl:f.gl,meta:f.meta}];}));
  if(fixedAdaptive)for(const phase of phaseNames)for(const f of run.trace.phases[phase].frames)assert.equal(f.meta.adaptive,0);
  if(mode==='peak-hold'||programSnapshots){
   for(const phase of phaseNames)for(const f of run.trace.phases[phase].frames)assert.equal(f.meta.invalidSlots,0,'active visibility or inactive intensity invariant');
  }
  if(mode==='peak-hold'&&combined){
   const frames=run.trace.phases['maximum-fx'].frames;
   assert.ok(frames.some(f=>f.meta.flashActive===0&&f.meta.explosionActive>0&&f.meta.flashVisible+f.meta.explosionVisible===7),'peak hold must preserve seven slots during explosion tail');
   assert.ok(frames.some(f=>f.meta.flashActive+f.meta.explosionActive===0&&f.meta.flashVisible+f.meta.explosionVisible===1),'peak hold must release to one at idle');
  }
  if(programSnapshots){
   for(const phase of phaseNames)for(const f of run.trace.phases[phase].frames){
    assert.ok(f.programs&&Number.isInteger(f.programs.before)&&Number.isInteger(f.programs.after));
    assert.ok(f.programs.created.every(p=>Number.isInteger(p.id)&&typeof p.cacheKey==='string'&&typeof p.name==='string'),'r128 program identity');
   }
  }
  run.summary=summary;run.pass=true;
  console.log(JSON.stringify({i,mode,boot:run.trace.events.bootReady,menu:run.trace.events.huntMenuVisible-run.trace.events.huntMenuClick,backend:{...run.backend,compileSource:undefined},audit:run.programAudit,frames:Object.fromEntries(Object.entries(summary).map(([k,v])=>[k,{submit:v.submit,fromEvent:v.fromEvent,nextRaf:v.nextRaf,precompileMs:v.precompileMs,maxSubmit:v.maxSubmit,maxInterval:v.maxInterval,meta:v.meta,topGl:Object.entries(v.gl).sort((a,b)=>b[1].total-a[1].total).slice(0,5)}]))}));
 }catch(error){run.error=String(error);await captureBrowserFailure(browser,'cold-start-'+i+'-'+mode);throw error;}
 finally{save();await browser.close();}
}
console.log('Cold-start diagnostic PASS (not an optimization claim)');

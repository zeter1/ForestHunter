import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const env=process.env;
const hardware=env.FOREST_GPU_HARDWARE==='1',uncapped=env.FOREST_GPU_UNCAPPED==='1';
const passMs=Number(env.FOREST_GPU_PASS_MS||3000),cpuMs=Number(env.FOREST_GPU_CPU_MS||3000);
const stride=Number(env.FOREST_GPU_QUERY_STRIDE||(uncapped?4:1));assert.ok(Number.isInteger(stride)&&stride>=1);
assert.ok(['FOREST_GPU_STATIC_ABBA','FOREST_GPU_SKY_ABBA','FOREST_GPU_FLASH_ABBA','FOREST_GPU_FACTORIAL'].filter(k=>env[k]==='1').length<=1);
const independent=env.FOREST_GPU_INDEPENDENT_VARIANT||null;
assert.ok(independent===null||['baseline','min-one-light'].includes(independent));
assert.ok(!independent||env.FOREST_GPU_MIN_ONE_ABBA!=='1');
const minOne=!!independent||env.FOREST_GPU_MIN_ONE_ABBA==='1';
assert.ok(!minOne||!['FOREST_GPU_STATIC_ABBA','FOREST_GPU_SKY_ABBA','FOREST_GPU_FLASH_ABBA','FOREST_GPU_FACTORIAL'].some(k=>env[k]==='1'));
const variants=independent?[independent]:minOne?['baseline','min-one-light','min-one-light','baseline']:env.FOREST_GPU_FACTORIAL==='1'?['first+matrix-auto','last+matrix-auto','last+matrix-frozen','first+matrix-frozen','first+matrix-frozen','last+matrix-frozen','last+matrix-auto','first+matrix-auto']:env.FOREST_GPU_FLASH_ABBA==='1'?['flash-off','flash-on','flash-on','flash-off']:env.FOREST_GPU_SKY_ABBA==='1'?['first','last','last','first']:env.FOREST_GPU_STATIC_ABBA==='1'?['matrix-auto','matrix-frozen','matrix-frozen','matrix-auto']:['production'];
const width=Number(env.FOREST_GPU_WIDTH||1280),height=Number(env.FOREST_GPU_HEIGHT||720),dpr=Number(env.FOREST_GPU_DPR||1);
const duration=Number(env.FOREST_GPU_MS||15000),warmup=Number(env.FOREST_GPU_WARMUP_MS||2000),repeat=Number(env.FOREST_GPU_REPEAT||2),seed=Number(env.FOREST_GPU_SEED||123456789),level=Number(env.FOREST_GPU_LEVEL||0);
const qualities=(env.FOREST_GPU_QUALITIES||'low,medium,high,ultra').split(',');
const scenarios=(env.FOREST_GPU_SCENARIOS||'forest,rain-enemies-motion').split(',');
assert.ok(duration>=1000&&warmup>=0&&repeat>=1&&Number.isInteger(repeat));
assert.ok(qualities.every(q=>['low','medium','high','ultra'].includes(q)));
assert.ok(scenarios.every(s=>['forest','cloudy','rain-enemies-motion'].includes(s)||(minOne&&s==='forest-fx')));
const fxFrames=Number(env.FOREST_GPU_FX_FRAMES||120);assert.ok(Number.isInteger(fxFrames)&&fxFrames>=60&&fxFrames%60===0);
assert.ok([0,1,2].includes(level));
const fxWarmFrames=Number(env.FOREST_GPU_FX_WARM_FRAMES||fxFrames),fxColdFrames=independent?60:fxFrames;
assert.ok(Number.isInteger(fxWarmFrames)&&fxWarmFrames>=60&&fxWarmFrames%60===0);
assert.ok(!independent||repeat===1,'One variant, one sample per fixture in each independent process');
const out=env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const args=hardware?['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:
 ['--enable-webgl','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
if(uncapped)args.push('--disable-frame-rate-limit','--disable-gpu-vsync');
const browser=await chromium.launch({executablePath:env.CHROME_PATH||undefined,headless:true,args});
const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr}),page=await context.newPage();
const errors=[],shaderErrors=[];observePage(page,errors);
if(independent)page.on('crash',()=>errors.push('Chromium page crashed'));
page.on('console',m=>{if(m.type()==='error'&&/WebGL|GLSL|Shader Error/i.test(m.text()))shaderErrors.push(m.text());});
const report={schema:5,minOne,fxFrames,regressionGate:minOne?{gpuRelativePercent:5,cpuSubmitRelativePercent:5,cpuSubmitAbsoluteMs:.3,softwareFpsRelativePercent:5,decision:'Pilot only; repeatable breaches require investigation; no automatic acceptance. ABBA/BAAB block medians, no cherry-picking.'}:null,hardware,uncapped,stride,width,height,dpr,duration,warmup,repeat,seed,level,qualities,scenarios,variants,args,errors,shaderErrors,samples:[],method:'Actual runtime renderFrame calls; intervals between frame starts; CPU update is animate entry to renderFrame entry; CPU submit excludes timer-query API overhead. Separate whole-frame and per-render-pass GPU windows. Nearest-rank percentiles. Low FPS = 1000 / mean of slowest ceil(N*p) intervals. No screenshot/readback in timed windows. CPU-only window has no GPU queries; main pass includes shadow, separate shadow window is not additive. Frozen scripted fixture, not natural hunt. Min-one-light toggles the same sync function used by cold-start QA, baseline has an inactive conditional branch; both share one process/program cache. Forest-fx uses production FX calls and fixed 1/60 visual timestep with a reset scoped seed, 60-frame cycles (single flash, explosion, both, seven slots, idle), equal frame counts rather than equal elapsed time. Draw evidence is per render pass, outside timing; last-pass counters are not whole-frame counts. Cold switch can reuse programs; first hunt render captured separately. GPU resource counts/heap are not VRAM.'};
if(independent)Object.assign(report,{schema:8,independent,browserVersion:browser.version(),browserExecutable:env.CHROME_PATH||chromium.executablePath(),nodeVersion:process.version,fixtureClock:'zero-from-first-active-frame',fxWarmFrames,fxColdFrames,startedAt:new Date().toISOString(),method:'Independent fresh Chromium process, one fixed served variant; candidate initialized with one zero-intensity visible flash slot, baseline has no candidate code. Identical measurement wrappers. Weather/view/pickup animation timestep fixed at zero from first active frame, campfire animation frozen before setup, with expanded visual-state fingerprint. '+report.method.replace('Min-one-light toggles the same sync function used by cold-start QA, baseline has an inactive conditional branch; both share one process/program cache. ','').replace('Cold switch can reuse programs; first hunt render captured separately. ','First hunt render captured separately; later cold windows are first fixture/quality use in this process, not guaranteed uncached. ')});
const save=()=>writeFileSync(join(out,'gpu-performance-report.json'),JSON.stringify(report,null,2));
await installSafePointerLock(context,true);
await context.addInitScript(({seed:s,stride,fxFrames,independent})=>{window.__gpuQueryStride=stride;window.__gpuFxFrames=fxFrames;window.__gpuIndependent=independent;window.__gpuMinOne=independent==='min-one-light';Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};},{seed,stride,fxFrames,independent});
const hook=String.raw`
init();
const originalUpdate=environment.updateEnvironmentVisuals.bind(environment),originalRender=environment.renderFrame.bind(environment),originalPass=renderer.render.bind(renderer);
const originalAdaptive=updateAdaptivePerformance,originalCampfires=environment.updateCampfires.bind(environment),weather=environment.weather(),sky=scene.getObjectByName('forest-sky');
const originalShadow=renderer.shadowMap.render.bind(renderer.shadowMap),initialSkySource=sky.material.vertexShader,originalFXMethod=FX.update,originalFXUpdate=originalFXMethod.bind(FX);
const initialSceneAuto=window.__gpuStaticSceneAuto??scene.matrixAutoUpdate,staticNodes=window.__gpuStaticNodes||[];
const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),debug=gl.getExtension('WEBGL_debug_renderer_info');
if(window.__gpuIndependent)renderer.domElement.addEventListener('webglcontextlost',()=>console.error('WebGL context lost during independent QA'));
let measure=null,frameStart=0,fixtureEnemies=[],motion=false,motionStart=null,renderCount=0,firstHunt=null,fixtureFX=false,fxSeed=0,drawCapture=null;
const origin=new THREE.Vector3(0,CFG.playerHeight,0),base=new THREE.Quaternion(),axis=new THREE.Vector3(0,1,0),yaw=new THREE.Quaternion();
function stats(a,frame=false){
 const s=[...a].sort((a,b)=>a-b),n=s.length;
 const p=x=>n?s[Math.max(0,Math.ceil(n*x)-1)]:null;
 const low=x=>n?1000/(s.slice(-Math.ceil(n*x)).reduce((a,b)=>a+b,0)/Math.ceil(n*x)):null;
 const result={n,mean:n?s.reduce((a,b)=>a+b,0)/n:null,p50:p(.5),p90:p(.9),p95:p(.95),p99:p(.99),max:p(1)};
 if(frame)Object.assign(result,{low1Fps:low(.01),low01Fps:low(.001),over:[16.67,33.33,50].map(ms=>({ms,count:s.filter(x=>x>ms).length,ratio:n?s.filter(x=>x>ms).length/n:null}))});return result;
}
function discard(m){
 m.discarded+=m.pending.length;for(const x of m.pending)gl.deleteQuery(x.query);m.pending.length=0;
}
function poll(m){
 if(!ext||m.mode==='none')return;
 if(gl.getParameter(ext.GPU_DISJOINT_EXT)){m.disjoint++;discard(m);return;}
 while(m.pending.length){
  const x=m.pending[0];if(!gl.getQueryParameter(x.query,gl.QUERY_RESULT_AVAILABLE))break;
  const ms=gl.getQueryParameter(x.query,gl.QUERY_RESULT)/1e6;
  gl.deleteQuery(x.query);m.pending.shift();
  if(Number.isFinite(ms)&&ms>0)(m.gpu[x.label]??=[]).push(ms);else m.discarded++;
 }
}
function begin(m,label){
 if(!ext||m.mode==='none')return null;
 if(m.frames%window.__gpuQueryStride!==0){m.notScheduled++;return null;}
 if(m.pending.length>=48){m.skipped++;return null;}
 if(gl.getParameter(ext.GPU_DISJOINT_EXT)){m.disjoint++;discard(m);m.skipped++;return null;}
 const query=gl.createQuery();if(!query){m.skipped++;return null;}
 gl.beginQuery(ext.TIME_ELAPSED_EXT,query);m.issued++;return {query,label};
}
function end(m,x){if(x){gl.endQuery(ext.TIME_ELAPSED_EXT);m.pending.push(x);}}
renderer.render=(...args)=>{
 if(drawCapture){const r=originalPass(...args);drawCapture.push({label:args[0]===scene?'main':renderer.getRenderTarget()?'scatter':'composite',...renderer.info.render});return r;}
 const m=measure;if(!m||m.mode!=='passes')return originalPass(...args);
 const x=begin(m,args[0]===scene?'main':renderer.getRenderTarget()?'scatter':'composite');
 try{return originalPass(...args);}finally{end(m,x);}
};
renderer.shadowMap.render=(...args)=>{
 const m=measure;if(!m||m.mode!=='shadow'||!renderer.shadowMap.enabled||!args[0]?.length)return originalShadow(...args);
 const x=begin(m,'shadow');try{return originalShadow(...args);}finally{end(m,x);}
};
environment.renderFrame=(...args)=>{
 renderCount++;
 const m=measure;if(!m){if(gameStarted&&!gamePaused&&!firstHunt){const t=performance.now(),update=t-frameStart;try{return originalRender(...args);}finally{firstHunt={updateMs:update,submitMs:performance.now()-t};}}return originalRender(...args);}
 const now=performance.now();if(m.last!==null)m.intervals.push(now-m.last);m.last=now;if(m.first===null){m.first=now;m.firstFrameAt=performance.timeOrigin+now;}
 m.update.push(Math.max(0,now-frameStart));poll(m);
 const x=m.mode==='whole'?begin(m,'frame'):null,t=performance.now();
 try{return originalRender(...args);}finally{
  m.submit.push(performance.now()-t);end(m,x);m.frames++;
  if(fixtureFX?m.frames>=m.fxFrameLimit:now-m.first>=m.duration){measure=null;m.elapsed=now-m.first;m.endedAt=Date.now();m.lastFrameAt=performance.timeOrigin+now;m.resolve(m);}
 }
};
function snapshot(){return {quality:SETTINGS.quality,adaptive:PERF.adaptiveLevel,viewport:[innerWidth,innerHeight],cameraAspect:camera.aspect,ratio:renderer.getPixelRatio(),buffer:[renderer.domElement.width,renderer.domElement.height],
 volume:environment.volumetric().snapshot(),memory:{...renderer.info.memory},programs:renderer.info.programs.length,heap:performance.memory?.usedJSHeapSize??null,renderCount,lastFps:PERF.lastFps,vegetation:environment.vegetationSnapshot(),drawLastPass:{...renderer.info.render},reservedFlash:{visible:FX.flashPool[0].light.visible,active:FX.flashPool[0].active,intensity:FX.flashPool[0].light.intensity}};}
function fxStep(step){
 const phase=step%60,rng=Math.random;Math.random=()=>{fxSeed=(Math.imul(fxSeed,1664525)+1013904223)>>>0;return fxSeed/4294967296;};
 const point=(x,y,z)=>new THREE.Vector3(x,y,-z).applyQuaternion(camera.quaternion).add(origin);
 try{
  if(phase===0||phase===24)FX.flash(point(.15,-.1,2));
  if(phase===12||phase===24)FX.explosion(point(0,-.3,5));
  if(phase===36){for(let i=0;i<4;i++)FX.flash(point((i-1.5)*.8,-.1,2+i*.5));for(let i=0;i<3;i++)FX.explosion(point((i-1)*1.5,-.3,5+i));}
  originalFXUpdate(1/60);
 }finally{Math.random=rng;}
}
function scriptedFX(dt){
 if(!measure)return originalFXUpdate(dt);
 fxStep(measure.frames);
 const flash=FX.flashPool,explosion=FX.explosionLightPool,all=[...flash,...explosion],f=flash.filter(x=>x.active).length,e=explosion.filter(x=>x.active).length;
 for(const x of all){const expected=x.active||(window.__gpuMinOne&&f+e===0&&x===flash[0]);if(x.light.visible!==!!expected||(!x.active&&x.light.intensity!==0))measure.fxViolations++;}
 measure.fxStates.push({f,e,lights:all.map(x=>[x.active,x.light.intensity,x.life,...x.light.position.toArray()]),particles:FX.pool.filter(x=>x.active).length,muzzle:FX.muzzleMeshPool.filter(x=>x.active).length});
}
function canonical(){if(fixtureFX){originalFXUpdate(2);for(const x of [...FX.flashPool,...FX.explosionLightPool]){if(x.active||x.light.intensity!==0)throw Error("FX fixture reset failed");x.life=0;x.light.position.set(0,0,0);}fxSeed=0x789abcde;}motion=false;motionStart=null;playerObj.position.copy(origin);camera.quaternion.copy(base);originalUpdate(0);}
function matrixMode(mode){if(!staticNodes.length)throw new Error('Static fixture roots missing');const freeze=mode==='matrix-frozen';if(freeze&&initialSceneAuto)scene.updateMatrix();scene.matrixAutoUpdate=freeze?false:initialSceneAuto;for(const {o,auto} of staticNodes){if(freeze&&auto)o.updateMatrix();o.matrixAutoUpdate=freeze?false:auto;}scene.updateMatrixWorld(true);}
function skyMode(mode){if(mode.includes('+')){for(const part of mode.split('+'))skyMode(part);return;}if(mode==='production')return;if(mode==='baseline'||mode==='min-one-light'){if(window.__gpuIndependent){if(mode!==window.__gpuIndependent)throw Error('Independent variant switch forbidden');return;}window.__gpuMinOne=mode==='min-one-light';if(window.__gpuMinOne)FX._syncLightSlots();else FX.flashPool[0].light.visible=FX.flashPool[0].active;return;}if(mode.startsWith('flash-')){const f=FX.flashPool[0];if(f.active||f.light.intensity!==0)throw new Error('Flash fixture must be inactive');f.light.visible=mode==='flash-on';return;}if(mode.startsWith('matrix-'))return matrixMode(mode);const first=initialSkySource.replace('gl_Position.z=gl_Position.w;',''),token='gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);';if(!first.includes(token))throw new Error('Sky vertex marker changed');const source=mode==='last'?first.replace(token,token+'gl_Position.z=gl_Position.w;'):first;if(source!==sky.material.vertexShader){sky.material.vertexShader=source;sky.material.needsUpdate=true;}sky.renderOrder=mode==='last'?10000:-100;}
function view(){const d=sky.material.uniforms.sunDir.value.clone();d.y-=.12;d.normalize();camera.lookAt(playerObj.position.clone().addScaledVector(d,100));base.copy(camera.quaternion);}
function resetEnemies(){for(const b of [...boars]){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}boars=[];_boarMeshes=[];fixtureEnemies=[];}
function enemies(){for(const [i,type] of ['normal','runner','armored','rabid','boss'].entries()){
 const d=sky.material.uniforms.sunDir.value.clone();d.y=0;d.normalize();const side=new THREE.Vector3(-d.z,0,d.x);
 const pos=origin.clone().addScaledVector(d,9+i*1.1).addScaledVector(side,(i-2)*2.8);pos.y=0;
 const b=new Boar(pos,1,type==='boss',type==='boss'?null:type);b.update=()=>{};boars.push(b);fixtureEnemies.push(b);
 }}
window.__gpuQA={
 ready:()=>!FX.preparation||(FX.preparation.done&&!renderer.info.programs.some(p=>p.forestFinish)),
 setup:()=>{resetEnemies();spawnTimer=-1e9;contract=null;P.damageGrace=1e6;updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
  shops[0].defense.dispose();nextShopTrailAt=Infinity;
 environment.updateCampfires=()=>{};for(const p of pickups){if(window.__gpuIndependent)p.update(0);p.update=()=>{};}
 environment.updateEnvironmentVisuals=()=>{const t=performance.now();if(motion){motionStart??=t;const angle=(t-motionStart)*2*Math.PI/4000;playerObj.position.copy(origin);playerObj.position.x+=4*Math.sin(angle);playerObj.position.z+=4*(1-Math.cos(angle));camera.quaternion.copy(base).multiply(yaw.setFromAxisAngle(axis,.24*Math.sin(angle)));}originalUpdate(0);if(measure)measure.envUpdate.push(performance.now()-t);};
 return {renderer:gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION),timerQuery:!!ext,three:THREE.REVISION,firstHunt};},
 scenario:s=>{if(fixtureFX)originalFXUpdate(2);fixtureFX=s==='forest-fx';FX.update=fixtureFX?scriptedFX:originalFXMethod;motion=false;resetEnemies();playerObj.position.copy(origin);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);weather.setTarget(s==='forest'||s==='forest-fx'?'clear':s==='cloudy'?'cloudy':'rain',0);view();if(s==='rain-enemies-motion'){enemies();const p=fixtureEnemies[2].mesh.position;camera.lookAt(p.x,1,p.z);base.copy(camera.quaternion);}originalUpdate(0);},
 budget:(q,l)=>{const t=performance.now();PERF.adaptiveLevel=l;setQuality(q,false);originalUpdate(0);for(const b of fixtureEnemies)b.visual.setLod(b.mesh.position.distanceTo(playerObj.position),q,l);return {switchMs:performance.now()-t,...snapshot()};},
 canonical,skyMode,
 staticState:()=>{const cf=scene.getObjectByName('forest-prop-campfire'),flame=cf.userData.flame,ground=scene.getObjectByName('forest-ground');const scale=flame.scale.clone(),rotation=flame.rotation.clone(),intensity=cf.userData.fireLight.intensity;scene.updateMatrixWorld(true);const before=flame.matrixWorld.toArray(),fixed=cf.matrixWorld.toArray();originalCampfires(.71);scene.updateMatrixWorld();const changed=before.some((v,i)=>v!==flame.matrixWorld.elements[i]),fixedUnchanged=fixed.every((v,i)=>v===cf.matrixWorld.elements[i]);flame.scale.copy(scale);flame.rotation.copy(rotation);cf.userData.fireLight.intensity=intensity;scene.updateMatrixWorld(true);return {sceneAuto:scene.matrixAutoUpdate,groundAuto:ground.matrixAutoUpdate,campfireAuto:cf.matrixAutoUpdate,flameAuto:flame.matrixAutoUpdate,flameChanged:changed,campfireFixed:fixedUnchanged};},
 matrixCost:()=>{const times=[];for(let b=0;b<12;b++){const t=performance.now();for(let i=0;i<100;i++)scene.updateMatrixWorld();times.push((performance.now()-t)/100);}return {nodes:staticNodes.length,stats:stats(times),raw:times};},
 fingerprint:()=>({trees:_treeColliders.map(t=>[t.x,t.z]),props:_propMeshes.map(m=>m.getWorldPosition(new THREE.Vector3()).toArray()),structures:structureBoxes.map(b=>[b.x,b.z,b.r,b.h]),enemies:fixtureEnemies.map(b=>b.mesh.position.toArray()),player:playerObj.position.toArray(),camera:camera.quaternion.toArray(),weather:weather.snapshot().target,...(window.__gpuIndependent?{visualClock:((w)=>[w.elapsed,w.advection,w.wetness])(weather.snapshot()),campfires:scene.children.filter(o=>o.userData.fireLight&&o.userData.flame).map(o=>[o.userData.fireLight.intensity,...o.userData.flame.scale.toArray(),...o.userData.flame.quaternion.toArray()]),pickups:pickups.map(p=>[p.type,p.sub,p.age,p.bobT,...p.mesh.position.toArray(),...p.mesh.quaternion.toArray()])}:{})}),
 evidence:()=>{canonical();window.__gpuQA.budget(SETTINGS.quality,PERF.adaptiveLevel);if(fixtureFX)fxStep(36);drawCapture=[];try{originalRender(camera);return {png:renderer.domElement.toDataURL('image/png').split(',')[1],drawPasses:drawCapture};}finally{drawCapture=null;}},
 syncProbe:()=>{
   if(!window.__gpuIndependent||!window.__gpuMinOne||!fixtureFX)throw Error('Independent candidate FX fixture required');
   const result=[],calls=100000;
   const state=()=>[...FX.flashPool,...FX.explosionLightPool].map(x=>[x.active,x.life,x.light.visible,x.light.intensity,...x.light.position.toArray()]);
   for(const phase of [0,12,24,36,59]){
    canonical();for(let i=0;i<=phase;i++)fxStep(i);
    const before=JSON.stringify(state()),raw=[];
    for(let i=0;i<10000;i++)FX._syncLightSlots();
    for(let b=0;b<8;b++){const t=performance.now();for(let i=0;i<calls;i++)FX._syncLightSlots();raw.push((performance.now()-t)/calls);}
    if(before!==JSON.stringify(state()))throw Error('Repeated sync changed settled light state');
    result.push({phase,activeFlash:FX.flashPool.filter(x=>x.active).length,activeExplosion:FX.explosionLightPool.filter(x=>x.active).length,callsPerBatch:calls,rawMsPerCall:raw,stats:stats(raw)});
   }
   canonical();return {method:'Isolated JIT-warmed repeated calls on actual FX slots, outside measured rendering windows. Not frame cost, not GC/driver/renderer attribution.',result};
  },
  lodCost:()=>{const times=[];canonical();for(let i=0;i<80;i++){playerObj.position.set(12*Math.sin(i*.27),CFG.playerHeight,12*Math.cos(i*.27));const t=performance.now();originalUpdate(0);times.push(performance.now()-t);}canonical();return {stats:stats(times),raw:times};},
 cold:async(q,l,variant,frames)=>{let budget;const sample=await window.__gpuQA.bench(1000,'whole',false,()=>{skyMode(variant);budget=window.__gpuQA.budget(q,l);},frames);return {budget,sample};},
 bench:async(ms,mode,moving,change=null,fxFrameLimit=window.__gpuFxFrames)=>{
  canonical();motion=!!moving;
  const m=await new Promise(resolve=>{measure={duration:ms,fxFrameLimit,startedAt:Date.now(),mode,resolve,first:null,last:null,elapsed:0,frames:0,intervals:[],update:[],submit:[],envUpdate:[],pending:[],gpu:{},issued:0,notScheduled:0,skipped:0,discarded:0,disjoint:0,fxStates:[],fxViolations:0};if(change)change();});
  motion=false;const deadline=performance.now()+3000;
  while(m.pending.length&&performance.now()<deadline){await new Promise(requestAnimationFrame);poll(m);}
  discard(m);
  return {mode,startedAt:m.startedAt,endedAt:m.endedAt,firstFrameAt:m.firstFrameAt,lastFrameAt:m.lastFrameAt,elapsed:m.elapsed,frames:m.frames,fps:1000*m.intervals.length/m.elapsed,frame:stats(m.intervals,true),update:stats(m.update),submit:stats(m.submit),envUpdate:stats(m.envUpdate),first:{updateMs:m.update[0],submitMs:m.submit[0],frameIntervalMs:m.intervals[0]??null},
   fxViolations:m.fxViolations,fxStates:m.fxStates,raw:{intervals:m.intervals,update:m.update,submit:m.submit,envUpdate:m.envUpdate,gpu:m.gpu},
   gpu:Object.fromEntries(Object.entries(m.gpu).map(([k,v])=>[k,stats(v)])),query:{issued:m.issued,notScheduled:m.notScheduled,skipped:m.skipped,discarded:m.discarded,disjoint:m.disjoint,valid:Object.values(m.gpu).reduce((n,a)=>n+a.length,0)},...snapshot()};
 },
 snapshot,// Independent wall-time oracle: 2s sampling, 12s recovery per level.
 adaptive:()=>{
  const prime=()=>{setQuality('ultra',true);originalAdaptive(1/60);};
  const step=(n,dt)=>{for(let i=0;i<n;i++)originalAdaptive(dt);return PERF.adaptiveLevel;};
  prime();
  const moderate=[step(59,1/30),step(1,1/30),step(59,1/30),step(1,1/30)];
  prime();
  const severe=[step(9,.2),step(1,.2),step(9,.2),step(1,.2)];
  const recovery=[step(719,1/60),step(1,1/60),step(719,1/60),step(1,1/60)];
  return {moderate,severe,recovery,quality:SETTINGS.quality};
 },
 realAdaptive:()=>{setQuality('ultra',true);updateAdaptivePerformance=originalAdaptive;},pause:()=>setPaused(true)
};
}`;
const call=(method,...args)=>page.evaluate(([method,args])=>window.__gpuQA[method](...args),[method,args]);
try{
 if(env.FOREST_GPU_STATIC_ABBA==='1'||env.FOREST_GPU_FACTORIAL==='1')await page.route('**/src/game/environment.js',async route=>{const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');const start='function createWorld(){',end='upgradeSurfaceMaterials();';assert.ok(source.includes(start)&&source.includes(end));await route.fulfill({response,body:source.replace(start,start+'const qaWorldStart=scene.children.length;').replace(end,'upgradeSurfaceMaterials();window.__gpuStaticSceneAuto=scene.matrixAutoUpdate;window.__gpuStaticNodes=[];for(const root of scene.children.slice(qaWorldStart))root.traverse(o=>{if(o!==root.userData.flame)window.__gpuStaticNodes.push({o,auto:o.matrixAutoUpdate});});')});});
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
  assert.ok(source.includes('init();\n}'));assert.ok(source.includes('function animate(){'));
  let body=source;
  const patchOnce=(a,b)=>{assert.equal(body.split(a).length,2,'runtime marker: '+a);body=body.replace(a,()=>b);};
  if(independent){
   patchOnce('updateViewMotion(dt);','updateViewMotion(0);');
   patchOnce('environment.updateEnvironmentVisuals(dt);','environment.updateEnvironmentVisuals(0);');
   patchOnce('p.update(dt);','p.update(0);');
   patchOnce('if(_frameN%2===0)environment.updateCampfires(performance.now()*0.003);','/* independent QA: freeze initial campfire animation */');
  }
  if(minOne&&independent!=='baseline'){
    const once=(a,b)=>{assert.equal(body.split(a).length,2,'runtime marker: '+a);body=body.replace(a,()=>b);};
   if(independent)once('const L=new THREE.PointLight(0xffaa44,0,12);\n      L.visible=false;scene.add(L);','const L=new THREE.PointLight(0xffaa44,0,12);\n      L.visible=i===0;scene.add(L);');
    const sync=independent?'this._syncLightSlots();':'if(window.__gpuMinOne)this._syncLightSlots();';
    once('  _get(){return this.pool.find(p=>!p.active)||null;},','  _syncLightSlots(){const first=this.flashPool[0];first.light.visible=first.active||(!this.flashPool.some(f=>f.active)&&!this.explosionLightPool.some(f=>f.active));},\n  _get(){return this.pool.find(p=>!p.active)||null;},');
   once('f.active=true; f.life=0.065;','f.active=true; f.life=0.065;'+sync);
   once('f.active=true; f.life=0.18;','f.active=true; f.life=0.18;'+sync);
   once('    for(const f of this.muzzleMeshPool){','    '+sync+'\n    for(const f of this.muzzleMeshPool){');
  }
  const served=body.replace('function animate(){','function animate(){ if(typeof window.__gpuQA!== "undefined")frameStart=performance.now();').replace('init();\n}',hook);
  if(independent)report.runtimeHashes={source:createHash('sha256').update(source).digest('hex'),served:createHash('sha256').update(served).digest('hex'),candidateCode:served.includes('_syncLightSlots(){')};
  await route.fulfill({response,body:served});
 });
 const bootStart=Date.now();
 await page.goto(env.FOREST_URL||'http://127.0.0.1:8765/');await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 report.bootMs=Date.now()-bootStart;
 const huntStart=Date.now();await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await page.waitForFunction(()=>window.__gpuQA.snapshot().renderCount>0);
 report.huntMs=Date.now()-huntStart;report.gpu=await call('setup');console.log('Backend',JSON.stringify(report.gpu));save();
 if(hardware)assert.ok(!/swiftshader|software|llvmpipe|basic render/i.test(report.gpu.renderer)&&/NVIDIA|AMD|Intel|Radeon|GeForce/i.test(report.gpu.renderer),'Physical GPU required');
 else assert.match(report.gpu.renderer,/swiftshader/i);
 assert.equal(report.gpu.three,'128');if(independent){assert.equal(report.gpu.timerQuery,true);assert.match(report.gpu.webgl,/WebGL 2/i);assert.match(report.gpu.renderer,/Direct3D11|D3D11/i);assert.equal(report.runtimeHashes.candidateCode,independent==='min-one-light');report.initial=await call('snapshot');assert.deepEqual(report.initial.reservedFlash,{visible:independent==='min-one-light',active:false,intensity:0});}report.sceneFingerprints={};
 report.fxFingerprints={};
 for(const scenario of scenarios){
  await call('scenario',scenario);
  report.sceneFingerprints[scenario]=createHash('sha256').update(JSON.stringify(await call('fingerprint'))).digest('hex');
  for(let i=0;i<repeat;i++)for(const q of i%2?[...qualities].reverse():qualities)for(let vi=0;vi<variants.length;vi++){
   const variant=(minOne&&i%2?[...variants].map(v=>v==='baseline'?'min-one-light':'baseline'):variants)[vi],moving=scenario==='rain-enemies-motion';
   const {budget,sample:cold}=await call('cold',q,level,variant,fxColdFrames);
   const warm=warmup?await call('bench',warmup,'none',moving,null,fxWarmFrames):null;
   const whole=await call('bench',duration,'whole',moving);
   const cpu=cpuMs?await call('bench',cpuMs,'none',moving):null;
   const passes=passMs?await call('bench',passMs,'passes',moving):null;
   const shadow=passMs&&['high','ultra'].includes(q)&&level===0&&env.FOREST_GPU_SHADOW==='1'?await call('bench',passMs,'shadow',moving):null;
   const lod=env.FOREST_GPU_LOD_COST==='1'?await call('lodCost'):null;
   const matrix=env.FOREST_GPU_STATIC_ABBA==='1'?await call('matrixCost'):null;
   for(const s of [cold,whole,cpu,passes,shadow].filter(Boolean)){assert.equal(s.frames,s.frame.n+1);assert.equal(s.query.issued,s.query.valid+s.query.discarded);assert.equal(s.quality,q);assert.equal(s.adaptive,level);if(minOne&&scenario!=='forest-fx')assert.deepEqual(s.reservedFlash,{visible:variant==='min-one-light',active:false,intensity:0});if(scenario==='forest-fx'){assert.equal(s.fxViolations,0);assert.equal(s.fxStates.length,s===cold?fxColdFrames:fxFrames);assert.ok(s.fxStates.some(x=>x.f===4&&x.e===3),'seven active slots');assert.ok(s.fxStates.some(x=>x.f===0&&x.e===0),'idle phase');const signature=createHash('sha256').update(JSON.stringify(s.fxStates)).digest('hex'),key=scenario+'-'+q+(independent&&s===cold?'-cold':'');report.fxFingerprints[key]??=signature;assert.equal(signature,report.fxFingerprints[key],'matched deterministic FX states');}if(variant.startsWith('flash-'))assert.deepEqual(s.reservedFlash,{visible:variant==='flash-on',active:false,intensity:0});}
   const fingerprint=createHash('sha256').update(JSON.stringify(await call('fingerprint'))).digest('hex');if(minOne&&!moving)assert.equal(fingerprint,report.sceneFingerprints[scenario],'matched scene fingerprint');
   report.samples.push({scenario,q,repeat:i,variant,variantIndex:vi,fingerprint,budget,cold,warm:independent?warm:undefined,whole,cpu,passes,shadow,lod,matrix});save();
   console.log(JSON.stringify({scenario,q,repeat:i,variant,variantIndex:vi,fps:whole.fps,gpuP50:whole.gpu.frame?.p50,gpuP95:whole.gpu.frame?.p95,submitP50:(cpu||whole).submit.p50,updateP95:(cpu||whole).update.p95,query:whole.query,passes:Object.fromEntries(Object.entries(passes?.gpu||{}).map(([k,v])=>[k,v.p50])),shadow:shadow?.gpu.shadow?.p50,lodP50:lod?.stats.p50,matrixP50:matrix?.stats.p50,staticNodes:matrix?.nodes}));
   if(i===0&&(env.FOREST_GPU_FACTORIAL==='1'?vi<4:vi===0||vi===1)){const name=scenario+'-'+q+'-'+variant,{png,drawPasses}=await call('evidence');assert.ok(png.length>100);report.samples.at(-1).drawEvidence=drawPasses;save();writeFileSync(join(out,name+'-canvas.png'),Buffer.from(png,'base64'));await page.screenshot({path:join(out,name+'.png')});}
  }
 }
 if(independent==='min-one-light'&&env.FOREST_GPU_SYNC_PROBE==='1'){await call('scenario','forest-fx');report.syncProbe=await call('syncProbe');save();}
 report.staticState=await call('staticState');assert.ok(report.staticState.flameAuto&&report.staticState.flameChanged&&report.staticState.campfireFixed);
 if(env.FOREST_GPU_EXPECT_STATIC==='1')assert.ok(!report.staticState.sceneAuto&&!report.staticState.groundAuto&&!report.staticState.campfireAuto);
 if(minOne){await call('scenario','forest');if(!independent)await call('skyMode','baseline');}
 if(!independent&&variants.length===1){const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await call('canonical');for(let i=0;i<2;i++)for(const q of ['low','medium','high','ultra']){await call('budget',q,0);await settle();}await page.waitForFunction(()=>window.__gpuQA.ready());const warm=await call('snapshot');for(let i=0;i<2;i++)for(const q of ['low','medium','high','ultra']){await call('budget',q,0);await settle();}await page.waitForFunction(()=>window.__gpuQA.ready());const end=await call('snapshot');report.resources={warm,end};assert.deepEqual(end.memory,warm.memory);assert.equal(end.programs,warm.programs);}
 report.adaptive=await call('adaptive');assert.deepEqual(report.adaptive,{moderate:[0,0,0,1],severe:[0,1,1,2],recovery:[2,1,1,0],quality:'ultra'});
 if(env.FOREST_GPU_ADAPTIVE_STRESS==='1'){await call('realAdaptive');const start=await call('snapshot');await page.waitForTimeout(13000);const end=await call('snapshot');report.realAdaptive={start,end};assert.equal(end.quality,'ultra');}
 await call('pause');await page.waitForTimeout(300);const paused=await call('snapshot');await page.waitForTimeout(400);assert.equal((await call('snapshot')).renderCount,paused.renderCount);report.pausedRenders=0;
 const target={width:Math.max(640,width-128),height:Math.max(360,height-(independent?128:72))},resizeStart=Date.now();report.resizeBefore=await call('snapshot');report.resizeRequested=target;
 await page.setViewportSize(target);
 try{await page.waitForFunction(({width,height})=>{const s=window.__gpuQA.snapshot();return s.viewport[0]===width&&s.viewport[1]===height&&s.buffer[0]===Math.floor(width*s.ratio)&&s.buffer[1]===Math.floor(height*s.ratio)&&Math.abs(s.cameraAspect-width/height)<1e-9;},target,{timeout:10000});}finally{report.resize=await call('snapshot');report.resizeElapsedMs=Date.now()-resizeStart;}
 const resized=report.resize;assert.deepEqual(resized.viewport,[target.width,target.height]);assert.equal(resized.buffer[0],Math.floor(target.width*resized.ratio));assert.equal(resized.buffer[1],Math.floor(target.height*resized.ratio));assert.ok(Math.abs(resized.cameraAspect-target.width/target.height)<1e-9);
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);console.log('GPU performance QA functional PASS');
}catch(error){report.error=String(error);await captureBrowserFailure(browser,'gpu-performance');throw error;}
finally{report.finishedAt=new Date().toISOString();save();try{await context.close();}finally{await browser.close();}}

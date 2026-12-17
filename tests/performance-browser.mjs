import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const baseline=process.env.FOREST_PERF_BASELINE==='1';
const hardware=process.env.FOREST_PERF_HARDWARE==='1';
const args=hardware?['--enable-webgl','--use-angle=d3d11','--disable-software-rasterizer','--ignore-gpu-blocklist']:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
const page=await context.newPage(),errors=[],warnings=[];
observePage(page,errors);page.on('console',m=>{if(m.type()==='warning')warnings.push(m.text());});
await context.addInitScript(()=>{
  let seed=123456789;
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  let locked=null;
  Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>locked});
  const change=()=>queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')));
  Element.prototype.requestPointerLock=function(){locked=this;change();return Promise.resolve();};
  document.exitPointerLock=()=>{locked=null;change();};
});
const marker='init();\n}';
const hook=String.raw`
init();
const perfProbe={renders:0,frames:[],submit:[],drawCalls:[],triangles:[],passes:[],memory:null,collect:false,startAt:0};
// Pin quality during A/B measurement; production adaptation is tested separately.
const originalAdapt=updateAdaptivePerformance;updateAdaptivePerformance=()=>{};
const frameOwner=typeof environment==='object'&&typeof environment?.renderFrame==='function'?environment:null;
const renderOwner=frameOwner||renderer;
const renderMethod=frameOwner?'renderFrame':'render';
const originalRender=renderOwner[renderMethod].bind(renderOwner);
renderOwner[renderMethod]=(...args)=>{
  const t=performance.now();originalRender(...args);
  perfProbe.renders++;
  if(perfProbe.collect){perfProbe.submit.push(performance.now()-t);const stats=frameOwner?.volumetric?.().snapshot()||renderer.info.render;perfProbe.drawCalls.push(stats.calls);perfProbe.triangles.push(stats.triangles);perfProbe.passes.push(stats.passes??1);perfProbe.memory={...renderer.info.memory};perfProbe.programs=renderer.info.programs.length;}
};
let lastProbe=performance.now();
function probe(t){if(perfProbe.collect)perfProbe.frames.push(t-lastProbe);lastProbe=t;requestAnimationFrame(probe);}
requestAnimationFrame(probe);
window.__perfQA={
 setup:()=>{
   // A controlled stationary scene: identical seeded world, no combat input.
   for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
   boars=[];_boarMeshes=[];spawnTimer=-1e9;
   playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.y=Math.PI;camera.rotation.set(0,0,0);
   P.damageGrace=1e6;
   // Fixed scene with actual enemy meshes, placed outside AI simulation range.
   for(let i=0;i<3;i++){const b=new Boar(new THREE.Vector3(-150+i*5,0,-150),1,false,'normal');boars.push(b);}
   updateHUD();
 },
 inspectGround:()=>{
   scene.updateMatrixWorld(true);
   const rc=new THREE.Raycaster();
   return [-.8,-.4,-.1].map(y=>{
     rc.setFromCamera(new THREE.Vector2(0,y),camera);
     const objects=[];scene.traverseVisible(o=>{if(o.isMesh&&!o.userData.boar)objects.push(o);});
     return {y,hits:rc.intersectObjects(objects,false).slice(0,4).map(h=>({distance:h.distance,point:h.point.toArray(),geometry:h.object.geometry.type,material:h.object.material.type,map:!!h.object.material.map,position:h.object.position.toArray(),instanceId:h.instanceId,color:h.object.material.color?.getHexString()}))};
   });
 },
 quality:value=>setQuality(value,true),
 begin:()=>{perfProbe.frames=[];perfProbe.submit=[];perfProbe.drawCalls=[];perfProbe.triangles=[];perfProbe.passes=[];perfProbe.memory=null;perfProbe.programs=null;perfProbe.renders=0;perfProbe.startAt=performance.now();lastProbe=perfProbe.startAt;perfProbe.collect=true;},
 finish:()=>{perfProbe.collect=false;return {...perfProbe,elapsedMs:performance.now()-perfProbe.startAt,adaptiveLevel:PERF.adaptiveLevel,reportedFps:PERF.lastFps,ratio:renderer.getPixelRatio(),heap:performance.memory?.usedJSHeapSize??null};},
 pause:()=>setPaused(true),
 resume:()=>setPaused(false,true),
 snapshot:()=>({score:P.score,kills:P.kills,hp:P.hp,ammo:P.weapons[P.curWeapon].curAmmo,runSeconds,paused:gamePaused,level:P.level}),
 resize:()=>({width:renderer.domElement.width,height:renderer.domElement.height}),
 directLights:()=>scene.children.filter(o=>o.isPointLight&&o.visible).map(o=>({name:o.name,intensity:o.intensity})),
 lights:()=>scene.children.filter(o=>o.isPointLight&&o.visible&&o.intensity>0).length,
 allLights:()=>{let visible=0,lit=0;scene.traverseVisible(o=>{if(o.isPointLight){visible++;if(o.intensity>0)lit++;}});return {visible,lit};},
 flash:()=>{FX.flash(playerObj.position);FX.explosion(playerObj.position);return {visible:scene.children.filter(o=>o.isPointLight&&o.visible).length,lit:scene.children.filter(o=>o.isPointLight&&o.visible&&o.intensity>0).length};},
 rendererInfo:()=>{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER);},
 probeAdapt:()=>{setQuality('high',true);for(let i=0;i<11;i++)originalAdapt(.2);const first={fps:PERF.lastFps,level:PERF.adaptiveLevel};for(let i=0;i<10;i++)originalAdapt(.2);return {...first,secondLevel:PERF.adaptiveLevel};},
 death:()=>{P.damageGrace=0;playerTakeDmg(P.hp+1,playerObj.position.clone());},
};
}`;
const percentile=(v,p)=>{const a=[...v].sort((a,b)=>a-b);return a.length?Number(a[Math.min(a.length-1,Math.floor((a.length-1)*p))].toFixed(2)):null;};
const summarize=(raw,elapsed)=>({elapsedMs:Math.round(elapsed),frames:raw.frames.length,renders:raw.renders,fps:Number((raw.frames.length*1000/elapsed).toFixed(2)),frameP50:percentile(raw.frames,.5),frameP95:percentile(raw.frames,.95),submitP50:percentile(raw.submit,.5),submitP95:percentile(raw.submit,.95),drawCallsP50:percentile(raw.drawCalls,.5),trianglesP50:percentile(raw.triangles,.5),renderPassesP50:percentile(raw.passes,.5),memory:raw.memory,programs:raw.programs,heap:raw.heap,ratio:raw.ratio,adaptiveLevel:raw.adaptiveLevel,reportedFps:raw.reportedFps});
async function sample(ms=1800){
  await page.evaluate(()=>window.__perfQA.begin());
  await page.waitForTimeout(ms);
  const raw=await page.evaluate(()=>window.__perfQA.finish());
  return summarize(raw,raw.elapsedMs);
}
const result={baseline,hardware,chromium:browser.version(),viewport:'1280x720',seed:123456789,renderer:null,samples:{}};
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
  assert.ok(source.includes(marker));
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 await page.evaluate(()=>window.__perfQA.setup());
 result.renderer=await page.evaluate(()=>window.__perfQA.rendererInfo());
 if(hardware)assert.ok(/ANGLE.*(?:D3D11|Direct3D11)/i.test(result.renderer)&&!/swiftshader|software|basic render|llvmpipe/i.test(result.renderer),result.renderer);
 await page.waitForTimeout(300);
 result.groundRay=await page.evaluate(()=>window.__perfQA.inspectGround());console.log('Ground rays',JSON.stringify(result.groundRay));
 for(const quality of ['low','medium','high']){
   await page.evaluate(q=>window.__perfQA.quality(q),quality);
   await page.waitForTimeout(500);
   result.samples[quality]=await sample();
   result.samples[quality+'Repeat']=await sample();
   await page.screenshot({path:join(out,quality+'.png')});
   console.log(quality,JSON.stringify(result.samples[quality]),'repeat',JSON.stringify(result.samples[quality+'Repeat']));
 }
 result.directLightStates=await page.evaluate(()=>window.__perfQA.directLights());
 result.visiblePointLights=result.directLightStates.length;
 result.litPointLights=await page.evaluate(()=>window.__perfQA.lights());
 const allLights=await page.evaluate(()=>window.__perfQA.allLights());result.allVisiblePointLights=allLights.visible;result.allLitPointLights=allLights.lit;
 await page.evaluate(()=>window.__perfQA.pause());await page.waitForTimeout(350);
 const paused=await page.evaluate(()=>window.__perfQA.snapshot());
 result.samples.paused=await sample(1500);
 assert.deepEqual(await page.evaluate(()=>window.__perfQA.snapshot()),paused);
 console.log('paused',JSON.stringify(result.samples.paused));
 if(!baseline){
   assert.ok(result.samples.paused.renders<=1,'paused scene keeps rendering');
   // R97 already keeps this named shader-warm slot visible at intensity 0.
   // Exact slot identity, intensity and count; no other idle light may leak.
   assert.deepEqual(result.directLightStates,[{name:'grom-firelight',intensity:0}]);
   assert.equal(result.visiblePointLights,1);
   assert.equal(result.litPointLights,0,'inactive FX lights must not illuminate');
   assert.equal(result.allVisiblePointLights,5,'four campfires plus the reserved slot');
   assert.equal(result.allLitPointLights,4,'four campfires must remain illuminated');
   await page.screenshot({path:join(out,'paused.png')});
   await page.evaluate(()=>window.__perfQA.begin());
   await page.setViewportSize({width:1024,height:640});
   await page.waitForTimeout(350);
   const resized=await page.evaluate(()=>window.__perfQA.finish());
   assert.ok(resized.renders>=1&&resized.renders<=3,'paused canvas must redraw after resize');
   const size=await page.evaluate(()=>window.__perfQA.resize());assert.deepEqual(size,{width:1024,height:640});
   await page.screenshot({path:join(out,'paused-resized.png')});
   await page.evaluate(()=>window.__perfQA.resume());await page.waitForFunction(()=>!!document.pointerLockElement);
   const resumed=await sample(600);assert.ok(resumed.renders>0,'render did not resume');
   assert.deepEqual(await page.evaluate(()=>window.__perfQA.flash()),{visible:3,lit:2},'flash and explosion activate exactly two pooled lights plus the reserved slot');
   await page.waitForFunction(()=>window.__perfQA.lights()===0,null,{timeout:15000});
   assert.deepEqual(await page.evaluate(()=>window.__perfQA.directLights()),[{name:'grom-firelight',intensity:0}]);
   const adaptive=await page.evaluate(()=>window.__perfQA.probeAdapt());assert.ok(Math.abs(adaptive.fps-5)<1e-8);assert.equal(adaptive.level,1);assert.equal(adaptive.secondLevel,2);
   result.syntheticAdaptive=adaptive;
   await page.evaluate(()=>window.__perfQA.death());
   await page.locator('#death-screen').waitFor({state:'visible',timeout:30000});
   await page.waitForTimeout(300);
   result.samples.results=await sample(600);assert.ok(result.samples.results.renders<=1,'results keep rendering');
   await page.screenshot({path:join(out,'results.png')});
   assert.ok(!warnings.some(w=>w.includes('flatShading')),'unsupported material parameter remains');
 }
 assert.deepEqual(errors,[]);
 result.warnings=warnings;console.log('Performance diagnostics PASS (controlled scene; CPU submit and frame intervals, not GPU timer benchmark; no native Pointer Lock).');
}catch(error){result.error=String(error);await captureBrowserFailure(browser,'performance');throw error;}
finally{writeFileSync(join(out,'performance.json'),JSON.stringify(result,null,2));await context.close();await browser.close();}

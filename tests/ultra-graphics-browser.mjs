import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const hardware=process.env.FOREST_ULTRA_HARDWARE==='1';
const width=Number(process.env.FOREST_ULTRA_WIDTH||1280),height=Number(process.env.FOREST_ULTRA_HEIGHT||720),dpr=Number(process.env.FOREST_ULTRA_DPR||1);
const quick=process.env.FOREST_ULTRA_QUICK==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:hardware?
 ['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:
 ['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr}),page=await context.newPage();
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);
page.on('console',m=>{if(m.type()==='error'&&/WebGL|GLSL|Shader Error/i.test(m.text()))shaderErrors.push(m.text());});
const report={hardware,width,height,dpr,seed:123456789,samples:{},budgets:[],weather:[],switches:[],errors,shaderErrors};
await installSafePointerLock(context,true);
await context.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
const marker='init();\n}';
const hook=String.raw`
init();
const originalUpdate=environment.updateEnvironmentVisuals.bind(environment),originalFrame=environment.renderFrame.bind(environment),originalAdapt=updateAdaptivePerformance;
const weather=environment.weather(),sky=scene.getObjectByName('forest-sky');
let renders=0,submits=null,fixtureEnemies=[],savedView=null;
environment.renderFrame=(...args)=>{renders++;const t=performance.now();try{return originalFrame(...args);}finally{if(submits)submits.push(performance.now()-t);}};
const gameplay=()=>({hp:P.hp,ammo:P.weapons[P.curWeapon].curAmmo,score:P.score,kills:P.kills,level:P.level,fov:camera.fov,
 player:playerObj.position.toArray(),camera:camera.quaternion.toArray(),trees:_treeColliders.map(t=>[t.x,t.z]),
 props:_propMeshes.map(m=>m.position.toArray()),enemies:fixtureEnemies.map(b=>b.mesh.position.toArray())});
const snapshot=()=>({quality:SETTINGS.quality,adaptive:PERF.adaptiveLevel,ratio:renderer.getPixelRatio(),buffer:[renderer.domElement.width,renderer.domElement.height],
 shadow:sunLight.castShadow?sunLight.shadow.mapSize.x:0,shadowTarget:sunLight.shadow.map?[sunLight.shadow.map.width,sunLight.shadow.map.height]:null,
 maxTexture:renderer.capabilities.maxTextureSize,maxAnisotropy:renderer.capabilities.getMaxAnisotropy(),surface:ForestHunter.assets.surfaceStats(),
 terrain:environment.terrainDetail().stats(),vegetation:environment.vegetationSnapshot(),weather:weather.snapshot(),
 coverTriangles:['forest-grass-tile-','forest-ferns-tile-'].map(prefix=>scene.children.find(m=>m.name.startsWith(prefix)).geometry.index.count/3),
 volume:environment.volumetric().snapshot(),memory:{...renderer.info.memory},programs:renderer.info.programs.length,heap:performance.memory?.usedJSHeapSize??null,
 renders,lods:fixtureEnemies.map(b=>b.visual.pose.lod)});
function view(yaw=0,pitch=-.12){
 const d=sky.material.uniforms.sunDir.value.clone().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);d.y+=pitch;d.normalize();
 camera.lookAt(playerObj.position.clone().addScaledVector(d,100));
}
function addEnemies(){
 for(const [i,type] of ['normal','runner','armored','rabid','boss'].entries()){
  const d=sky.material.uniforms.sunDir.value.clone();d.y=0;d.normalize();const side=new THREE.Vector3(-d.z,0,d.x);
  const pos=playerObj.position.clone().addScaledVector(d,9+i*1.1).addScaledVector(side,(i-2)*2.8);pos.y=0;
  const b=new Boar(pos,1,type==='boss',type==='boss'?null:type);b.update=()=>{};boars.push(b);fixtureEnemies.push(b);
 }
}
window.__ultraQA={
 ready:()=>!FX.preparation||(FX.preparation.done&&!renderer.info.programs.some(p=>p.forestFinish)),
 setup:()=>{
  for(const b of [...boars]){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
  environment.updateCampfires=()=>{};environment.updateEnvironmentVisuals=()=>originalUpdate(0);
  for(const p of pickups)p.update=()=>{};
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);
  weather.setTarget('clear',0);originalUpdate(0);view();
  const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
  return {renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION),timerQuery:!!gl.getExtension('EXT_disjoint_timer_query_webgl2')};
 },
 budget:(q,l=0)=>{const t=performance.now();setQuality(q,false);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();originalUpdate(0);
  for(const b of fixtureEnemies)b.visual.setLod(b.mesh.position.distanceTo(playerObj.position),SETTINGS.quality,l);
  environment.renderFrame(camera);return {firstSubmitMs:performance.now()-t,...snapshot()};},
 gameplay,snapshot,view,
 remember:()=>{savedView={player:playerObj.position.clone(),camera:camera.quaternion.clone(),weapon:P.weapons[P.curWeapon].model.visible};},
 restore:()=>{playerObj.position.copy(savedView.player);camera.quaternion.copy(savedView.camera);for(const b of fixtureEnemies)b.mesh.visible=true;P.weapons[P.curWeapon].model.visible=savedView.weapon;originalUpdate(0);},
 boarView:index=>{
  for(const [i,b] of fixtureEnemies.entries())b.mesh.visible=i===index;
  const b=fixtureEnemies[index],p=b.mesh.position;
  playerObj.position.set(p.x+(index===4?5.4:3.4),CFG.playerHeight,p.z+(index===4?6.4:4.1));
  P.weapons[P.curWeapon].model.visible=false;camera.lookAt(p.x,index===4?1.4:.65,p.z);originalUpdate(0);
 },
 gearSetup:()=>{
  for(const b of fixtureEnemies)b.mesh.visible=false;
  for(const type of Object.keys(WDEFS)){
   if(P.weapons.some(w=>w.type===type))continue;
   const w=mkWeapon(type);w.model=wmodel(type);w.model.visible=false;camera.add(w.model);P.weapons.push(w);
  }
 },
 gear:type=>{
  const index=P.weapons.findIndex(w=>w.type===type);if(index<0)throw new Error('Missing fixture weapon '+type);
  for(const w of P.weapons)w.model.visible=false;
  switchWeapon(index);const w=P.weapons[index];w.model.visible=true;
  w.model.position.set(.25,-.3,-.5);w.model.rotation.set(0,0,0);
  camera.rotation.set(-.04,0,0);setAimState(false);
  for(let i=0;i<60;i++)w.model.updateViewVisual({dt:.016,reloading:false,progress:0,aiming:false,reduced:false,zoom:w.zoom,moving:false,running:false});
 },
 dynamic:()=>new Promise(resolve=>{
  const base=camera.quaternion.clone(),axis=new THREE.Vector3(0,1,0),yaw=new THREE.Quaternion(),times=[];
  let start,last,frames=0,initial;const pct=(a,p)=>{const sorted=[...a].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*p)];};
  const tick=t=>{
   if(start===undefined){start=last=t;initial=renders;submits=[];requestAnimationFrame(tick);return;}
   times.push(t-last);last=t;frames++;
   camera.quaternion.copy(base).multiply(yaw.setFromAxisAngle(axis,Math.sin(frames/90*Math.PI*2)*.24));
   if(frames<90){requestAnimationFrame(tick);return;}
   camera.quaternion.copy(base);
   const cpu=submits;submits=null;
   // Keep window counts distinct from the lifetime counter in snapshot().
   resolve({...snapshot(),totalRenders:renders,fps:1000*(renders-initial)/(t-start),renders:renders-initial,steps:frames,elapsed:t-start,frameP50:pct(times,.5),frameP95:pct(times,.95),frameP99:pct(times,.99),submitP50:pct(cpu,.5),submitP95:pct(cpu,.95)});
  };requestAnimationFrame(tick);
 }),
 detail:kind=>{
  const t=_treeColliders.reduce((a,b)=>a.x*a.x+a.z*a.z<b.x*b.x+b.z*b.z?a:b);
  const target=new THREE.Vector3(t.x,.65,t.z);
  if(kind==='rock'){const mesh=scene.getObjectByName('forest-boulders'),a=new THREE.Matrix4();mesh.getMatrixAt(0,a);target.setFromMatrixPosition(a);target.y+=.45;}
  if(kind==='ground'){target.set(1,-.05,-4);}
  playerObj.position.set(target.x+2,CFG.playerHeight,target.z+5.5);originalUpdate(0);camera.lookAt(target);
  if(kind==='understory'){playerObj.position.set(t.x+4,CFG.playerHeight,t.z+13);originalUpdate(0);camera.lookAt(t.x,.9,t.z);}
  environment.renderFrame(camera);
 },
 origin:()=>{playerObj.position.set(0,CFG.playerHeight,0);originalUpdate(0);view();},
 gpuSamples:async()=>{
  const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if(!ext)return {supported:false,ms:[]};
  const ms=[];
  for(let i=0;i<5;i++){
   const query=gl.createQuery();if(!query)break;
   try{
    gl.beginQuery(ext.TIME_ELAPSED_EXT,query);try{environment.renderFrame(camera);}finally{gl.endQuery(ext.TIME_ELAPSED_EXT);}
    for(let n=0;n<120;n++){
     await new Promise(requestAnimationFrame);
     if(gl.getParameter(ext.GPU_DISJOINT_EXT))return {supported:true,disjoint:true,ms:[]};
     if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){ms.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);break;}
    }
   }finally{gl.deleteQuery(query);}
  }
  return {supported:true,ms};
 },
 weather:name=>{weather.setTarget(name,0);originalUpdate(0);environment.renderFrame(camera);},
 enemies:()=>{addEnemies();const p=fixtureEnemies[2].mesh.position;camera.lookAt(p.x,1,p.z);},
 reduced:v=>{menu.prefs.reduced=v;originalUpdate(0);},
 render:()=>{environment.renderFrame(camera);return snapshot();},
 rng:()=>{const old=Math.random;let calls=0;Math.random=()=>{calls++;return old();};try{setQuality('high',false);setQuality('ultra',false);environment.renderFrame(camera);}finally{Math.random=old;}return calls;},
 lodProbe:()=>{const b=fixtureEnemies[0];b.visual.setLod(150,'high',0);const high=b.visual.setLod(55,'high',0);const ultra=b.visual.setLod(55,'ultra',0);b.visual.setLod(5,'ultra',0);return {high,ultra};},
 // Independent wall-time oracle: 2s sampling, 12s recovery per level.
 adaptive:()=>{
  const prime=()=>{setQuality('ultra',true);originalAdapt(1/60);};
  const step=(n,dt)=>{for(let i=0;i<n;i++)originalAdapt(dt);return PERF.adaptiveLevel;};
  prime();
  const moderate=[step(59,1/30),step(1,1/30),step(59,1/30),step(1,1/30)];
  prime();
  const severe=[step(9,.2),step(1,.2),step(9,.2),step(1,.2)];
  const recovery=[step(719,1/60),step(1,1/60),step(719,1/60),step(1,1/60)];
  return {moderate,severe,recovery,quality:SETTINGS.quality};
 },
 pause:()=>setPaused(true),
 bench:ms=>new Promise(resolve=>{
  let start,last,initial;const frames=[];const pct=(a,p)=>{const s=[...a].sort((a,b)=>a-b);return s.length?s[Math.floor((s.length-1)*p)]:null;};
  const tick=t=>{if(start===undefined){start=last=t;initial=renders;submits=[];requestAnimationFrame(tick);return;}
   frames.push(t-last);last=t;
   if(t-start<ms){requestAnimationFrame(tick);return;}
   const cpu=submits;submits=null;resolve({...snapshot(),totalRenders:renders,fps:1000*(renders-initial)/(t-start),frames:renders-initial,renders:renders-initial,rafIntervals:frames.length,elapsed:t-start,
     frameP50:pct(frames,.5),frameP95:pct(frames,.95),frameP99:pct(frames,.99),submitP50:pct(cpu,.5),submitP95:pct(cpu,.95),submitP99:pct(cpu,.99)});};
  requestAnimationFrame(tick);
 })
};
}`;
const call=(method,...args)=>page.evaluate(([method,args])=>window.__ultraQA[method](...args),[method,args]);
const shot=name=>page.screenshot({path:join(out,name+'.png')});
const qualities=['low','medium','high','ultra'];
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');assert.ok(source.includes(marker));
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 const boot=async()=>{await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');};
 await boot();
 await page.locator('#start-screen [data-action="settings"]').click();
 const quality=page.locator('#menu-dialog .quality-select');
 assert.deepEqual(await quality.locator('option').evaluateAll(a=>a.map(e=>e.value)),qualities);
 assert.equal(await quality.inputValue(),'medium');
 await quality.selectOption('ultra');await page.locator('[data-language]').selectOption('en');
 await page.getByLabel('Graphics quality').waitFor();assert.equal(await quality.locator('option[value="ultra"]').textContent(),'ULTRA');await shot('menu-en');
 await page.locator('[data-language]').selectOption('ru');await page.getByLabel('Качество графики').waitFor();await shot('menu-ru');
 await page.keyboard.press('Escape');
 await boot();
 await page.locator('#start-screen [data-action="settings"]').click();assert.equal(await quality.inputValue(),'ultra');
 await page.locator('#menu-dialog [data-action="reset"]').click();assert.equal(await quality.inputValue(),'medium');await page.keyboard.press('Escape');
 await page.evaluate(()=>localStorage.setItem('forestHunterSettingsV2',JSON.stringify({quality:'__proto__'})));
 await boot();await page.locator('#start-screen [data-action="settings"]').click();assert.equal(await quality.inputValue(),'medium');await page.keyboard.press('Escape');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 report.gpu=await call('setup');console.log('Backend',JSON.stringify(report.gpu));
 if(hardware)assert.match(report.gpu.renderer,/GTX 1660 SUPER/i);
 report.scene=await call('gameplay');
 for(const q of qualities){
  const first=await call('budget',q,0);assert.equal(first.quality,q);assert.deepEqual(await call('gameplay'),report.scene);
  await page.waitForTimeout(300);
  const a=await call('bench',1800),b=await call('bench',1800);
  report.samples[q]={first,a,b};await shot('forest-'+q);
  console.log(q,JSON.stringify({fps:a.fps,repeat:b.fps,p95:a.frameP95,p99:a.frameP99,submit:a.submitP50,calls:a.volume.calls,triangles:a.volume.triangles,passes:a.volume.passes,ratio:a.ratio,shadow:a.shadow,memory:a.memory,programs:a.programs}));
 }
 if(hardware){
  report.gpuTimings={};
  for(const q of qualities){await call('budget',q,0);report.gpuTimings[q]=await call('gpuSamples');}
 }
 const high=report.samples.high.a,ultra=report.samples.ultra.a;
 assert.ok(ultra.ratio>=high.ratio);assert.ok(ultra.shadow>=high.shadow);assert.equal(ultra.shadowTarget[0],ultra.shadow);
 assert.ok(ultra.volume.scale>=high.volume.scale);assert.ok(ultra.volume.samples>=high.volume.samples);
 assert.equal(ultra.terrain.normal,true);assert.ok(ultra.surface.anisotropy>=high.surface.anisotropy);
 assert.ok(ultra.coverTriangles.every((v,i)=>v>high.coverTriangles[i]),'ULTRA folded vegetation not active');
 for(const q of qualities)for(const l of [0,1,2]){
  const s=await call('budget',q,l);assert.equal(s.quality,q);assert.equal(s.adaptive,l);assert.equal(s.volume.quality,q);assert.equal(s.weather.quality,q);
  assert.deepEqual(await call('gameplay'),report.scene);
  assert.ok(s.terrain.batches.every(b=>b.count<=b.max&&b.count<=b.colorCapacity));
  if(l>0){assert.equal(s.shadow,0);assert.deepEqual(s.coverTriangles,report.samples[q].a.coverTriangles);}
  if(l===2||q==='low')assert.equal(s.volume.passes,1);
  report.budgets.push(s);
 }
 for(const state of ['clear','cloudy','overcast','drizzle','rain','fog']){
  await call('weather',state);
  for(const q of ['high','ultra']){
   const s=await call('budget',q,0);assert.equal(s.weather.target,state);assert.equal(s.weather.transition,1);
   report.weather.push({state,q,stats:s});if(!quick)await shot(state+'-'+q);
  }
 }
 if(!quick){
  await call('weather','clear');
  for(const kind of ['tree','rock','ground','understory']){
   await call('detail',kind);const detailScene=await call('gameplay');
   for(const q of ['high','ultra']){await call('budget',q,0);await shot(kind+'-'+q);assert.deepEqual(await call('gameplay'),detailScene);}
  }
  await call('origin');assert.deepEqual(await call('gameplay'),report.scene);
 }
 await call('weather','rain');const before=await call('budget','ultra',0);await call('reduced',true);const reduced=await call('render');
 assert.ok(reduced.weather.dropCount<before.weather.dropCount);await call('reduced',false);
 await call('weather','clear');await call('enemies');
 report.enemyScene=await call('gameplay');report.lod=await call('lodProbe');assert.deepEqual(report.lod,{high:'far',ultra:'near'});
 for(const q of ['high','ultra']){await call('budget',q,0);await shot('enemies-'+q);report.samples[q+'Enemies']=await call('bench',1800);assert.deepEqual(await call('gameplay'),report.enemyScene);}
 // Warm each preset with the actual enemy shader variants before testing leaks.
 // The first Low transition compiles an additional no-shadow enemy program.
 report.warmup=[];
 for(const q of qualities)report.warmup.push(await call('budget',q,0));
 await call('budget','ultra',0);await page.waitForFunction(()=>window.__ultraQA.ready());const warm=await call('render');report.warm=warm;
 for(const q of ['high','ultra','low','ultra','high','ultra','low','ultra']){
  const s=await call('budget',q,0);assert.deepEqual(await call('gameplay'),report.enemyScene);report.switches.push(s);
 }
 await page.waitForFunction(()=>window.__ultraQA.ready());const end=await call('render');report.end=end;
 assert.equal(end.memory.geometries,warm.memory.geometries);assert.equal(end.memory.textures,warm.memory.textures);
 assert.equal(end.programs,warm.programs);
 report.rngCalls=await call('rng');assert.equal(report.rngCalls,0,'warmed switch consumed gameplay RNG');
 if(hardware){
  await call('weather','rain');
  for(const q of ['high','ultra']){await call('budget',q,0);report.samples[q+'Dynamic']=await call('dynamic');await shot('dynamic-'+q);}
  await call('weather','clear');
 }
 if(!quick){
  await call('remember');
  for(const [i,type] of ['normal','runner','armored','rabid','boss'].entries()){
   await call('boarView',i);
   for(const q of ['high','ultra']){await call('budget',q,0);await shot('boar-'+type+'-'+q);}
  }
  await call('restore');await call('gearSetup');
  for(const type of ['pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
   await call('gear',type);const gearState=await call('gameplay');
   for(const q of ['high','ultra']){await call('budget',q,0);await shot('gear-'+type+'-'+q);assert.deepEqual(await call('gameplay'),gearState);}
  }
  await call('gear','pistol');await call('restore');
 }
 report.adaptive=await call('adaptive');assert.deepEqual(report.adaptive,{moderate:[0,0,0,1],severe:[0,1,1,2],recovery:[2,1,1,0],quality:'ultra'});
 await call('pause');await page.waitForTimeout(450);const paused=await call('snapshot');await page.waitForTimeout(600);assert.equal((await call('snapshot')).renders,paused.renders);
 await page.locator('#pause-screen [data-action="settings"]').click();await quality.selectOption('ultra');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestHunterSettingsV2')).quality),'ultra');
 await page.keyboard.press('Escape');
 await page.setViewportSize({width:1024,height:640});await page.waitForTimeout(350);
 const resized=await call('snapshot');assert.equal(resized.buffer[0],Math.floor(1024*resized.ratio));assert.equal(resized.buffer[1],Math.floor(640*resized.ratio));
 report.resize=resized;report.pausedRenders=0;
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 console.log('ULTRA specialist PASS');
}catch(error){report.error=String(error);await captureBrowserFailure(browser,'ultra');throw error;}
finally{writeFileSync(join(out,'ultra-report.json'),JSON.stringify(report,null,2));await context.close();await browser.close();}

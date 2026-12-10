import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);
page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
const report={states:[],budgets:[],performance:[],views:[],motion:[],errors,shaderErrors};
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=`const originalCreate=ForestHunter.game.createVolumetricLighting;
let initRng;
ForestHunter.game.createVolumetricLighting=args=>{
 const old=Math.random;let calls=0;const tracker=()=>{calls++;return old();};Math.random=tracker;
 try{const effect=originalCreate(args);initRng={calls,restored:Math.random===tracker};return effect;}finally{Math.random=old;}
};
init();ForestHunter.game.createVolumetricLighting=originalCreate;
const effect=environment.volumetric(),weather=environment.weather(),sky=scene.getObjectByName('forest-sky');
// Isolate the existing 2G A/B fixture; 2J has a separate integration fixture.
environment.postProcessing().setEnabled(false);
const originalUpdate=environment.updateEnvironmentVisuals.bind(environment);
environment.updateEnvironmentVisuals=()=>originalUpdate(0);
let measuring=false,frames=0,renderCount=0,blocker=null,enemy=null;
const originalFrame=environment.renderFrame.bind(environment);
environment.renderFrame=(...args)=>{renderCount++;return originalFrame(...args);};
function count(){if(measuring)frames++;requestAnimationFrame(count);}requestAnimationFrame(count);
window.__volQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};environment.updateCampfires=()=>{};
  for(const p of pickups)p.update=()=>{};
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);
  camera.position.set(0,0,0);camera.rotation.set(0,0,0);originalUpdate(0);
 },
 view:(x,z,yaw=0,pitch=0)=>{
  playerObj.position.set(x,CFG.playerHeight,z);originalUpdate(0);
  const d=sky.material.uniforms.sunDir.value.clone().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
  d.y+=pitch;d.normalize();camera.lookAt(playerObj.position.clone().addScaledVector(d,100));
 },
 canopy:()=>{
  const t=_treeColliders.reduce((best,c)=>((c.x-32)**2+(c.z-21)**2)<((best.x-32)**2+(best.z-21)**2)?c:best);
  const d=sky.material.uniforms.sunDir.value;
  playerObj.position.set(t.x-d.x*7.5+d.z*1.4,CFG.playerHeight,t.z-d.z*7.5-d.x*1.4);originalUpdate(0);
  camera.lookAt(playerObj.position.clone().addScaledVector(d,100).add(new THREE.Vector3(0,-25,0)));
  return playerObj.position.toArray();
 },
 target:(name,duration=0)=>{weather.setTarget(name,duration);originalUpdate(0);},
 occluder:on=>{
  if(!on){if(blocker){scene.remove(blocker);blocker.geometry.dispose();blocker.material.dispose();blocker=null;}return;}
  blocker=new THREE.Mesh(new THREE.PlaneGeometry(10,10),new THREE.MeshBasicMaterial({color:0x161b1c,side:THREE.DoubleSide}));
  blocker.position.copy(playerObj.position).addScaledVector(sky.material.uniforms.sunDir.value,6);
  blocker.lookAt(playerObj.position);scene.add(blocker);
 },
 mask:()=>{
  let target;const old=renderer.setRenderTarget;
  renderer.setRenderTarget=function(t,...args){if(t&&!t.depthBuffer)target=t;return old.call(this,t,...args);};
  try{environment.renderFrame(camera);}finally{renderer.setRenderTarget=old;}
  if(!target)return null;
  const data=new Uint8Array(target.width*target.height*4);renderer.readRenderTargetPixels(target,0,0,target.width,target.height,data);
  let sum=0,peak=0;for(let i=0;i<data.length;i+=4){sum+=data[i];peak=Math.max(peak,data[i]);}
  return {mean:sum/(target.width*target.height),peak,width:target.width,height:target.height};
 },
 enemy:on=>{
  if(!on){if(enemy){scene.remove(enemy.mesh);disposeObject3D(enemy.mesh,true);enemy=null;}return;}
  const d=sky.material.uniforms.sunDir.value;
  const pos=new THREE.Vector3(playerObj.position.x+d.x*12+d.z*4,0,playerObj.position.z+d.z*12-d.x*4);
  enemy=new Boar(pos,1,false,'normal');
  camera.updateMatrixWorld(true);return pos.clone().add(new THREE.Vector3(0,.8,0)).project(camera).toArray();
 },
 tick:dt=>originalUpdate(dt),
 budget:(q,l=0)=>{setQuality(q,true);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();originalUpdate(0);},
 enable:value=>effect.setEnabled(value),
 frame:()=>environment.renderFrame(camera),
 snapshot:()=>({...effect.snapshot(),initRng,weather:weather.snapshot(),renderCount,
  hp:P.hp,ammo:P.weapons[P.curWeapon].curAmmo,score:P.score,trees:_treeColliders.length,props:_propMeshes.length}),
 randomCheck:()=>{const old=Math.random;let calls=0;Math.random=()=>{calls++;return old();};try{environment.renderFrame(camera);}finally{Math.random=old;}return calls;},
 begin:()=>{frames=0;measuring=true;return performance.now();},
 end:start=>{measuring=false;return {fps:frames*1000/(performance.now()-start),frames};},
 pause:()=>setPaused(true)
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__volQA[method](...args),[method,args]);
 const snap=async()=>{await call('frame');return call('snapshot');};
 const shot=async name=>{await call('frame');await page.screenshot({path:join(out,name+'.png')});};
 await call('setup');await call('budget','high',0);await call('view',0,0,0,-.12);
 const clear=await snap();assert.equal(clear.supported,true);assert.deepEqual(clear.initRng,{calls:0,restored:true});assert.equal(clear.passes,3);assert.equal(clear.samples,16);
 if(process.env.FOREST_VOL_ENEMY_ONLY==='1'){
  await call('view',0,0,0,-.42);report.enemyProjection=await call('enemy',true);
  assert.ok(report.enemyProjection[0]<-.1&&Math.abs(report.enemyProjection[0])<1&&Math.abs(report.enemyProjection[1])<1);
  await call('enable',false);await shot('enemy-before');const before=await snap();
  await call('enable',true);await shot('enemy-after');const after=await snap();
  assert.equal(after.passes,3);assert.equal(before.passes,1);
  for(const key of ['hp','ammo','score','trees','props'])assert.equal(after[key],before[key]);
  report.enemyOnly={before,after};await call('enemy',false);
  assert.deepEqual(shaderErrors,[]);assert.deepEqual(errors,[]);console.log('Targeted enemy visibility screenshots PASS.');
 }else{
 for(const state of ['clear','cloudy','overcast','drizzle','rain','fog']){
  await call('target',state);await call('enable',false);await shot(state+'-before');const before=await snap();
  await call('enable',true);await shot(state+'-after');const after=await snap();
  assert.equal(before.passes,1);assert.ok(after.strength<=.74*2.6);if(after.passes===3){assert.equal(after.calls-after.sceneCalls,2);assert.equal(after.triangles-after.sceneTriangles,4);}
  for(const key of ['hp','ammo','score','trees','props'])assert.equal(after[key],before[key],key);
  report.states.push({state,before,after});console.log(state,after.strength,after.passes,after.calls);
 }
 const strengths=Object.fromEntries(report.states.map(s=>[s.state,s.after.strength]));
 assert.ok(strengths.clear>strengths.cloudy&&strengths.cloudy>strengths.overcast&&strengths.overcast>strengths.drizzle&&strengths.drizzle>=strengths.rain);
 await call('target','clear');await call('target','rain',12);await call('tick',6);
 const middle=await snap();assert.ok(middle.strength>strengths.rain&&middle.strength<strengths.clear);
 await call('target','clear');
 for(const [q,l,n] of [['low',0,0],['medium',0,10],['medium',1,6],['high',0,16],['high',1,6],['high',2,0]]){
  await call('budget',q,l);const s=await snap();assert.equal(s.samples,n);assert.equal(s.passes,n?3:1);report.budgets.push(s);await shot(q+'-'+l);
 }
 await call('budget','high',0);
 for(const [x,z,yaw,pitch,name] of [[32,21,.25,-.2,'forest'],[0,0,.7,-.22,'edge'],[0,0,Math.PI,0,'away'],[12,-9,0,-.1,'moved']]){
  await call('view',x,z,yaw,pitch);const s=await snap();report.views.push({name,...s});if(name==='away')assert.equal(s.passes,1);
  await call('enable',false);await shot(name+'-before');await call('enable',true);await shot(name+'-after');
 }
 report.canopyPosition=await call('canopy');await call('enable',false);await shot('canopy-before');await call('enable',true);await shot('canopy-after');
 const [cx,,cz]=report.canopyPosition;
 for(const angle of [-.02,-.01,0,.01,.02]){
  await call('view',cx,cz,angle,-.25);const mask=await call('mask');assert.ok(mask&&mask.mean>0);report.motion.push({angle,...mask});await shot('motion-'+(angle+.02).toFixed(2));
 }
 const means=report.motion.map(s=>s.mean);assert.ok(Math.max(...means)-Math.min(...means)<Math.max(...means)*.35,'small camera sweep destabilizes scattering mask');
 await call('view',0,0,0,-.42);
 report.enemyProjection=await call('enemy',true);assert.ok(report.enemyProjection[0]<-.1&&Math.abs(report.enemyProjection[0])<1&&Math.abs(report.enemyProjection[1])<1);
 await call('enable',false);await shot('enemy-before');await call('enable',true);await shot('enemy-after');await call('enemy',false);
 await call('view',0,0,0,-.12);const unblocked=await call('mask');await call('occluder',true);const blocked=await call('mask');await shot('blocked');await call('occluder',false);
 report.occlusion={unblocked,blocked};assert.ok(unblocked.mean>1&&blocked.mean<unblocked.mean*.7,'opaque blocker must reduce the real GPU scattering mask');
 report.renderRng=await call('randomCheck');assert.equal(report.renderRng,0);
 for(const q of ['low','medium','high']){
  await call('budget',q,0);
  for(const on of [false,true,true,false]){
   await call('enable',on);await page.waitForTimeout(300);
   const t=await call('begin');await page.waitForTimeout(1600);const s=await call('end',t);const stats=await snap();
   report.performance.push({q,on,...s,passes:stats.passes,calls:stats.calls,triangles:stats.triangles});console.log(q,on,s.fps.toFixed(2),stats.calls,stats.passes);
  }
 }
 await call('pause');await page.waitForTimeout(300);const paused=await call('snapshot');await page.waitForTimeout(500);const later=await call('snapshot');assert.equal(later.weather.elapsed,paused.weather.elapsed);assert.equal(later.renderCount,paused.renderCount);report.pausedRenderDelta=later.renderCount-paused.renderCount;
 assert.deepEqual(shaderErrors,[]);assert.deepEqual(errors,[]);
 console.log('Volumetric checks PASS: depth effect, weather attenuation, presets, camera gating, gameplay counters and A/B screenshots.');
 }
}catch(e){report.failure=String(e);await captureBrowserFailure(browser,'volumetric-visual');throw e;}
finally{writeFileSync(join(out,'volumetric-report.json'),JSON.stringify(report,null,2));await browser.close();}

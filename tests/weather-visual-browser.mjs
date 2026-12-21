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
const report={states:[],budgets:[],performance:[],errors,shaderErrors};
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=`const originalCreateWeather=ForestHunter.game.createWeatherSystem;
let weatherInitRng;
ForestHunter.game.createWeatherSystem=args=>{
 const old=Math.random;let calls=0;const tracker=()=>{calls++;return old();};Math.random=tracker;
 try{const weather=originalCreateWeather(args);weatherInitRng={calls,restored:Math.random===tracker};return weather;}finally{Math.random=old;}
};
init();ForestHunter.game.createWeatherSystem=originalCreateWeather;
const weather=environment.weather(),sky=scene.getObjectByName('forest-sky'),rain=scene.getObjectByName('forest-weather-rain');
const originalUpdate=environment.updateEnvironmentVisuals.bind(environment);
let frozen=true;
environment.updateEnvironmentVisuals=dt=>originalUpdate(frozen?0:dt);
let measuring=false,frames=0;
function count(){if(measuring)frames++;requestAnimationFrame(count);}requestAnimationFrame(count);
window.__weatherQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};
  for(const w of P.weapons)w.model.visible=false;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,Math.PI,0);
  camera.position.set(0,0,0);camera.rotation.set(.16,0,0);originalUpdate(0);
 },
 configure:p=>{weather.configure(p,true);originalUpdate(0);},
 target:(name,duration=0)=>{weather.setTarget(name,duration);originalUpdate(0);},
 tick:dt=>{originalUpdate(dt);},
 budget:(q,l=0)=>{setQuality(q,true);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();originalUpdate(0);},
 snapshot:()=>({...weather.snapshot(),initRng:weatherInitRng,cloudDrift:sky.material.uniforms.cloudDrift.value,fogDensity:scene.fog.density,fogColor:scene.fog.color.getHex(),
   horizon:sky.material.uniforms.horizon.value.getHex(),cloudUniform:sky.material.uniforms.cloudCover.value,
   cloudDetail:sky.material.uniforms.cloudDetail.value,sunIntensity:sunLight.intensity,exposure:renderer.toneMappingExposure,
   ambientPoints:scene.children.filter(o=>o.isPoints).length,
   trees:_treeColliders.length,props:_propMeshes.length,structures:structureBoxes.length,
   rainGeometry:rain.geometry.uuid,rainMaterial:rain.material.uuid,capacity:rain.geometry.attributes.position.count/2,
   calls:environment.volumetric().snapshot().calls,triangles:environment.volumetric().snapshot().triangles,
   hp:P.hp,ammo:P.weapons[P.curWeapon].curAmmo,score:P.score}),
 randomCheck:()=>{let calls=0;const old=Math.random;Math.random=()=>{calls++;return old();};
   try{weather.setTarget('rain',2);originalUpdate(1);originalUpdate(1);}finally{Math.random=old;}return calls;},
 reduced:value=>{menu.prefs.reduced=value;originalUpdate(0);},
 frame:()=>environment.renderFrame(camera),
 move:()=>{playerObj.position.set(12,CFG.playerHeight,-9);originalUpdate(0);return weather.snapshot().rainPosition;},
 anchored:()=>({player:playerObj.position.toArray(),floor:environment.groundHeight(12,-9),rain:weather.snapshot().rainPosition}),
 begin:()=>{frozen=false;frames=0;measuring=true;return performance.now();},
 end:start=>{frozen=true;measuring=false;return {fps:frames*1000/(performance.now()-start),frames};},
 pause:()=>{frozen=false;setPaused(true);},
 resume:()=>{frozen=true;setPaused(false,true);}
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__weatherQA[method](...args),[method,args]);
 await call('setup');await call('budget','medium',0);
 const defaults=await call('snapshot');
 assert.deepEqual([defaults.seasonChoice,defaults.manual,defaults.dayMode,defaults.pace,defaults.weatherQuality],['random',false,'auto','normal','auto']);
 assert.ok(['summer','autumn','winter','spring'].includes(defaults.season));
 await call('tick',1);assert.ok((await call('snapshot')).hour>defaults.hour);
 await call('tick',defaults.untilChange-.9);assert.equal((await call('snapshot')).target,defaults.next);
 // Fix the light and season for the transition, rendering and exposure comparisons.
 await call('configure',{weatherSeason:'summer',weatherTime:'day',weatherType:'auto'});
 const start=await call('snapshot');assert.equal(start.target,'clear');assert.equal(start.dropCount,0);assert.equal(start.ambientPoints,0,'No ambient dust point cloud in scene');
 assert.deepEqual(start.initRng,{calls:0,restored:true});
 for(let i=0;i<6;i++){
  const before=await call('snapshot');assert.ok(before.untilChange>0&&before.next!==before.target);
  await call('tick',before.untilChange-.1);assert.equal((await call('snapshot')).target,before.target);
  await call('tick',.2);const auto=await call('snapshot');
  assert.equal(auto.target,before.next,'automatic weather forecast');
  assert.ok(auto.transition>0&&auto.transition<1);
 }
 await call('target','clear');await call('target','rain',10);
 await call('tick',5);const middle=await call('snapshot');assert.ok(middle.rain>.45&&middle.rain<.55);assert.ok(middle.fog>.0105&&middle.fog<.026);
 await call('target','cloudy',8);const retarget=await call('snapshot');assert.equal(retarget.rain,middle.rain);assert.equal(retarget.advection,middle.advection);
 await call('tick',8);assert.equal((await call('snapshot')).rain,0);
 const driftBefore=await call('snapshot');await call('target','rain');const driftAfter=await call('snapshot');assert.equal(driftBefore.advection,driftAfter.advection);
 await call('tick',1);const gust=await call('snapshot');
 assert.ok(gust.windUniform>.5&&gust.windUniform<1.2);
 assert.ok(Math.abs(gust.advection-driftAfter.advection-gust.windUniform)<1e-8);
 await call('target','clear');await call('tick',180);
 for(const state of ['clear','cloudy','overcast','drizzle','rain','fog']){
  await call('target',state);await call('tick',20);await call('frame');
  const s=await call('snapshot');assert.equal(s.target,state);assert.equal(s.transition,1);
  assert.equal(s.fogColor,s.horizon);assert.equal(s.fog,s.fogDensity);assert.equal(s.sun,s.sunIntensity);assert.equal(s.cloud,s.cloudUniform);assert.equal(s.advection,s.cloudDrift);
  for(const key of ['trees','props','structures','hp','ammo','score','exposure','rainGeometry','rainMaterial','capacity'])assert.equal(s[key],start[key],key);
  assert.equal(s.rainVisible,state==='rain'||state==='drizzle');assert.equal(s.ambientPoints,0,state+' must not restore ambient dust');
  report.states.push(s);await page.screenshot({path:join(out,state+'.png')});
 }
 assert.ok(report.states[4].dropCount>report.states[3].dropCount);
 assert.ok(report.states[5].fog>report.states[4].fog);
 assert.ok(report.states[4].groundRoughness<report.states[0].groundRoughness);
 await call('target','rain');await call('tick',20);
 for(const [q,l,n] of [['low',0,450],['medium',0,1000],['high',0,1800],['high',1,1170],['high',2,684]]){
  await call('budget',q,l);await call('frame');const s=await call('snapshot');assert.equal(s.dropCount,n);assert.equal(s.ambientPoints,0,q+'/'+l+' must not restore ambient dust');
  assert.equal(s.cloudDetail,q==='high'&&l===0?1:0);report.budgets.push(s);
  await page.screenshot({path:join(out,'rain-'+q+'-'+l+'.png')});
 }
 await call('budget','ultra',0);assert.equal((await call('snapshot')).ambientPoints,0,'Ultra must not restore ambient dust');
 await call('budget','high',2);
 const regular=await call('snapshot');await call('reduced',true);const reduced=await call('snapshot');
 assert.ok(reduced.dropCount<regular.dropCount&&reduced.windUniform<regular.windUniform);await call('reduced',false);
 await call('reduced',false);await call('budget','high',0);
 for(const weatherType of ['snow','blizzard','storm']){
  await call('configure',{weatherType,weatherTime:'day',weatherLightning:false});
  await call('tick',1);await call('frame');
  const w=await call('snapshot');assert.equal(w.target,weatherType);
  assert.equal(w.ambientPoints,0);assert.equal(w.manual,true);
  assert.equal(w.flash,0);assert.equal(w.snowCount>0,weatherType!=='storm');
  assert.equal(w.rainVisible,weatherType==='storm');
  if(weatherType!=='storm')assert.ok(w.snowCover>.7);
  await page.screenshot({path:join(out,weatherType+'.png')});
 }
 await call('configure',{weatherType:'auto',weatherTime:'day',weatherSeason:'summer'});
 assert.equal((await call('snapshot')).manual,false);
 assert.deepEqual(await call('move'),[12,1.72,-9]);
 // A live physics tick raises the eye by the terrain elevation at this position.
 await page.waitForFunction(()=>{const a=window.__weatherQA.anchored();return a.player[1]===1.72+a.floor;});
 const anchor=await call('anchored');
 assert.deepEqual(anchor.player,[12,1.72+anchor.floor,-9]);assert.deepEqual(anchor.rain,anchor.player);
 assert.equal(await call('randomCheck'),0);
 for(const q of ['low','medium','high']){
  await call('budget',q,0);
  for(const state of ['clear','rain']){
   await call('target',state);await call('tick',10);await page.waitForTimeout(500);
   const t=await call('begin');await page.waitForTimeout(1500);const sample=await call('end',t);
   report.performance.push({q,state,...sample});console.log('weather FPS',q,state,sample.fps.toFixed(2));
  }
 }
 await call('pause');const paused=await call('snapshot');await page.waitForTimeout(500);
 assert.equal((await call('snapshot')).elapsed,paused.elapsed);
 assert.deepEqual(shaderErrors,[]);assert.deepEqual(errors,[]);
 console.log('Weather browser checks PASS: automatic cycle, smooth transitions and retargeting, continuous advection, all states, rain budgets, fog/light, wetness, motion preference, no RNG, stable geometry and pause.');
}catch(e){report.failure=String(e);await captureBrowserFailure(browser,'weather-visual');throw e;}
finally{writeFileSync(join(out,'weather-report.json'),JSON.stringify(report,null,2));await browser.close();}

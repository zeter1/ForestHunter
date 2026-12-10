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
const errors=[],shaderErrors=[];observePage(page,errors);page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
let original=null,legacy=null;
const liveMotion=updateViewMotion;
const counts=o=>{let meshes=0,triangles=0;o.traverse(c=>{if(c.isMesh){meshes++;triangles+=(c.geometry.index?.count||c.geometry.attributes.position.count)/3;}});return {meshes,triangles};};
window.__viewQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.04,0,0);
  setQuality('medium',true);updateAdaptivePerformance=()=>{};
  for(const type of Object.keys(WDEFS)){
   if(P.weapons.some(w=>w.type===type))continue;
   const w=mkWeapon(type);w.model=wmodel(type);w.model.visible=false;camera.add(w.model);P.weapons.push(w);
  }
 },
 select:type=>{
  if(legacy){camera.remove(legacy);legacy=null;}
  if(original)original.visible=false;
  const w=P.weapons.find(w=>w.type===type);
  switchWeapon(P.weapons.indexOf(w));original=w.model;original.visible=true;
  setAimState(false);original.position.set(.25,-.3,-.5);original.rotation.set(0,0,0);
  for(let i=0;i<60;i++)original.updateViewVisual({dt:.016,reloading:false,progress:0,aiming:false,reduced:false,zoom:w.zoom});
  const pickup=wmodel(type,false),clone=wmodel(type);
  const geos=o=>{const a=[];o.traverse(c=>{if(c.isMesh)a.push(c.geometry);});return a;};
  // The animated pistol press parts are constructed per instance; the art and hand rigs share buffers.
  const cachedGeos=o=>{
   const rig=o.children[0];
   return rig.children.filter((part,i)=>i===0||/^(hand|sleeve)-/.test(part.name)).flatMap(geos);
  };
  const all=cachedGeos(original),other=cachedGeos(clone);
  return {type,visual:counts(original),pickup:counts(pickup),legacy:counts(WEAPON_MODEL_CACHE[type]),shared:all.length===other.length&&all.every((g,i)=>g===other[i]),pickupHasHands:!!pickup.userData.viewmodel,firstPerson:!!original.userData.viewmodel,ammo:w.curAmmo};
 },
 toggle:old=>{
  if(legacy)camera.remove(legacy);
  legacy=null;original.visible=!old;
  if(old){legacy=WEAPON_MODEL_CACHE[P.weapons[P.curWeapon].type].clone(true);legacy.position.copy(original.position);camera.add(legacy);}
 },
 pose:mode=>{
  const w=P.weapons[P.curWeapon],model=w.model;
  const before={ammo:w.curAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft};
  // Isolate purely cosmetic pose by freezing the per-frame update in the test.
  setAimState(mode==='aim');
  for(let i=0;i<40;i++)model.updateViewVisual({dt:.016,reloading:mode==='reload'||mode==='reduced',progress:.5,aiming:P.aiming,reduced:mode.startsWith('reduced'),zoom:w.zoom});
  const after={ammo:w.curAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft};
  const rig=model.children[0];
  return {before,after,pose:{...model.userData.pose},rotation:rig.rotation.toArray().slice(0,3),scale:rig.scale.x,fov:camera.fov};
 },
 freeze:()=>{updateViewMotion=()=>{};},
 liveSetup:()=>{
  window.__viewQA.select('pistol');
  const w=P.weapons[P.curWeapon];w.curAmmo=3;w.lastShot=-1e9;
  updateViewMotion=liveMotion;setAimState(false);updateHUD();
  return {ammo:w.curAmmo,reserve:w.totalAmmo,mag:w.magSize||w.mag};
 },
 liveSnapshot:()=>{
  const w=P.weapons[P.curWeapon];return {ammo:w.curAmmo,reserve:w.totalAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft,progress:reloadProgress(w),pose:{...w.model.userData.pose},rotation:w.model.children[0].rotation.z};
 },
 liveFire:()=>{
  const w=P.weapons[P.curWeapon];w.lastShot=-1e9;shootOnce=true;shoot();
  return window.__viewQA.liveSnapshot();
 },
 kick:()=>{
  const model=P.weapons[P.curWeapon].model;model.kickViewVisual();
  return model.userData.pose.kick;
 }
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await page.evaluate(()=>{window.__viewQA.setup();window.__viewQA.freeze();});
 const results=[];
 for(const type of ['pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
  const r=await page.evaluate(type=>window.__viewQA.select(type),type);
  assert.ok(r.firstPerson&&r.shared&&!r.pickupHasHands);
  assert.ok(r.visual.meshes>r.pickup.meshes&&r.visual.triangles>r.pickup.triangles);
  assert.ok(r.visual.triangles<30000);
  await page.waitForTimeout(300);
  await page.evaluate(()=>window.__viewQA.toggle(true));await page.screenshot({path:join(out,type+'-before.png')});
  await page.evaluate(()=>window.__viewQA.toggle(false));await page.waitForTimeout(250);await page.screenshot({path:join(out,type+'-after.png')});
  const a=await page.evaluate(()=>window.__viewQA.pose('aim'));assert.deepEqual(a.before,a.after);
  if(type==='trap'||type==='mine')assert.ok(Math.abs(a.scale-1)<1e-8&&a.pose.aim===0);
  else{
   assert.equal(a.fov,type==='sniper'?14:65);
   assert.ok(a.pose.aim>.99&&a.scale<1);
  }
  await page.waitForTimeout(200);await page.screenshot({path:join(out,type+'-aim.png')});
  const b=await page.evaluate(()=>window.__viewQA.pose('reload'));assert.deepEqual(b.before,b.after);assert.ok(b.pose.reload>.9&&Math.abs(b.rotation[2])>.15);
  await page.waitForTimeout(200);await page.screenshot({path:join(out,type+'-reload.png')});
  const neutral=await page.evaluate(()=>window.__viewQA.pose('reduced-idle'));
  const c=await page.evaluate(()=>window.__viewQA.pose('reduced'));assert.deepEqual(c.before,c.after);
  assert.ok(c.pose.reload>.9&&c.rotation.every((v,i)=>Math.abs(v-neutral.rotation[i])<1e-5));
  assert.equal(await page.evaluate(()=>window.__viewQA.kick()),1);
  results.push({...r,aim:a,reload:b,reduced:c});
 }
 const initial=await page.evaluate(()=>window.__viewQA.liveSetup());
 await page.keyboard.press('r');
 await page.waitForFunction(()=>{const s=window.__viewQA.liveSnapshot();return s.reloading&&s.progress>25&&s.pose.reload>.35;},{},{timeout:20000});
 const mid=await page.evaluate(()=>window.__viewQA.liveSnapshot());
 assert.equal(mid.ammo,initial.ammo);assert.ok(mid.pose.reload>.35);
 await page.screenshot({path:join(out,'pistol-live-reload.png')});
 await page.waitForFunction(()=>{const s=window.__viewQA.liveSnapshot();return !s.reloading&&s.ammo>3&&s.pose.reload<.05;},{},{timeout:25000});
 const done=await page.evaluate(()=>window.__viewQA.liveSnapshot());
 assert.equal(done.ammo+done.reserve,initial.ammo+initial.reserve);
 const fired=await page.evaluate(()=>window.__viewQA.liveFire());
 assert.equal(fired.ammo,done.ammo-1);assert.equal(fired.pose.kick,1);
 writeFileSync(join(out,'weapon-live.json'),JSON.stringify({initial,mid,done,fired},null,2));
 console.log('Actual reload input and visual kick PASS',JSON.stringify({initial,mid,done,fired}));
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 writeFileSync(join(out,'weapon-visual.json'),JSON.stringify(results,null,2));
 console.log(JSON.stringify(results.map(x=>({type:x.type,visual:x.visual,pickup:x.pickup,legacy:x.legacy,shared:x.shared,fov:x.aim.fov}))));
 console.log('Weapon visual QA PASS');
}catch(error){await captureBrowserFailure(browser,'weapon-visual');throw error;}
finally{await browser.close();}

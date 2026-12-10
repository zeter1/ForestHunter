import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {observePage,captureBrowserFailure,installSafePointerLock,nativePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errors=[];const page=await browser.newPage({viewport:{width:800,height:450}});
await installSafePointerLock(page.context());
observePage(page,errors);
console.log('Pointer Lock:',nativePointerLock?'native CI':'simulated; no desktop cursor capture');
console.log('Chromium:',browser.version());
const snapshot=()=>page.evaluate(()=>window.__combatQA.snapshot());
const aim=(y=.91)=>page.evaluate(y=>window.__combatQA.aim(y),y);
const fire=()=>page.evaluate(()=>window.__combatQA.direct());
try{
 // The test isolates geometry and enemy movement but calls actual runtime/input handlers.
 // Hooks are added only to the intercepted browser response, never to production code.
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`
init();
const rocketBlasts=[];
const originalExplosion=FX.explosion;
FX.explosion=function(pos){
 rocketBlasts.push({position:pos.toArray(),damage:boars[0]?.hp,propHp:_propMeshes[0]?.userData.prop.hp});
 originalExplosion.call(this,pos);
};
window.__combatQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);}
  boars=[];_boarMeshes=[];_treeColliders.length=0;structureBoxes.length=0;_propMeshes=[];
  // Random contracts can grant XP and interrupt reload with a level-up dialog.
  contract=null;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);camera.rotation.set(0,0,0);camera.position.set(0,0,0);
  const b=new Boar(new THREE.Vector3(0,0,-10),1,false,'normal');boars.push(b);b.update=()=>{};b.mesh.rotation.set(0,0,0);b.mesh.updateMatrixWorld(true);
  P.weapons[P.curWeapon].spread=0;P.critChance=0;setQuality('low');
  return b.hp;
 },
 aim:(y=.91)=>{
  playerObj.rotation.set(0,0,0);camera.rotation.set(Math.atan2(y-CFG.playerHeight,10),0,0);camera.position.set(0,0,0);
  setAimState(false);P.weapons[P.curWeapon].lastShot=-10000;
 },
 snapshot:()=>({fov:camera.fov,aiming:P.aiming,weapon:P.weapons[P.curWeapon].type,hp:boars[0]?.hp,ammo:P.weapons[P.curWeapon].curAmmo,reserve:P.weapons[P.curWeapon].totalAmmo,reloading:P.weapons[P.curWeapon].reloading,reloadLeft:P.weapons[P.curWeapon].reloadLeft,paused:gamePaused,locked:!!document.pointerLockElement,over:gameOver,level:P.level,shots:P.shotCount,kills:P.kills,score:P.score,xp:P.xp,headshots:P.headshots,propHp:_propMeshes[0]?.userData.prop?.hp}),
 direct:()=>{shootOnce=true;shoot();},
 obstacle:(active)=>{_treeColliders.length=0;if(active)_treeColliders.push({x:0,z:-5,r:.9,h:4});},
 prop:(active)=>{
  for(const m of _propMeshes)scene.remove(m);_propMeshes=[];
  if(active){const m=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial({color:0xaa0000}));m.position.set(0,1,-5);const prop={mesh:m,hp:95,maxHp:95,exploded:false,position:m.position.clone()};m.userData.prop=prop;scene.add(m);m.updateMatrixWorld(true);_propMeshes.push(m);}
 },
 turn:()=>{boars[0].mesh.rotation.y=Math.PI;boars[0].mesh.updateMatrixWorld(true);},
 weapon:type=>{let w=P.weapons.find(x=>x.type===type);if(!w){w=mkWeapon(type);w.model=wmodel(type);w.model.visible=false;camera.add(w.model);P.weapons.push(w);}switchWeapon(P.weapons.indexOf(w));w.spread=0;},
 rocketState:()=>({
  frame:_frameN, remaining:rockets[0]?.remaining??null, damage:boars[0]?.hp,
  propHp:_propMeshes[0]?.userData.prop.hp, blasts:rocketBlasts.slice(), blast:FX.explosionLightPool.some(light=>light.active),
 }),
 launchRocketCase:()=>{
  rocketBlasts.length=0;
  for(const mesh of _propMeshes){scene.remove(mesh);disposeObject3D(mesh,true);}
  window.__combatQA.weapon('bazooka');window.__combatQA.setup();
  const target=boars[0];
  target.hp=target.maxHp=1800;target.mesh.position.set(2,7,-28);target.mesh.updateMatrixWorld(true);
  playerObj.position.set(0,8,0);
  camera.rotation.set(0,0,0);
  P.weapons[P.curWeapon].lastShot=-10000;P.weapons[P.curWeapon].curAmmo=1;
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.MeshBasicMaterial());
  mesh.position.set(0,8,-28);mesh.updateMatrixWorld(true);scene.add(mesh);
  mesh.userData.prop={mesh,hp:1000,maxHp:1000,exploded:false,position:mesh.position.clone()};
  _propMeshes.push(mesh);
  window.__combatQA.direct();
 },
 moveRocketTarget:()=>{
  const mesh=_propMeshes[0];mesh.position.x=12;mesh.userData.prop.position.copy(mesh.position);mesh.updateMatrixWorld(true);
 },
 setAmmo:(n)=>{P.weapons[P.curWeapon].curAmmo=n;},
 miss:()=>{camera.rotation.set(0,Math.PI/2,0);P.weapons[P.curWeapon].lastShot=-10000;},
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 const initial=await page.evaluate(()=>{window.__combatQA.setup();window.__combatQA.aim();return window.__combatQA.snapshot()});
 let directError=null;
 try{await fire();}catch(e){directError=e.message;console.error('DIRECT',directError);}
 const after=await snapshot();
 console.log('Initial',JSON.stringify(initial),'After',JSON.stringify(after));
 assert.equal(directError,null,'actual runtime hit should not throw');
 assert.ok(Math.abs((initial.hp-after.hp)-42*1.8)<1e-8,'headshot damage');
 assert.equal(after.ammo,initial.ammo-1);assert.equal(after.headshots,1);assert.equal(await page.locator('#crosshair').count(),0);
 // Press and release in the same JS task; no animation frame between events.
 await aim();
 await page.evaluate(()=>{document.dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true}));document.dispatchEvent(new MouseEvent('mouseup',{button:0,bubbles:true}));});
 const quick=await snapshot();console.log('Quick click',JSON.stringify(quick));
 assert.equal(quick.shots,after.shots+1);assert.ok(quick.hp<after.hp);
 // A closer solid obstacle must absorb the shot rather than damage the enemy.
 await page.evaluate(()=>window.__combatQA.obstacle(true));await aim();await fire();
 const blocked=await snapshot();assert.equal(blocked.hp,quick.hp);assert.equal(blocked.ammo,quick.ammo-1);
 await page.evaluate(()=>{window.__combatQA.obstacle(false);window.__combatQA.prop(true)});await aim();await fire();
 const prop=await snapshot();assert.equal(prop.hp,blocked.hp);assert.equal(prop.propHp,53);
 await page.evaluate(()=>{window.__combatQA.prop(false);window.__combatQA.turn()});await aim(.74);await fire();
 const body=await snapshot();assert.equal(body.hp,prop.hp-42);assert.equal(body.headshots,prop.headshots);
 // A miss consumes one round but does not award damage or headshots.
 await page.evaluate(()=>window.__combatQA.miss());await fire();
 const miss=await snapshot();assert.equal(miss.hp,body.hp);assert.equal(miss.ammo,body.ammo-1);assert.equal(miss.headshots,body.headshots);
 // Real browser mouse input: hold a semi-automatic weapon for > one fire interval.
 await aim(.74);await page.mouse.down();await page.waitForTimeout(420);await page.mouse.up();
 const held=await snapshot();assert.equal(held.shots,miss.shots+1);assert.equal(held.hp,miss.hp-42);
 // Kill with repeated aimed shots; verify score and XP are awarded once.
 for(let i=0;i<5&&((await snapshot()).hp>0);i++){await aim(.74);await fire();}
 const killed=await snapshot();assert.equal(killed.hp,0);assert.equal(killed.kills,1);assert.equal(killed.score,100);assert.ok(killed.xp>0);
 console.log('Obstacle, prop, body hit, miss, held semi-auto and kill/score/XP PASS',JSON.stringify(killed));
 // Automatic input and magazine/reload flow use real browser mouse events.
 await page.evaluate(()=>{window.__combatQA.weapon('smg');window.__combatQA.setup();window.__combatQA.aim();window.__combatQA.setAmmo(3);});
 const autoStart=await snapshot();await page.mouse.down();
 await page.waitForFunction(shots=>window.__combatQA.snapshot().shots>=shots+3,autoStart.shots,{timeout:5000});
 await page.mouse.up();const autoEnd=await snapshot();assert.equal(autoEnd.shots,autoStart.shots+3);assert.equal(autoEnd.ammo,0);assert.equal(autoEnd.reloading,true);
 console.log('Reload start',JSON.stringify(autoEnd));
 try{await page.waitForFunction(()=>!window.__combatQA.snapshot().reloading,{},{timeout:30000});}catch(e){console.error('Reload timeout state',JSON.stringify(await snapshot()));throw e;}
 const loaded=await snapshot();assert.equal(loaded.ammo,30);assert.equal(loaded.reserve,autoStart.reserve-30);assert.equal(loaded.shots,autoEnd.shots);
 // Aim must follow the selected weapon, including actual keyboard and wheel input.
 await page.evaluate(()=>window.__combatQA.weapon('sniper'));
 await page.keyboard.press('Digit2');
 await page.mouse.down({button:'right'});
 assert.equal((await snapshot()).fov,65);assert.equal((await snapshot()).aiming,true);
 await page.keyboard.press('Digit3');
 const sniperAim=await snapshot();console.log('Aim after switching',JSON.stringify(sniperAim));
 assert.equal(sniperAim.weapon,'sniper');assert.equal(sniperAim.aiming,true);assert.equal(sniperAim.fov,14);assert.equal(sniperAim.shots,loaded.shots);
 assert.equal(await page.locator('#crosshair').count(),0);
 await page.evaluate(()=>window.__combatQA.miss());
 await page.mouse.down();await page.mouse.up();
 const scopedShot=await snapshot();
 assert.equal(scopedShot.shots,sniperAim.shots+1);assert.equal(scopedShot.ammo,sniperAim.ammo-1);
 await page.mouse.wheel(0,100);
 await page.waitForFunction(()=>window.__combatQA.snapshot().weapon==='pistol');
 assert.equal((await snapshot()).fov,65);assert.equal((await snapshot()).aiming,true);
 await page.mouse.up({button:'right'});
 assert.equal((await snapshot()).fov,75);assert.equal((await snapshot()).aiming,false);
 await page.mouse.down({button:'right'});assert.equal((await snapshot()).fov,65);
 await page.keyboard.press('Digit3');assert.equal((await snapshot()).fov,14);
 console.log('Iron sights, SVD scope, scoped shot, switching and release PASS');
 await page.evaluate(()=>document.exitPointerLock());await page.locator('#pause-screen').waitFor({state:'visible'});
 assert.equal((await snapshot()).fov,75);assert.equal((await snapshot()).aiming,false);
 await page.mouse.up({button:'right'});
 await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true})));
 assert.equal((await snapshot()).shots,scopedShot.shots);
 assert.deepEqual(errors,[]);
 console.log('Automatic fire, reload and no shots while paused PASS',JSON.stringify(loaded));
 // A rocket must update against current geometry, and its effects must stop during pause.
 await page.locator('#resume-btn').click();
 await page.waitForFunction(()=>!window.__combatQA.snapshot().paused);
 const launch=await page.evaluate(()=>{
  window.__combatQA.launchRocketCase();
  document.exitPointerLock();
  return window.__combatQA.rocketState();
 });
 assert.ok(launch.remaining>0,'rocket starts in flight');
 assert.equal(launch.propHp,1000);assert.equal(launch.damage,1800);assert.equal(launch.blast,false);
 await page.locator('#pause-screen').waitFor({state:'visible'});
 const paused=await page.evaluate(()=>window.__combatQA.rocketState());
 await page.waitForFunction(frame=>window.__combatQA.rocketState().frame>frame+2,paused.frame);
 const stationary=await page.evaluate(()=>window.__combatQA.rocketState());
 assert.equal(stationary.remaining,paused.remaining);assert.equal(stationary.propHp,1000);assert.equal(stationary.damage,1800);
 await page.locator('#resume-btn').click();
 await page.waitForFunction(()=>window.__combatQA.rocketState().remaining===null);
 const impact=await page.evaluate(()=>window.__combatQA.rocketState());
 console.log('Rocket impact',JSON.stringify(impact));
 assert.equal(impact.blasts.length,1);
 assert.equal(impact.blasts[0].propHp,740);assert.ok(impact.blasts[0].damage<1800,'splash damage on the impact frame');
 await page.waitForFunction(()=>!window.__combatQA.rocketState().blast);
 await page.evaluate(()=>{
  window.__combatQA.launchRocketCase();
  window.__combatQA.moveRocketTarget();
 });
 await page.waitForFunction(()=>window.__combatQA.rocketState().remaining===null);
 const missRocket=await page.evaluate(()=>window.__combatQA.rocketState());
 assert.equal(missRocket.propHp,1000);assert.equal(missRocket.damage,1800);assert.equal(missRocket.blasts.length,0);
 console.log('Rocket flight, paused travel, simultaneous hit/blast damage and moving target PASS');
 console.log('Combat browser regression PASS');
}catch(error){await captureBrowserFailure(browser,'combat');throw error;}finally{await browser.close();}

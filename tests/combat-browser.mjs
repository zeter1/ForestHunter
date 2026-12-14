import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {observePage,captureBrowserFailure,installSafePointerLock,nativePointerLock,combatQAArgs,installCombatQASeed,combatRendererHook,reportCombatRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:combatQAArgs(['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])});
const errors=[];const page=await browser.newPage({viewport:{width:800,height:450}});
await installSafePointerLock(page.context());
await installCombatQASeed(page);
observePage(page,errors);
console.log('Pointer Lock:',nativePointerLock?'native CI':'simulated; no desktop cursor capture');
console.log('Chromium:',browser.version());
const snapshot=()=>page.evaluate(()=>window.__combatQA.snapshot());
const aim=(y=.91)=>page.evaluate(y=>window.__combatQA.aim(y),y);
const settle=()=>page.waitForFunction(()=>window.__combatQA.settled());
const fire=async()=>{await page.evaluate(()=>window.__combatQA.direct());await settle();};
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
FX.explosion=function(pos,...args){
 rocketBlasts.push({position:pos.toArray(),damage:boars[0]?.hp,propHp:_propMeshes[0]?.userData.prop.hp});
 originalExplosion.call(this,pos,...args);
};
// Save a real forest instance before the isolated combat fixtures clear the list.
const testTree=_treeColliders.find(t=>Math.max(Math.abs(t.x),Math.abs(t.z))<110&&
  !_treeColliders.some(c=>c!==t&&Math.hypot(c.x-t.x,c.z-t.z)<6));
window.__combatQA={
 treeBreak:()=>{
  const {x,z,impact}=testTree,base=environment.groundHeight(x,z);
  _treeColliders.length=0;_treeColliders.push(testTree);
  const height=2*(impact.transform.elements[13]-base),cut=height*.64;
  const ray=y=>new THREE.Raycaster(new THREE.Vector3(x,base+y,z+4),new THREE.Vector3(0,0,-1),0,6);
  const shoot=rc=>{
    const hit=traceShot(rc,6,true,true,false,true);
    if(hit.first.type!=='obstacle'||hit.obstacle.receiver!==impact)throw Error('Missing trunk');
    launchRocket(rc,rc.ray.origin,260,false,7,520);
    for(let i=0;i<20&&rockets.length;i++)advanceRockets(.01);
    FX.update(.02);
  };
  const fires=()=>scene.children.filter(m=>m.visible&&m.name==='grom-fire').map(m=>m.position.y-m.scale.y*.25-base);
  const near=(a,b)=>Math.abs(a-b)<.025;
  shoot(ray(cut));
  const stump=scene.getObjectByName('tree-standing'),top=scene.getObjectByName('tree-falling');
  const contact=!!stump&&!!top&&near(stump.position.y-base,cut)&&fires().length===2&&fires().every(y=>near(y,cut));
  FX.update(4);
  const landed=top.position.y<base+1&&fires().some(y=>near(y,cut))&&fires().some(y=>y<1.5);
  FX.update(17);
  const out=!fires().length;
  FX.update(10);
  const gap=!firstObstacleHit(ray(cut+.4).ray,6,true,true)&&!top.parent&&!!stump.parent;
  const cap=impact.section.mesh.geometry.attributes.position;
  const centre=new THREE.Vector3(),v=new THREE.Vector3();let n=0;
  for(let i=0;i<cap.count;i++)if(cap.getY(i)===cap.getY(cap.count-1)){
    centre.add(v.fromBufferAttribute(cap,i));n++;
  }
  centre.divideScalar(n).applyMatrix4(impact.transform);centre.y+=2;
  for(let i=0;i<2;i++)shoot(new THREE.Raycaster(centre,new THREE.Vector3(0,-1,0),0,6));
  const endGrain=!scene.getObjectByName('tree-falling')&&fires().length===1&&near(fires()[0],cut);
  shoot(ray(.73));
  const recut=!stump.parent&&!_treeColliders.includes(testTree)&&fires().every(y=>near(y,.73));
  FX.update(31);
  return {contact,landed,out,gap,endGrain,recut,clean:!scene.getObjectByName('tree-standing')&&!scene.getObjectByName('tree-falling')&&!fires().length};
 },
 collapseShop:()=>{
  const site=shops[0],{x,z,base}=site;
  const origin=new THREE.Vector3(x,base+1.6,z+9);
  const direction=new THREE.Vector3(0,0,-1);
  const ray=new THREE.Raycaster(origin,direction,0,12);
  const doorway=new THREE.Vector3(x,base,z+3.5);
  const doorProof={initialAngle:site.door.angle,initialBlocked:isBlocked(doorway)};
  // Shops now start open. This collapse scenario requires a closed doorway.
  site.door.target=0;setShopDoorAngle(site.door,0);
  doorProof.closedAngle=site.door.angle;
  const wasBlocked=isBlocked(doorway);
  launchRocket(ray,origin,260,false,7,520);
  for(let i=0;i<20&&rockets.length;i++)advanceRockets(.01);
  FX.update(.1);
  const fire=scene.children.find(m=>m.visible&&m.name==='grom-fire');
  const ruins=FX.ruins[0],parts=ruins?.root.userData.parts;
  // One material may also be used by shelves, awnings and walls.
  const roof=ruins.batches.flatMap(m=>m.userData.roofIndices.map(i=>({m,i})));
  const heights=()=>roof.map(({m,i})=>m.instanceMatrix.array[i*16+13]);
  const flames=()=>scene.children.filter(m=>m.visible&&m.name==='grom-fire').length;
  const advance=seconds=>{for(let i=0;i<seconds*30;i++)FX.update(1/30);};
  const probe=new THREE.Ray(new THREE.Vector3(x+3,site.top+4,z-2),new THREE.Vector3(0,-1,0));
  const original=heights();
  const side=new THREE.Ray(new THREE.Vector3(x+8,base+1.5,z),new THREE.Vector3(-1,0,0));
  const before=arrows.length;
  window.__combatQA.weapon('crossbow');
  if(!firstObstacleHit(side,6,true)?.receiver?.ruin)throw Error('Missing burning wall');
  launchArrow(side,side.origin,1,false,10);
  for(let i=0;i<20&&arrows.length>before;i++)advanceArrows(.01);
  if(arrows.length!==before)throw Error('Arrow stuck to burning wall');
  const answer={
    wasBlocked,clear:!isBlocked(new THREE.Vector3(x,base,z+3.5)),
    removed:!site.mesh.parent&&!shops.includes(site)&&!shopWalls.some(w=>w.impact.site===site),
    anchored:!!fire&&fire.position.y-.25*fire.scale.y>base+.9&&flames()===1,
    stocked:parts.goods>20&&parts.shelf>=6&&parts.display>=6&&parts.gable===2&&!!(parts.counter&&parts.sign&&parts.door&&parts.roof&&parts.glass),
    solid:ruins.roofContact(probe,6)!==null&&shopWalls.some(w=>w.impact.ruin===ruins)
  };
  advance(6);
  const mid=heights();
  answer.spread=flames()>2&&mid.some((y,i)=>y<original[i]-.5)&&mid.some((y,i)=>y===original[i]);
  advance(10);
  const rest=heights();
  answer.collapsed=rest.every((y,i)=>y<original[i]-1);
  answer.passage=ruins.roofContact(probe,6)===null&&!shopWalls.some(w=>w.impact.ruin===ruins);
  if(!answer.collapsed)throw Error('Roof heights '+JSON.stringify(rest.flatMap((y,i)=>y>=original[i]-1?[[i,original[i],y]]:[])));
  answer.charred=roof.length===parts.roof&&roof.every(({m,i})=>m.instanceColor.getX(i)<.6);
  advance(3);
  answer.settled=heights().every((y,i)=>y===rest[i])&&flames()>0;
  advance(1);
  answer.out=flames()===0;
  FX.update(11);
  return {...answer,doorProof,clean:!FX.ruins.length&&!ruins.root.parent};
 },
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
  setAimState(P.weapons[P.curWeapon].type==='pistol');P.weapons[P.curWeapon].lastShot=-10000;
 },
 lens:()=>{
  const model=P.weapons[P.curWeapon].model;
  return {power:model.opticPower?.(),live:model.liveOpticPower?.(),outer:camera.getEffectiveFOV(),
   open:model.getObjectByName('scopeReticle')?.material.uniforms.open.value};
 },
 snapshot:()=>({fov:camera.fov,aiming:P.aiming,weapon:P.weapons[P.curWeapon].type,hp:boars[0]?.hp,ammo:P.weapons[P.curWeapon].curAmmo,reserve:P.weapons[P.curWeapon].totalAmmo,reloading:P.weapons[P.curWeapon].reloading,reloadLeft:P.weapons[P.curWeapon].reloadLeft,paused:gamePaused,locked:!!document.pointerLockElement,over:gameOver,level:P.level,shots:P.shotCount,kills:P.kills,score:P.score,xp:P.xp,headshots:P.headshots,propHp:_propMeshes[0]?.userData.prop?.hp}),
 settled:()=>!pellets.length,
 direct:()=>{shootOnce=true;shoot();},
 obstacle:(active)=>{_treeColliders.length=0;if(active)_treeColliders.push({x:0,z:-5,r:.9,h:4});},
 prop:(active)=>{
  for(const m of _propMeshes)scene.remove(m);_propMeshes=[];
  if(active){const m=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial({color:0xaa0000}));m.position.set(0,1,-5);const prop={mesh:m,hp:95,maxHp:95,exploded:false,position:m.position.clone()};m.userData.prop=prop;scene.add(m);m.updateMatrixWorld(true);_propMeshes.push(m);}
 },
 turn:()=>{boars[0].mesh.rotation.y=Math.PI;boars[0].mesh.updateMatrixWorld(true);},
 weapon:type=>{let w=P.weapons.find(x=>x.type===type);if(!w){w=mkWeapon(type);w.model=wmodel(type);w.model.visible=false;camera.add(w.model);P.weapons.push(w);}switchWeapon(P.weapons.indexOf(w));w.spread=0;},
 rocketState:()=>({
  fires:scene.children.filter(m=>m.visible&&m.name==='grom-fire').map(m=>m.material.uniforms.age.value),
  volumes:scene.children.filter(m=>m.visible&&m.name==='grom-volume'&&m.isMesh&&m.material.isShaderMaterial)
    .map(m=>m.material.uniforms.age.value),
  frame:_frameN, remaining:rockets[0]?.remaining??null, damage:boars[0]?.hp,
  propHp:_propMeshes[0]?.userData.prop.hp, blasts:rocketBlasts.slice(), blast:FX.explosionLightPool.some(light=>light.active),
 }),
 upgradeBurst:()=>{
  window.__combatQA.setup();
  const active=name=>scene.children.filter(m=>m.visible&&m.name===name);
  const target=boars[0],point=target.mesh.position.clone();
  target.hp=target.maxHp=1e5;point.y+=.5;
  FX.update(1.3);
  const hp=target.hp;
  explode(point);explode(point);
  const first=active('upgrade-burst');
  const initial=first.length===1&&first[0].position.equals(point)&&first[0].scale.x<=.18;
  const damage=Math.abs(hp-target.hp-2*64*P.dmgMult)<1e-6;
  for(let i=0;i<20;i++){
    FX.update(.07);point.x+=.1;explode(point);
  }
  const sparks=active('upgrade-spark');
  const bounded=active('upgrade-burst').length===3&&sparks.length>0&&sparks.length<=24&&
    active('upgrade-burst').some(m=>m.position.equals(point))&&!FX.pool.some(p=>p.active);
  FX.update(1.3);
  const clear=!active('upgrade-burst').length&&!active('upgrade-spark').length&&!FX.explosionLightPool.some(l=>l.active);
  return {initial,damage,bounded,clear};
 },
 ageRocketEffects:seconds=>FX.blast.update(seconds,camera,menu.prefs.reduced),
 launchRocketCase:()=>{
  rocketBlasts.length=0;
  for(const mesh of _propMeshes){scene.remove(mesh);disposeObject3D(mesh,true);}
  window.__combatQA.weapon('bazooka');window.__combatQA.setup();setAimState(true);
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
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+combatRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 await reportCombatRenderer(page,browser);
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
 await settle();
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
 // Only the image inside the glass changes while the right button is down.
 const lens=()=>page.evaluate(()=>window.__combatQA.lens());
 await page.waitForFunction(()=>{
  const lens=window.__combatQA.lens();return lens.open===1&&lens.outer===65;
 });
 const first=await lens();
 assert.equal(first.power,2);
 for(const [delta,power] of [[-100,2.5],[-2000,8],[-100,8],[3000,1],[100,1],[-160,2]]){
  await page.mouse.wheel(0,delta);
  await page.waitForFunction(power=>window.__combatQA.lens().live===power,power);
  const state=await lens();
  assert.equal(state.power,power);assert.equal(state.outer,first.outer);
  assert.equal((await snapshot()).weapon,'sniper');
 }
 await page.mouse.wheel(0,-100);
 await page.waitForFunction(()=>window.__combatQA.lens().live===2.5);
 await page.mouse.up({button:'right'});
 await page.mouse.wheel(0,100);
 await page.waitForFunction(()=>window.__combatQA.snapshot().weapon==='pistol');
 assert.equal((await snapshot()).fov,75);assert.equal((await snapshot()).aiming,false);
 await page.mouse.down({button:'right'});
 await page.keyboard.press('Digit3');
 assert.equal((await lens()).power,2.5);
 await page.keyboard.press('Digit1');
 assert.equal((await snapshot()).fov,65);assert.equal((await snapshot()).aiming,true);
 await page.mouse.up({button:'right'});
 assert.equal((await snapshot()).fov,75);assert.equal((await snapshot()).aiming,false);
 await page.mouse.down({button:'right'});assert.equal((await snapshot()).fov,65);
 await page.keyboard.press('Digit3');assert.equal((await snapshot()).fov,14);
 console.log('SVD scope 1x to 8x, fixed peripheral view, scoped shot, switching and release PASS');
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
 assert.equal(impact.volumes.length,1);
 assert.ok(impact.volumes[0]>=0);
 assert.equal(impact.fires.length,1);
 assert.equal(impact.blasts[0].propHp,740);assert.ok(impact.blasts[0].damage<1800,'splash damage on the impact frame');
 await page.waitForFunction(()=>!window.__combatQA.rocketState().blast);
 await page.evaluate(()=>{
  window.__combatQA.launchRocketCase();
  window.__combatQA.moveRocketTarget();
 });
 await page.waitForFunction(()=>window.__combatQA.rocketState().remaining===null);
 const missRocket=await page.evaluate(()=>window.__combatQA.rocketState());
 assert.equal(missRocket.propHp,1000);assert.equal(missRocket.damage,1800);assert.equal(missRocket.blasts.length,0);
 await page.evaluate(()=>document.exitPointerLock());
 await page.locator('#pause-screen').waitFor({state:'visible'});
 const frozen=await page.evaluate(()=>window.__combatQA.rocketState());
 assert.equal(frozen.fires.length,1);
 await page.waitForFunction(n=>window.__combatQA.rocketState().frame>n+2,frozen.frame);
 const burn=await page.evaluate(()=>{
  const qa=window.__combatQA,paused=qa.rocketState().fires;
  qa.ageRocketEffects(19-paused[0]);
  const last=qa.rocketState().fires;
  qa.ageRocketEffects(1.01);
  return {paused,last,after:qa.rocketState().fires};
 });
 assert.deepEqual(burn.paused,frozen.fires);
 assert.ok(Math.abs(burn.last[0]-19)<1e-5);assert.deepEqual(burn.after,[]);
 console.log('Rocket fire paused, visible at 19s and gone after 20s PASS');
 const {doorProof,...collapse}=await page.evaluate(()=>window.__combatQA.collapseShop());
 console.log('Collapse doorway fixture',JSON.stringify(doorProof));
 assert.equal(doorProof.closedAngle,0);
 assert.deepEqual(collapse,{wasBlocked:true,clear:true,removed:true,anchored:true,stocked:true,solid:true,spread:true,collapsed:true,passage:true,charred:true,settled:true,out:true,clean:true});
 console.log('Shop ignition, progressive roof failure, support, stock and cleanup PASS');
 console.log('Rocket flight, paused travel, simultaneous hit/blast damage and moving target PASS');
 const tree=await page.evaluate(()=>window.__combatQA.treeBreak());
 assert.deepEqual(tree,{contact:true,landed:true,out:true,gap:true,endGrain:true,recut:true,clean:true});
 console.log('Tree fracture, both fires, top and repeated impacts, cleanup PASS');
 const upgrade=await page.evaluate(()=>window.__combatQA.upgradeBurst());
 assert.deepEqual(upgrade,{initial:true,damage:true,bounded:true,clear:true});
 console.log('Combat browser regression PASS');
}catch(error){await captureBrowserFailure(browser,'combat');throw error;}finally{await browser.close();}

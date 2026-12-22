import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])});
const page=await browser.newPage({viewport:{width:1000,height:650},deviceScaleFactor:1});
const errors=[];observePage(page,errors);
await installSafePointerLock(page.context(),true);
const worldSeed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
await page.addInitScript(seed=>{Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},worldSeed);
function assess(c){
 const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
 const failures=[];
 if(c.paused&&JSON.stringify(c.paused)!==JSON.stringify(c.hit))failures.push('pause');
 if(c.steps.some(s=>s.x<c.before.x-1e-8||Math.abs(s.z-c.before.z)>1e-8))failures.push('direction');
 if(c.dt&&c.steps.some((s,i)=>!Number.isFinite(s.floor)||s.y<s.floor-1e-6||s.x-(i?c.steps[i-1]:c.hit).x>2*c.expected*c.dt/.20+.001))failures.push('step');
 if(c.dt&&Math.abs(distance(c.before,c.steps[Math.ceil(.4/c.dt)-1])-c.expected)>.001)failures.push('late');
 if(distance(c.before,c.hit)>1e-8)failures.push('instant-xz');
 if(c.hit.vy!==17||c.hit.ground||c.hit.hp!==c.before.hp)failures.push('vertical-or-hp');
 if([c.hit,...c.steps].some(s=>s.yaw!==c.before.yaw||s.pitch!==c.before.pitch))failures.push('orientation');
 if(Math.abs(distance(c.before,c.steps.at(-1))-c.expected)>.001)failures.push('endpoint');
 const points=[c.before,c.hit,...c.steps];
 if(points.slice(1).some((b,i)=>{const a=points[i],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
 const t=l?Math.max(0,Math.min(1,((c.obstacle?.x-a.x)*dx+(c.obstacle?.z-a.z)*dz)/l)):0;
 return (c.obstacle&&Math.hypot(a.x+t*dx-c.obstacle.x,a.z+t*dz-c.obstacle.z)<c.obstacle.r-1e-8)||Math.abs(b.x)>240+1e-8||Math.abs(b.z)>240+1e-8;}))failures.push('sweep');
 if(c.expected>.001&&points.slice(2).filter((s,i)=>distance(points[i+1],s)>1e-8).length<2)failures.push('multi-step');
 return failures;
}
try{
 await page.route('**/src/game/runtime.js',async route=>{
 const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
 assert.equal(source.split(marker).length,2);
 const raf='requestAnimationFrame(animate);';
 assert.equal(source.split(raf).length,2);
 const hook=`init();
window.__temporalKnockQA=()=>{
 gamePaused=true;for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}boars=[];_boarMeshes=[];
 setQuality('medium',true);environment.weather().setTarget('clear',0);scene.updateMatrixWorld(true);
 const pos=(x,z)=>new THREE.Vector3(x,0,z);
 const colliders=[..._treeColliders.map(c=>({x:c.x,z:c.z,r:1.6})),...structureBoxes.map(c=>({x:c.x,z:c.z,r:c.r}))];
 const gap=(a,b,c)=>{const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.z-a.z)*dz)/l)):0;return Math.hypot(a.x+t*dx-c.x,a.z+t*dz-c.z)-c.r;};
 const tree=colliders.find(c=>c.r===1.6&&Math.abs(c.x)<100&&Math.abs(c.z)<100&&colliders.every(q=>q===c||gap(pos(c.x-8,c.z),pos(c.x+12,c.z),q)>.1));
 if(!tree)throw Error('Missing isolated tree');
 const terrain=scene.getObjectByName('forest-ground'),ray=new THREE.Raycaster();
 const surfaces=[terrain,scene.getObjectByName('shore-bed')];
 if(environment.weather().winter)surfaces.push(scene.getObjectByName('frozen-sea'));
 const support=()=>{const p=playerObj.position;ray.set(new THREE.Vector3(p.x,40,p.z),new THREE.Vector3(0,-1,0));return ray.intersectObjects(surfaces,true)[0].point.y+CFG.playerHeight;};
 const snap=()=>({x:playerObj.position.x,y:playerObj.position.y,z:playerObj.position.z,yaw:playerObj.rotation.y,pitch:camera.rotation.x,hp:P.hp,vy:P.vel.y,ground:P.onGround,descent:Boolean(P.descentActor),floor:support(),grace:P.damageGrace});
 const run=(name,start,power,expected,obstacle=null,hz=60,useFallback=false)=>{
  keys={};jumpQueued=false;P.hp=P.maxHp;P.damageGrace=0;P.descentActor=null;P.vel.y=0;P.onGround=true;
  playerObj.position.copy(start);playerObj.position.y=playerFloorHeight(start.x,start.z);playerObj.rotation.y=.37;camera.rotation.x=-.19;playerObj.updateMatrixWorld(true);
  if(useFallback){playerObj.rotation.y=Math.PI/2;camera.rotation.x=Math.PI/2;playerObj.updateMatrixWorld(true);}
  const before=snap();gamePaused=false;
  try{playerKnockback(useFallback?start:start.clone().add(pos(-2,0)),power,17);const hit=snap(),steps=[];gamePaused=true;updatePlayer(.1);const paused=snap();gamePaused=false;
    for(let i=0;i<2*hz;i++){updatePlayer(1/hz);steps.push(snap());}return {name,before,hit,paused,steps,expected,obstacle,dt:1/hz};}
  finally{gamePaused=true;}
 };
 const cases=[...[10,15,20,30,120,144].map(hz=>run('free-'+hz,pos(0,0),3.5,3.5,null,hz)),
 run('vertical-fallback',pos(0,0),3.5,3.5,null,60,true),run('free',pos(0,0),3.5,3.5),run('tree-cross',pos(tree.x-4.5,tree.z),9,4.5-tree.r,tree),run('shore',pos(197,0),9,9),run('world-edge',pos(239,0),9,1)];
 // Exercise the real frame loop at fixed raw gaps. Suppress only its
 // recursive scheduling while a synchronous fixture owns the clock.
 const stalls=[],delta=clock.getDelta,weapon=P.weapons[P.curWeapon];
 window.__manualFrame=true;
 try{
  for(const ms of [100,250,500,1000,2000]){
    const beforeTime=runSeconds,ammo=weapon.curAmmo,score=P.score,hp=P.hp;
    keys={};shooting=shootOnce=false;P.knockback=null;
    playerObj.position.set(0,playerFloorHeight(0,0),0);P.onGround=true;P.vel.y=0;
    P.damageGrace=.6;gamePaused=false;clock.getDelta=()=>ms/1000;
    playerKnockback(pos(-2,0),3.5,17);
    animate();
    const after=snap(),elapsed=runSeconds-beforeTime;
    gamePaused=true;animate();
    if(JSON.stringify(snap())!==JSON.stringify(after)||runSeconds!==beforeTime+elapsed)throw Error('paused simulation advanced');
    if(weapon.curAmmo!==ammo||P.score!==score||P.hp!==hp)throw Error('unexpected gameplay event');
    stalls.push({ms,elapsed,after,ammo,score});
  }
 }finally{clock.getDelta=delta;window.__manualFrame=false;P.knockback=null;}
 gamePaused=false;keys={ArrowUp:true};P.hp=100;P.armor=0;P.damageGrace=0;P.vel.y=0;P.onGround=true;
 playerObj.position.set(0,playerFloorHeight(0,0),0);playerObj.rotation.y=0;camera.rotation.x=0;
 const source=pos(-2,0);
 playerTakeDmg(10,source,true);const damaged=P.hp;playerTakeDmg(10,source,true);
 if(damaged!==90||P.hp!==damaged||P.damageGrace<=0)throw Error('damage or grace');
 playerKnockback(source,2,7.5);updatePlayer(.05);
 const mid=snap();
 if(mid.x<=0||mid.x>=2||mid.z>=0||mid.ground)throw Error('movement with impulse');
 keys={};playerKnockback(playerObj.position.clone().add(pos(2,0)),1,10);
 for(let i=0;i<30;i++)updatePlayer(1/60);
 const end=snap();
 if(Math.abs(end.x-mid.x+1)>.001||Math.abs(end.z-mid.z)>.001||P.knockback)throw Error('stale impulse');
 playerKnockback(source,2,7.5);playerDie(source);updatePlayer(.1);
 if(P.knockback||!gameOver)throw Error('death cleanup');
 return {cases,stalls};
};
}`;
 await route.fulfill({response,body:source.replace(raf,"if(!window.__manualFrame)"+raf).replace(marker,hook.replace('init();','init();'+String.fromCharCode(10)+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 if(process.env.FOREST_ACTOR_HARDWARE==='1')await reportActorRenderer(page,browser);
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const {cases,stalls}=await page.evaluate(()=>window.__temporalKnockQA());
 // Self-check the independent oracle on idealized, not production, traces.
 const sample=(x,z=0)=>({x,z,yaw:0,pitch:0,hp:100,vy:17,ground:false});
 const good={before:sample(0),hit:sample(0),steps:[sample(1),sample(2),sample(3)],expected:3};
 assert.deepEqual(assess(good),[]);
 const weak={...good,steps:[sample(.5),sample(1),sample(1.5)]};
 const crossing={...good,obstacle:{x:1.5,z:0,r:.25}};
 const teleport={...good,hit:sample(3),steps:[sample(3),sample(3)]};
 const backwards={...good,steps:[sample(-1),sample(-2),sample(-3)]};
 assert.ok(assess(backwards).includes('direction'));
 const controls={weak:assess(weak),crossing:assess(crossing),teleport:assess(teleport)};
 assert.ok(controls.weak.includes('endpoint'));assert.ok(controls.crossing.includes('sweep'));assert.ok(controls.teleport.includes('instant-xz')&&controls.teleport.includes('multi-step'));
 const failures=cases.map(c=>({name:c.name,failures:assess(c),jump:Math.hypot(c.hit.x-c.before.x,c.hit.z-c.before.z),expected:c.expected}));
 writeFileSync(join(out,'knockback-temporal.json'),JSON.stringify({worldSeed,cases,stalls,failures,controls,errors,browser:browser.version()},null,2));
 console.log(JSON.stringify({failures,controls,errors}));
 for(const {elapsed,after} of stalls){
   assert.ok(Math.abs(elapsed-.1)<1e-8&&Math.abs(after.grace-.5)<1e-8);
   assert.ok(Math.abs(after.x-3.5*5/9)<.001&&after.y>=after.floor);
   assert.ok(Math.abs(after.vy-stalls[0].after.vy)<1e-8);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failures.filter(c=>c.failures.length),[]);
}catch(error){await captureBrowserFailure(browser,'knockback-temporal');throw error;}
finally{await browser.close();}

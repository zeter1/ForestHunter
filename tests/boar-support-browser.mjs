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
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
const ground=scene.getObjectByName('forest-ground'),rc=new THREE.Raycaster(),defs=ForestHunter.assets.boar.bones;
function terrainY(x,z){
 rc.set(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0));
 // The coarse faces at wells have been replaced by finer child meshes.
 const hit=rc.intersectObject(ground,true)[0];
 if(!hit)throw Error('Missing ground at '+[x,z]+', well='+environment.field().atWell(x,z));
 return hit.point.y;
}
let enemy=null;
function playerStep(dt){const paused=gamePaused;gamePaused=false;try{updatePlayer(dt);}finally{gamePaused=paused;}}
const sites=[[87,-54],[-87,54]];
function cleanup(){if(!enemy)return;enemy.removed=true;boars=boars.filter(b=>b!==enemy);scene.remove(enemy.mesh);_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==enemy);disposeObject3D(enemy.mesh,true);enemy=null;}
window.__boarSupportQA={
 contract(){
  const errors=[];const size=CFG.worldSize,cells=CFG.groundCells,step=size/cells;
  for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++)for(const [a,b] of [[0,0],[.2,.3],[.8,.7],[.4,.6]]){if(i+a>cells||j+b>cells)continue;const x=Math.max(-size/2+.00001,Math.min(size/2-.00001,-size/2+(i+a)*step)),z=Math.max(-size/2+.00001,Math.min(size/2-.00001,-size/2+(j+b)*step));const y=terrainY(x,z);errors.push(Math.abs(y-environment.groundHeight(x,z)));}
  const cases=[];for(const [x,z] of sites){const y=terrainY(x,z);playerObj.position.set(x,CFG.playerHeight,z);P.vel.y=0;P.onGround=true;keys={};playerStep(.1);const playerError=playerObj.position.y-y-CFG.playerHeight;const ray=new THREE.Ray(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0));const hit=firstObstacleHit(ray,20);playerObj.rotation.set(0,0,0);camera.rotation.set(0,0,0);playerObj.updateMatrixWorld(true);const placed=placeDeployable('trap');const d=deployables.at(-1);const deployError=placed?d.mesh.position.y-terrainY(d.mesh.position.x,d.mesh.position.z)-.012:null;if(placed)removeDeployable(d);cases.push({x,z,y,playerError,groundError:hit?.kind==='ground'?hit.point.y-y:null,deployError});}
  return {oracleSamples:errors.length,oracleMax:Math.max(...errors),cases};
 },
 setup(){
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
  gamePaused=true; // isolate direct fixtures from the live RAF, not from production functions
  for(const w of P.weapons)w.model.visible=false;
  setQuality('medium',true);environment.weather().setTarget('clear',0);scene.updateMatrixWorld(true);
  const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
  return {renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION),sites:sites.map(([x,z])=>({x,z,y:terrainY(x,z)}))};
 },
 probe(index,key){
  cleanup();const [x,z]=sites[index],y=terrainY(x,z);
  enemy=new Boar(new THREE.Vector3(x,0,z),1,key==='boss',key==='boss'?null:key);
  if(enemy.mesh.children.some(child=>child.isSprite))throw Error("Unexpected boar overhead sprite");
  playerObj.position.set(x,y+1.6,z+(key==='boss'?7:4.5));playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.18,0,0);
  environment.updateEnvironmentVisuals(0);
  function measure(phase){
    scene.updateMatrixWorld(true);
    const v=enemy.visual,feet=[];
    // Same authored local hoof contact as tests/model-animation-visual-browser.mjs,
    // but measure the transformed world point against the real terrain triangle.
    for(let i=0;i<4;i++){const up=2+2*i,lo=up+1,hip=defs[up][2],knee=defs[lo][2];
     const foot=new THREE.Vector3(0,.035-knee[1],hip[2]+.079-knee[2]);v.bones[lo].localToWorld(foot);
     const support=terrainY(foot.x,foot.z);feet.push({position:foot.toArray(),support,clearance:foot.y-support});
    }
    const proxies=[];enemy.mesh.traverse(m=>{if(m.userData.hitZone){const bb=new THREE.Box3().setFromObject(m);proxies.push({zone:m.userData.hitZone,bottom:bb.min.y,top:bb.max.y});}});
    return {phase,root:enemy.mesh.position.toArray(),scale:enemy.mesh.scale.toArray(),lod:v.pose.lod,feet,proxies};
  }
  const spawn=measure('spawn');enemy.stunTimer=1;enemy.update(.05,playerObj.position);const stun=measure('stun');
  enemy.visual.setLod(160,'medium',0);const far=measure('far');enemy.visual.setLod(3,'medium',0);
  scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return {index,key,x,z,y,spawn,stun,far};
 },
 movement(index,key){
  cleanup();const [x,z]=sites[index],y=terrainY(x,z);
  const p=playerObj.position;const eye=CFG.playerHeight;
  p.set(x,y+eye,z);P.vel.y=0;P.onGround=true;playerObj.rotation.set(0,0,0);camera.rotation.set(0,0,0);
  camera.position.set(0,0,0);playerObj.updateMatrixWorld(true);
  let playerError=0,groundedFrames=0,walkDistance=0,terrainMin=y,terrainMax=y;
  for(const actions of [['up'],['down'],['up','right'],['down','left']]){
   keys={};for(const action of actions)keys[menu.prefs.keys[action]]=true;
   for(let i=0;i<8;i++){const prev=p.clone();playerStep(.1);const h=terrainY(p.x,p.z);playerError=Math.max(playerError,Math.abs(p.y-h-eye));terrainMin=Math.min(terrainMin,h);terrainMax=Math.max(terrainMax,h);groundedFrames+=Number(P.onGround&&P.vel.y===0);walkDistance+=Math.hypot(p.x-prev.x,p.z-prev.z);}
  }
  keys={};jumpQueued=true;playerStep(.1);let apex=0,landed=false,minJumpClearance=Infinity;
  for(let i=0;i<40;i++){playerStep(.1);const h=p.y-terrainY(p.x,p.z)-eye;apex=Math.max(apex,h);minJumpClearance=Math.min(minJumpClearance,h);if(P.onGround){landed=true;break;}}
  const jump={apex,landed,minJumpClearance};
  const kbStart=p.clone();playerKnockback(p.clone().add(new THREE.Vector3(-1,0,0)),1,7.5);const kbVelocity=P.vel.y,kbAirborne=!P.onGround;
  for(let i=0;i<40&&!P.onGround;i++)playerStep(.1);
  const knockback={velocity:kbVelocity,airborne:kbAirborne,landed:P.onGround,displacement:Math.hypot(p.x-kbStart.x,p.z-kbStart.z),error:p.y-terrainY(p.x,p.z)-eye};
  // Isolated fixture calls the unmodified production state machine and movement/collision path.
  enemy=new Boar(new THREE.Vector3(x,0,z),1,key==='boss',key==='boss'?null:key);boars.push(enemy);
  enemy.state=BS.CHASE;enemy.chargeCooldown=1e6;
  p.set(x+(index?-14:14),0,z+(index?14:-14));p.y=terrainY(p.x,p.z)+eye;P.damageGrace=1e6;
  let rootError=0,stanceMin=Infinity,stanceMax=-Infinity,swingMin=Infinity,stanceSamples=0,swingSamples=0,dist=0,worstStance=null;
  const walkOffsets=[0,.5,.75,.25];
  for(let frame=0;frame<16;frame++){
   const prev=enemy.mesh.position.clone();enemy.update(.1,p);const ep=enemy.mesh.position;
   dist+=Math.hypot(ep.x-prev.x,ep.z-prev.z);rootError=Math.max(rootError,Math.abs(ep.y-terrainY(ep.x,ep.z)));
   enemy.mesh.updateMatrixWorld(true);const v=enemy.visual,pose=v.pose;
   for(let i=0;i<4;i++){const up=2+2*i,lo=up+1,hip=defs[up][2],knee=defs[lo][2],foot=new THREE.Vector3(0,.035-knee[1],hip[2]+.079-knee[2]);v.bones[lo].localToWorld(foot);
    const clearance=foot.y-terrainY(foot.x,foot.z),diagonal=i===1||i===2?.5:0,cycle=(pose.phase/(Math.PI*2)+walkOffsets[i]+(diagonal-walkOffsets[i])*pose.stride)%1;
    if(cycle<pose.stance){stanceMin=Math.min(stanceMin,clearance);if(clearance>stanceMax){stanceMax=clearance;worstStance={frame,hoof:i,clearance,foot:foot.toArray(),local:enemy.mesh.worldToLocal(foot.clone()).toArray(),root:ep.toArray(),rotation:enemy.mesh.rotation.toArray(),scale:enemy.mesh.scale.x,ground:terrainY(foot.x,foot.z)};}stanceSamples++;}else{swingMin=Math.min(swingMin,clearance);swingSamples++;}
   }
  }
  const pos=enemy.mesh.position.clone();const farTarget=new THREE.Vector3(-Math.sign(pos.x)*190,0,-Math.sign(pos.z)*190);farTarget.y=terrainY(farTarget.x,farTarget.z)+eye;enemy.update(.1,farTarget);
  const far={lod:enemy.visual.pose.lod,displacement:enemy.mesh.position.distanceTo(pos),rootError:enemy.mesh.position.y-terrainY(pos.x,pos.z)};
  const result={index,key,player:{error:playerError,groundedFrames,walkDistance,terrainRange:terrainMax-terrainMin,jump,knockback},boar:{dist,rootError,stanceMin,stanceMax,swingMin,stanceSamples,swingSamples,worstStance,far}};
  cleanup();return result;
 },
 boundaries(index){
  cleanup();const [x,z]=sites[index],y=terrainY(x,z),p=playerObj.position,eye=CFG.playerHeight;
  // Ray oracle covers downward, shallow, horizontal, out-of-map and range-limited queries.
  const cases=[];
  for(const [ox,oz] of [[x,z],[398,398],[-398,-398]])for(const [dx,dy,dz] of [[0,-1,0],[1,-.02,1],[-1,-.05,-1],[1,0,1],[-1,0,-1]])for(const range of [3,130]){
   const origin=new THREE.Vector3(ox,terrainY(ox,oz)+.25,oz),direction=new THREE.Vector3(dx,dy,dz).normalize();
   const surfaces=[ground,scene.getObjectByName('shore-bed')];
   if(environment.weather().winter)surfaces.push(scene.getObjectByName('frozen-sea'));
   const oracle=new THREE.Raycaster(origin,direction,0,range),hit=oracle.intersectObjects(surfaces,true).find(h=>h.distance>0);
   const actual=environment.groundHitDistance(oracle.ray,range);cases.push({origin:origin.toArray(),direction:direction.toArray(),range,expected:hit?.distance??null,actual});
  }
  p.set(398.5,0,z);p.y=terrainY(398.5,z)+eye;P.onGround=true;P.vel.y=0;keys={};playerStep(.1);
  const boundary={x:p.x,clearance:p.y-terrainY(p.x,p.z)-eye,grounded:P.onGround};
  // Actual normal/boss spawn calls, not constructor alone.
  p.set(x,y+eye,z);P.vel.y=0;P.onGround=true;
  const spawn=[];const paused=gamePaused;gamePaused=false;
  try{spawnBoar();enemy=boars.at(-1);spawn.push({key:enemy.variantKey,error:enemy.mesh.position.y-terrainY(enemy.mesh.position.x,enemy.mesh.position.z)});cleanup();
   spawnBoss();enemy=bossBoar;spawn.push({key:enemy.variantKey,error:enemy.mesh.position.y-terrainY(enemy.mesh.position.x,enemy.mesh.position.z)});cleanup();bossActive=false;bossBoar=null;document.getElementById('boss-wrap').style.display='none';document.getElementById('boss-vfx').style.opacity='0';
  }finally{gamePaused=paused;}
  enemy=new Boar(new THREE.Vector3(x,0,z),1,false,'normal');const other=new Boar(new THREE.Vector3(x+.4,0,z),1,false,'normal');boars.push(enemy,other);
  enemy.state=BS.IDLE;enemy.idleT=1e6;p.set(x+(index?130:-130),0,z);p.y=terrainY(p.x,p.z)+eye;const before=enemy.mesh.position.clone();enemy.update(.1,p);
  const separation={displacement:Math.hypot(enemy.mesh.position.x-before.x,enemy.mesh.position.z-before.z),error:enemy.mesh.position.y-terrainY(enemy.mesh.position.x,enemy.mesh.position.z)};
  other.removed=true;boars=boars.filter(b=>b!==other);_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==other);scene.remove(other.mesh);disposeObject3D(other.mesh,true);cleanup();
  enemy=new Boar(new THREE.Vector3(x,0,z),1,false,'normal');boars.push(enemy);
  p.set(x+1.5,0,z);p.y=terrainY(p.x,p.z)+eye;P.onGround=true;P.vel.y=0;P.hp=P.maxHp;P.damageGrace=0;
  enemy.state=BS.CHARGE;enemy.chargeT=.3;enemy.chargeDir.set(1,0,0);const hp=P.hp;enemy.update(.1,p);
  const charge={damage:hp-P.hp,airborne:!P.onGround,velocity:P.vel.y,error:enemy.mesh.position.y-terrainY(enemy.mesh.position.x,enemy.mesh.position.z)};
  cleanup();return {index,cases,boundary,spawn,separation,charge};
 },
 combat(index){
  cleanup();const [x,z]=sites[index],y=terrainY(x,z),p=playerObj.position;
  p.set(x,y+CFG.playerHeight,z);P.vel.y=0;P.onGround=true;P.damageGrace=1e6;P.hp=50;keys={};playerObj.rotation.set(0,0,0);camera.rotation.set(0,0,0);playerObj.updateMatrixWorld(true);
  spawnPickup(new THREE.Vector3(x,0,z),'health');const count=pickups.length;checkPickups();const pickup={consumed:pickups.length===count-1,hp:P.hp};
  enemy=new Boar(new THREE.Vector3(x,0,z),1,false,'normal');boars.push(enemy);
  enemy.mesh.updateMatrixWorld(true);const fire=(localOrigin,localTarget)=>{
   const origin=enemy.mesh.localToWorld(new THREE.Vector3(...localOrigin)),target=enemy.mesh.localToWorld(new THREE.Vector3(...localTarget));
   const ray=new THREE.Raycaster(origin,target.clone().sub(origin).normalize());const before=enemy.hp;
   doHit(ray,10,origin,false,{range:20,visualTracer:false,weaponType:'pistol'});
   const paused=gamePaused;
   if(pellets.length!==1||enemy.hp!==before)throw Error('Expected one travelling pistol shot');
   try{gamePaused=false;advancePellets(.1);}finally{gamePaused=paused;}
   if(pellets.length)throw Error('Pistol shot did not resolve within the fixture range');
   return before-enemy.hp;
  };
  const head=fire([0,.91,2.7],[0,.91,.95]),body=fire([0,.74,-2.7],[0,.74,-.08]);
  cleanup();
  const placed=[];
  for(const type of ['trap','mine']){
   playerObj.position.set(x,y+CFG.playerHeight,z);playerObj.updateMatrixWorld(true);
   const ok=placeDeployable(type);if(!ok){placed.push({type,ok});continue;}
   const d=deployables.at(-1),q=d.mesh.position.clone();enemy=new Boar(q,1,true);boars.push(enemy);
   const supportError=q.y-terrainY(q.x,q.z)-(type==='trap'?.012:.02),hp=enemy.hp;
   // A large boss straddles the item when its body centre is above it.
   // First prove a miss. Then put the authored front hoof over the same point.
   for(let i=0;i<12;i++)updateDeployables(.1);
   if(d.triggered||enemy.hp!==hp)throw Error('Centre-only false contact: '+type);
   enemy.mesh.rotation.y=0;
   enemy.mesh.position.set(q.x-.28*2.1,0,q.z-.509*2.1);
   enemy.syncGroundSupport();enemy.mesh.updateMatrixWorld(true);
   for(let i=0;i<12&&!d.triggered;i++)updateDeployables(.1);
   placed.push({type,ok,triggered:d.triggered,damage:hp-enemy.hp,caught:enemy.trappedBy===d,supportError});if(!d.removed)removeDeployable(d);cleanup();
  }
  // Real death/loot path. Verify posed surface contact, awards and new pickup roots.
  enemy=new Boar(new THREE.Vector3(x,0,z),1,false,'normal');boars.push(enemy);const kills=P.kills,score=P.score,loot=pickups.length;
  enemy.takeDmg(enemy.hp,null);for(let i=0;i<10;i++)enemy.update(.1,p);
  const death={killed:enemy.dead&&enemy.dying,killDelta:P.kills-kills,scoreDelta:P.score-score,lootDelta:pickups.length-loot,surfaceGap:corpseSurfaceGap(enemy),settled:enemy.deathPose?.settled};
  cleanup();for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
  return {index,pickup,head,body,placed,death};
 },
 placement(){
  function aim(x,z,yaw=0){
   const px=x+2.35*Math.sin(yaw),pz=z+2.35*Math.cos(yaw);
   playerObj.position.set(px,terrainY(px,pz)+CFG.playerHeight,pz);
   playerObj.rotation.y=yaw;camera.rotation.set(-.5,0,0);playerObj.updateMatrixWorld(true);
  }
  // An actual small mossy instance outside the list of movement blockers.
  const rock=scene.getObjectByName('forest-boulders'),matrix=new THREE.Matrix4();
  let unblocked=false;
  for(let i=0;i<rock.count;i++){
   rock.getMatrixAt(i,matrix);if(matrix.getMaxScaleOnAxis()>1.1)continue;
   const x=matrix.elements[12],z=matrix.elements[14]+.47;
   aim(x,z);
   if(sledPlacement('trap')||isBlocked(sledPoint,.72))continue;
   const n=deployables.length;
   if(sledPlacement('mine')!=='sledBlocked'||placeDeployable('mine')||deployables.length!==n)throw Error('Overlapping placement');
   environment.removeInstance(rock,i);
   if(!sledPlacement('mine')){unblocked=true;break;}
  }
  if(!unblocked)throw Error('No cleared rock site');
  // Exercise an actual terrain junction. Probe the underside independently of the fitting code.
  const x=-CFG.worldSize/CFG.groundCells,z=0;
  aim(x,z,.7);
  if(!placeDeployable('mine'))throw Error('Crease site unavailable');
  const d=deployables.at(-1),body=d.mesh.children[0];
  updateDeployables(1.2);d.mesh.updateMatrixWorld(true);
  if(!d.landed||!body.visible||Math.hypot(d.mesh.position.x-x,d.mesh.position.z-z)>1e-5)throw Error('Wrong landing');
  const up=new THREE.Vector3(0,1,0),origin=new THREE.Vector3();
  let samples=0,minGap=Infinity;
  for(let i=-16;i<=16;i++)for(let j=-16;j<=16;j++){
   const px=x+i*.04,pz=z+j*.04;
   rc.set(origin.set(px,-5,pz),up);
   const hit=rc.intersectObject(body,true)[0];if(!hit)continue;
   minGap=Math.min(minGap,hit.point.y-terrainY(px,pz));samples++;
  }
  removeDeployable(d);
  return {unblocked,samples,minGap};
 },
 cleanup
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await reportActorRenderer(page,browser);
 const setup=await page.evaluate(()=>window.__boarSupportQA.setup()),results=[];
 const contract=await page.evaluate(()=>window.__boarSupportQA.contract()); console.log(JSON.stringify({contract}));
 const tolerance=.10;
 for(let index=0;index<2;index++)for(const key of ['normal','runner','armored','rabid','boss']){
  const r=await page.evaluate(([i,k])=>window.__boarSupportQA.probe(i,k),[index,key]);results.push(r);
  if(key==='normal'||key==='boss')await page.screenshot({path:join(out,index+'-'+key+'.png')});
 }
 await page.evaluate(()=>window.__boarSupportQA.cleanup());
 const movement=[],combat=[],boundaries=[];
 for(let index=0;index<2;index++){
  for(const key of ['normal','runner','armored','rabid','boss'])movement.push(await page.evaluate(([i,k])=>window.__boarSupportQA.movement(i,k),[index,key]));
  boundaries.push(await page.evaluate(i=>window.__boarSupportQA.boundaries(i),index));
  combat.push(await page.evaluate(i=>window.__boarSupportQA.combat(i),index));
 }
 console.log(JSON.stringify({movement,combat}));
 const samples=results.flatMap(r=>['spawn','stun','far'].flatMap(phase=>r[phase].feet.map((f,i)=>({index:r.index,key:r.key,phase,hoof:i,...f}))));
 const violations=samples.filter(f=>!Number.isFinite(f.clearance)||Math.abs(f.clearance)>tolerance);
 const placement=await page.evaluate(()=>window.__boarSupportQA.placement());
 assert.ok(placement.unblocked&&placement.samples>300&&placement.minGap>0&&placement.minGap<.03,JSON.stringify(placement));
 const report={seed:123456789,browser:browser.version(),setup,contract,movement,combat,placement,boundaries,tolerance,results,samples:samples.length,violations,errors};
 writeFileSync(join(out,'boar-support.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({setup,samples:samples.length,violations:violations.length,range:[Math.min(...samples.map(f=>f.clearance)),Math.max(...samples.map(f=>f.clearance))],errors}));
 assert.deepEqual(errors,[]);
 assert.equal(violations.length,0,'world-space hoof contact must agree with the rendered terrain');
 const supportTolerance=1e-5; // Float32 triangle oracle measured pre-edit.
 assert.ok(contract.oracleMax<=supportTolerance);
 for(const c of contract.cases)for(const k of ['playerError','groundError','deployError'])assert.ok(Number.isFinite(c[k])&&Math.abs(c[k])<=supportTolerance,k+': '+JSON.stringify(c));
 for(const m of movement){
  const {player:a,boar:b}=m;
  assert.ok(a.error<=supportTolerance&&a.groundedFrames===32&&a.walkDistance>1&&a.terrainRange>.01,JSON.stringify(m));
  assert.ok(a.jump.landed&&a.jump.apex>.5&&a.jump.minJumpClearance>=-supportTolerance,JSON.stringify(m));
  assert.ok(a.knockback.airborne&&a.knockback.velocity===7.5&&a.knockback.landed&&Math.abs(a.knockback.error)<=supportTolerance,JSON.stringify(m));
  assert.ok(b.dist>1&&b.rootError<=supportTolerance&&b.stanceSamples>0&&b.swingSamples>0&&b.stanceMin>=-tolerance&&b.stanceMax<=tolerance&&b.swingMin>=-tolerance,JSON.stringify(m));
  assert.ok(b.far.lod==='far'&&b.far.displacement===0&&Math.abs(b.far.rootError)<=supportTolerance,JSON.stringify(m));
 }
 for(const b of boundaries){
  for(const ray of b.cases)assert.ok(ray.expected===null?ray.actual===null:Number.isFinite(ray.actual)&&Math.abs(ray.actual-ray.expected)<=supportTolerance,JSON.stringify(ray));
  assert.ok(b.boundary.x===398.5&&b.boundary.grounded&&Math.abs(b.boundary.clearance)<=supportTolerance,JSON.stringify(b.boundary));
  assert.ok(b.spawn.length===2&&b.spawn[1].key==='boss'&&b.spawn.every(x=>Math.abs(x.error)<=supportTolerance),JSON.stringify(b.spawn));
  assert.ok(b.separation.displacement>0&&Math.abs(b.separation.error)<=supportTolerance,JSON.stringify(b.separation));
  assert.ok(b.charge.damage>0&&b.charge.airborne&&b.charge.velocity>0&&Math.abs(b.charge.error)<=supportTolerance,JSON.stringify(b.charge));
 }
 for(const c of combat){
  assert.ok(c.pickup.consumed&&c.pickup.hp>50&&Math.abs(c.head-18)<1e-8&&Math.abs(c.body-10)<1e-8,JSON.stringify(c));
  for(const d of c.placed)assert.ok(d.ok&&d.triggered&&Math.abs(d.supportError)<=supportTolerance&&(d.type==='trap'?d.damage===0&&d.caught:d.damage>0),JSON.stringify(d));
  assert.ok(c.death.killed&&c.death.killDelta===1&&c.death.scoreDelta>0&&c.death.lootDelta===0&&c.death.settled&&Math.abs(c.death.surfaceGap-.018)<=supportTolerance,JSON.stringify(c.death));
 }
 console.log('Terrain support, dynamic gait, player grounding, hit zones, deployables and death/loot PASS');
}catch(error){await captureBrowserFailure(browser,'boar-support');throw error;}
finally{await browser.close();}

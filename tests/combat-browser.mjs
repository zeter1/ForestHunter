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
// Match the rendered trees by position before the isolated combat fixtures
// replace the collision list. Exercise each independent set of branch buffers.
const groves=scene.children.filter(m=>m.name.startsWith('forest-crown-near-'));
const testTrees=new Map();
for(const mesh of groves){
  const key=mesh.geometry.attributes.position;
  if(testTrees.has(key))continue;
  for(let i=0;i<mesh.count;i++){
    const mat=new THREE.Matrix4();mesh.getMatrixAt(i,mat);
    const {x,y,z}=new THREE.Vector3().setFromMatrixPosition(mat).add(mesh.position);
    const tree=_treeColliders.find(t=>Math.hypot(t.x-x,t.z-z)<.001);
    if(!tree||Math.hypot(x,z)<18||_treeColliders.some(c=>c!==tree&&Math.hypot(c.x-x,c.z-z)<6))continue;
    testTrees.set(key,{tree,mesh,i,y});break;
  }
}
function checkRocketParticles(){
  if(FX.pool.some(p=>p.mesh.visible)||scene.children.some(m=>m.visible&&['grom-fragment','grom-wave'].includes(m.name)))
    throw Error('Legacy rocket particles visible');
}
window.__combatQA={
 groundStrike:()=>{
  FX.update(90);
  const quality=SETTINGS.quality;
  const tiles=scene.children.filter(m=>m.name.startsWith('forest-grass-tile-'));
  const sample=(x,z)=>{
    const near=[],around=[];
    for(const mesh of tiles){
      const a=mesh.instanceMatrix.array;
      for(let j=12;j<a.length;j+=16){
        const d=(mesh.position.x+a[j]-x)**2+(mesh.position.z+a[j+2]-z)**2;
        if(a[j+1]<-90)continue;
        if(d<2**2)near.push({a,j,h:a[j+1]});
        if(d>4.5**2&&d<5.4**2)around.push({a,j,h:a[j+1],px:mesh.position.x+a[j],pz:mesh.position.z+a[j+2]});
      }
    }
    return {near,around};
  };
  for(const [x,z] of [[5,6],[-5,7],[6,-1],[-4,-3]]){
    const origin=new THREE.Vector3(x,environment.groundHeight(x,z)+3,z);
    const ray=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0),0,4);
    const hit=traceShot(ray,4,true,true,false,true);
    if(hit.first.type!=='obstacle'||hit.obstacle.kind!=='ground')continue;
    const {near,around}=sample(x,z);
    if(near.length<4||!around.length)continue;
    const unchanged=xs=>xs.every(({a,j,h})=>a[j+1]===h);
    environment.scorchGround(x,z,8);
    if(!unchanged(near))throw Error('Airburst cleared grass');
    const restore=environment.pressGrass(x,z);
    const ground=scene.getObjectByName('forest-ground'),height=environment.groundHeight;
    const floorBefore=height(x,z),rimBefore=height(x+1.62,z),outer=height(x+3,z);
    const stain=createDeathBlood(origin,false);
    scene.add(stain);
    const patch=stain.geometry.attributes.position;
    const measure=(initial=false)=>{
      const y=height(x,z),depth=floorBefore-y,rim=height(x+1.62,z)-rimBefore;
      if(initial&&!(depth>.48&&depth<.69&&rim>.045&&rim<.23&&Math.abs(height(x+3,z)-outer)<.0001))
        throw Error('Crater profile '+JSON.stringify({depth,rim}));
      for(let j=-11;j<=11;j++){
        const px=x+j*.22,pz=z+j*.071;
        const rc=new THREE.Raycaster(new THREE.Vector3(px,y+3,pz),new THREE.Vector3(0,-1,0),0,5);
        const point=rc.intersectObject(ground,true)[0]?.point;
        if(!point||Math.abs(height(px,pz)-point.y)>.0001||Math.abs(playerFloorHeight(px,pz)-CFG.playerHeight-point.y)>.0001)
          throw Error('Crater floor differs from rendered mesh at '+j);
      }
      return y;
    };
    launchRocket(ray,origin,260,false,7,520);
    for(let i=0;i<=Math.ceil(rocketLifetime*100)&&rockets.length;i++)advanceRockets(.01);
    FX.update(.14);checkRocketParticles();
    const marked=()=>near.every(({a,j})=>a[j+1]<-90)&&unchanged(around);
    const bottom=measure(true),count=ground.children.length;
    for(let i=0;i<patch.count;i++){
      const gap=stain.position.y+patch.getY(i)-height(x+patch.getX(i),z+patch.getZ(i));
      if(Math.abs(gap-.028)>.0001)throw Error('Stale ground stain');
    }
    scene.remove(stain);disposeObject3D(stain,true);
    const impact=!rockets.length&&marked()&&scene.children.some(m=>m.visible&&m.name==='grom-fire'&&
      Math.abs(m.position.y-m.scale.y*.25-bottom)<.01);
    if(FX.blast.debris[1].count)throw Error('Stone fragments at soil impact');
    restore();FX.update(241);
    let previous=bottom,step=floorBefore-bottom;
    const depths=[step];
    ray.far=6;
    for(let n=0;n<3;n++){
      const next=traceShot(ray,6,true,true,false,true);
      if(next.obstacle?.kind!=='ground'||Math.abs(next.obstacle.point.y-previous)>.0001)throw Error('Rocket missed crater floor');
      launchRocket(ray,origin,260,false,7,520);
      for(let i=0;i<=Math.ceil(rocketLifetime*100)&&rockets.length;i++)advanceRockets(.01);
      FX.update(.14);checkRocketParticles();
      const y=measure(),change=previous-y;
      if(rockets.length||!(change>.09&&change<step)||ground.children.length!==count)throw Error('Crater growth '+change);
      if(!scene.children.some(m=>m.visible&&m.name==='grom-fire'&&Math.abs(m.position.y-m.scale.y*.25-y)<.01))
        throw Error('Fire did not follow sinking floor');
      previous=y;step=change;depths.push(floorBefore-y);
    }
    FX.update(241);
    setQuality('low',false);const low=marked();
    setQuality('ultra',false);const high=marked();
    setQuality(quality,false);
    if(Math.abs(measure()-previous)>.0001)throw Error('Lost crater');
    const after=marked();
    // The following two new footprints can reach the control ring of the
    // earlier test. Check its untouched portion separately afterwards.
    // Overlap two holes across the four-way seam at the world origin.
    const centre=height(0,0);
    environment.scorchGround(0,0,0,true);
    environment.scorchGround(1.7,0,0,true);
    if(height(0,0)>centre-.45)throw Error('Rim filled a neighbouring crater');
    for(const side of [-.001,0,.001])for(let i=-15;i<=15;i++){
      const px=i*.12;
      const probe=new THREE.Ray(new THREE.Vector3(px,3,side),new THREE.Vector3(0,-1,0));
      const d=environment.groundHitDistance(probe,6);
      if(!d||Math.abs(3-d-height(px,side))>.0001)throw Error('Broken crater seam '+px+' '+side);
    }
    const affected=around.filter(({a,j,h})=>a[j+1]!==h);
    if(affected.some(({px,pz})=>Math.min(Math.hypot(px,pz),Math.hypot(px-1.7,pz))>3.1))throw Error('Distant grass removed');
    return {impact,low,high,after,depths,affected:affected.map(({px,pz})=>[px,pz])};
  }
  throw Error('No unobstructed grass patch');
 },
 treeCases:()=>Array.from(testTrees.values(),v=>v.mesh.geometry.userData.kind),
 treeBreak:index=>{
  const {tree:testTree,mesh,i,y}=Array.from(testTrees.values())[index];
  const before=groves.map(o=>o.instanceMatrix.array.slice());
  const existing=new Set(scene.children);
  const newest=name=>scene.children.find(o=>o.name===name&&!existing.has(o));
  const {x,z,impact}=testTree,base=environment.groundHeight(x,z);
  _treeColliders.length=0;_treeColliders.push(testTree);
  const height=2*(impact.transform.elements[13]-base),cut=height*(mesh.geometry.userData.kind==='pine'?.77:.64);
  // Aim through the centre of the bent trunk at this height.
  const {attributes,userData}=impact.mesh.geometry,p=attributes.position,stride=userData.ringStride;
  const ring=j=>{
    const centre=new THREE.Vector3(),v=new THREE.Vector3();
    for(let k=0;k<stride-1;k++)centre.add(v.fromBufferAttribute(p,j+k));
    return centre.divideScalar(stride-1).applyMatrix4(impact.transform);
  };
  const ray=h=>{
    let a=ring(0),b;
    for(let j=stride;j<p.count;j+=stride){
      b=ring(j);if(b.y>=base+h)break;
      a=b;
    }
    const origin=a.lerp(b,(base+h-a.y)/(b.y-a.y));origin.z+=4;
    return new THREE.Raycaster(origin,new THREE.Vector3(0,0,-1),0,6);
  };
  const shoot=rc=>{
    const hit=traceShot(rc,6,true,true,false,true);
    if(hit.first.type!=='obstacle'||hit.obstacle.receiver!==impact)throw Error('Missing trunk');
    launchRocket(rc,rc.ray.origin,260,false,7,520);
    for(let i=0;i<=Math.ceil(rocketLifetime*100)&&rockets.length;i++)advanceRockets(.01);
    FX.update(.02);
  };
  const fires=()=>scene.children.filter(m=>m.visible&&m.name==='grom-fire').map(m=>m.position.y-m.scale.y*.25-base);
  const near=(a,b)=>Math.abs(a-b)<.025;
  const blocked=()=>isBlocked(new THREE.Vector3(x,base,z),0);
  if(!blocked())throw Error('Tree missing from movement grid');
  const original=new THREE.Matrix4();mesh.getMatrixAt(i,original);
  original.setPosition(new THREE.Vector3().setFromMatrixPosition(original).add(mesh.position));
  shoot(ray(cut));
  checkRocketParticles();
  const stump=newest('tree-standing'),top=newest('tree-falling');
  const contact=!!stump&&!!top&&near(stump.position.y-base,cut)&&fires().length===2&&fires().every(y=>near(y,cut));
  // Compare the actual slice ranges, colour and unrotated placement with
  // the original instance. A low recut can only detach the retained bands.
  const layersMatch=(lower,upper,recut)=>[mesh,mesh.children[0]].every(source=>{
    const g=source.geometry,cutAt=(base+cut-y)/impact.transform.elements[5];
    const split=g.userData.bands.find(b=>b.y>=cutAt)?.start??g.index.count;
    const matches=(group,start,count)=>{
      const part=group.children.find(c=>c.geometry?.index===g.index);
      if(!count)return !part;
      if(!part)return false;
      const local=new THREE.Matrix4();part.getMatrixAt(0,local);
      const world=new THREE.Matrix4().makeTranslation(x,base+(recut?.73:cut),z).multiply(part.matrix).multiply(local);
      return world.elements.every((v,n)=>Math.abs(v-original.elements[n])<.001)&&
        part.geometry.drawRange.start===start&&part.geometry.drawRange.count===count&&
        part.material===source.material&&[0,1,2].every(j=>part.instanceColor.array[j]===mesh.instanceColor.array[i*3+j]);
    };
    return split>0&&split<g.index.count&&(recut
      ?matches(lower,0,0)&&matches(upper,0,split)
      :matches(lower,0,split)&&matches(upper,split,g.index.count-split));
  });
  const crown=layersMatch(stump,top,false);
  const quality=SETTINGS.quality;
  if(index===0)setQuality(quality==='low'?'ultra':'low');
  const retained=blocked()&&_treeColliders.includes(testTree);
  FX.update(4);
  const landed=top.position.y<base+1&&fires().some(y=>near(y,cut))&&fires().some(y=>y<1.5);
  FX.update(17);
  const out=!fires().length;
  FX.update(10);
  const gap=!firstObstacleHit(ray(cut+.4).ray,6,true,true)&&!!top.parent&&!!stump.parent;
  // Remnants from the earlier test trees still exist. Identify every
  // piece by its own reference, even if names or source geometry match.
  function supported(group,atRest=true){
    group.updateWorldMatrix(true,true);
    const v=new THREE.Vector3();
    let min=Infinity;
    for(const m of group.children)if(m.isInstancedMesh){
      const g=m.geometry,{start,count}=g.drawRange;
      for(let j=start;j<Math.min(start+count,g.index.count);j++){
        v.fromBufferAttribute(g.attributes.position,g.index.getX(j)).applyMatrix4(m.matrixWorld);
        min=Math.min(min,v.y-environment.groundHeight(v.x,v.z));
      }
    }
    if(!Number.isFinite(min)||min<-.002||(atRest&&min>.09))throw Error('Ground contact '+min);
  }
  const fireAt=point=>scene.children.filter(m=>m.visible&&m.name==='grom-fire'&&
    Math.hypot(m.position.x-point.x,m.position.y-m.scale.y*.25-point.y,m.position.z-point.z)<.06).length;
  function splitLog(parent){
    const body=parent.children[0],p=body.geometry.attributes.position;
    const ringAt=j=>{
      const c=new THREE.Vector3(),v=new THREE.Vector3();
      for(let i=0;i<stride-1;i++)c.add(v.fromBufferAttribute(p,j+i));
      return c.divideScalar(stride-1).applyMatrix4(body.matrixWorld);
    };
    const from=ringAt(0).lerp(ringAt(p.count-stride),.46);
    from.y+=.8;
    const rc=new THREE.Raycaster(from,new THREE.Vector3(0,-1,0),0,2);
    const {first,obstacle}=traceShot(rc,2,true,true,false,true);
    if(first.type!=='obstacle'||obstacle.receiver?.timber?.group!==parent)throw Error('Rocket missed fallen trunk');
    if(firstObstacleHit(rc.ray,first.distance-.02,true,true))throw Error('Premature hit');
    const others=new Set(scene.children);
    launchRocket(rc,from,260,false,7,520);
    for(let i=0;i<=Math.ceil(rocketLifetime*100)&&rockets.length;i++)advanceRockets(.01);
    const parts=scene.children.filter(m=>m.name==='tree-log'&&!others.has(m));
    if(parent.parent||parts.length!==2)throw Error('Fallen trunk did not split into two halves');
    parts.forEach(m=>supported(m,false));
    FX.update(0);
    checkRocketParticles();
    if(fireAt(obstacle.point)!==2)throw Error('Detached fire origin '+JSON.stringify({hit:obstacle.point,fires:fires()}));
    // Measure both fresh ends relative to the actual hit, before separation.
    const left=parts[0].children[0],right=parts[1].children[0];
    const end=(m,last)=>{
      m.updateWorldMatrix(true,false);
      const points=m.geometry.attributes.position;
      return new THREE.Vector3().fromBufferAttribute(points,last?points.count-stride:0).applyMatrix4(m.matrixWorld);
    };
    const a=end(left,true),b=end(right,false);
    if(a.distanceTo(b)>.001||Math.abs(parent.worldToLocal(obstacle.point.clone()).y-
       parent.worldToLocal(a).y)>.002)throw Error('Misplaced cut');
    FX.update(1);
    if(end(left,true).distanceTo(end(right,false))<.25)throw Error('Halves did not separate');
    parts.forEach(m=>supported(m));
    return parts;
  }
  supported(top);
  const pair=splitLog(top);
  const second=splitLog(pair[1]);
  FX.update(61);
  const persistent=[stump,pair[0],...second].every(g=>g.parent===scene)&&!fires().length;
  const cap=impact.section.mesh.geometry.attributes.position;
  const centre=new THREE.Vector3(),v=new THREE.Vector3();let n=0;
  for(let i=0;i<cap.count;i++)if(cap.getY(i)===cap.getY(cap.count-1)){
    centre.add(v.fromBufferAttribute(cap,i));n++;
  }
  centre.divideScalar(n).applyMatrix4(impact.transform);centre.y+=2;
  for(let i=0;i<2;i++)shoot(new THREE.Raycaster(centre,new THREE.Vector3(0,-1,0),0,6));
  const endGrain=!newest('tree-falling')&&fires().length===1&&near(fires()[0],cut);
  shoot(ray(.73));
  const low=newest('tree-standing'),offcut=newest('tree-falling');
  const recut=!stump.parent&&!_treeColliders.includes(testTree)&&fires().length===2&&fires().every(y=>near(y,.73))&&
    layersMatch(low,offcut,true);
  if(index===0)setQuality(quality);
  FX.update(90);
  supported(offcut);
  const neighbors=groves.every((o,n)=>o.instanceMatrix.array.every((a,k)=>
    o===mesh&&Math.floor(k/16)===i?true:a===before[n][k]));
  const hidden=mesh.instanceMatrix.array[i*16+13]<-900&&mesh.children[0].instanceMatrix===mesh.instanceMatrix;
  return {contact,crown,retained,neighbors,hidden,passage:!blocked(),landed,out,gap,endGrain,recut,
    persistent:persistent&&low.parent===scene&&offcut.parent===scene&&!fires().length};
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
  for(let i=0;i<=Math.ceil(rocketLifetime*100)&&rockets.length;i++)advanceRockets(.01);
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
  // Only the player's rounds may damage the fixed targets in this fixture.
  if(shops[0]?.defense.guards.length)shops[0].defense.dispose();
  nextShopTrailAt=Infinity;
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
 obstacle:(active)=>{
  _treeColliders.length=0;
  if(active){
   const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.9,.9,4,16));
   const impact={kind:'bark',mesh,transform:new THREE.Matrix4().makeTranslation(0,2,-5)};
   _treeColliders.push({x:0,z:-5,r:.9,h:4,impact});
  }
 },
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
 await page.keyboard.press('Digit3');
 await page.mouse.down({button:'right'});
 assert.equal((await snapshot()).fov,65);assert.equal((await snapshot()).aiming,true);
 await page.keyboard.press('Digit4');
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
 await page.waitForFunction(()=>window.__combatQA.snapshot().weapon==='sword');
 await page.mouse.wheel(0,100);
 await page.waitForFunction(()=>window.__combatQA.snapshot().weapon==='pistol');
 assert.equal((await snapshot()).fov,75);assert.equal((await snapshot()).aiming,false);
 await page.mouse.down({button:'right'});
 await page.keyboard.press('Digit4');
 assert.equal((await lens()).power,2.5);
 await page.keyboard.press('Digit2');
 assert.equal((await snapshot()).fov,65);assert.equal((await snapshot()).aiming,true);
 await page.mouse.up({button:'right'});
 assert.equal((await snapshot()).fov,75);assert.equal((await snapshot()).aiming,false);
 await page.mouse.down({button:'right'});assert.equal((await snapshot()).fov,65);
 await page.keyboard.press('Digit4');assert.equal((await snapshot()).fov,14);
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
 const cases=await page.evaluate(()=>window.__combatQA.treeCases());
 assert.deepEqual([...cases].sort(),['pine','pine','spruce','young']);
 for(const [index,name] of cases.entries()){
   const tree=await page.evaluate(i=>window.__combatQA.treeBreak(i),index);
   assert.deepEqual(tree,{contact:true,crown:true,retained:true,neighbors:true,hidden:true,passage:true,landed:true,out:true,gap:true,endGrain:true,recut:true,persistent:true},name+' tree '+index+': '+JSON.stringify(tree));
   console.log('Tree fracture, terrain support, two log hits, anchored fires, recut and persistence PASS',index,name);
 }
 const {depths,affected,...ground}=await page.evaluate(()=>window.__combatQA.groundStrike());
 console.log("Additional seam impacts affected grass at",affected);
 assert.equal(depths.length,4);console.log("Repeated rocket impact depths (m)",depths);
 assert.deepEqual(ground,{impact:true,low:true,high:true,after:true});
 console.log('Rocket crater, repeated strike, ground support, grass removal, device pickup and preset switches PASS');
 const upgrade=await page.evaluate(()=>window.__combatQA.upgradeBurst());
 assert.deepEqual(upgrade,{initial:true,damage:true,bounded:true,clear:true});
 console.log('Combat browser regression PASS');
}catch(error){await captureBrowserFailure(browser,'combat');throw error;}finally{await browser.close();}

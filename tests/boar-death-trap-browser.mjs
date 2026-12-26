import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,combatQAArgs,installCombatQASeed,combatRendererHook,reportCombatRenderer} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const high=process.env.FOREST_FRAGMENT_HIGH==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,chromiumSandbox:true,args:combatQAArgs(['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])});
const page=await browser.newPage({viewport:high?{width:1280,height:720}:{width:1000,height:650}});
const errors=[];observePage(page,errors);await installSafePointerLock(page.context(),true);
await installCombatQASeed(page);
try{
  await page.route('**/src/game/runtime.js',async route=>{
    const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
    assert.ok(source.includes(marker));
    const hook=`init();
window.__deathTrapQA=()=>{
  gamePaused=true;setQuality(${JSON.stringify(high?'high':'low')},true);
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];
  const sites=[];
  for(let x=-65;x<=65;x+=5)for(let z=-65;z<=65;z+=5){
    if(isBlocked(new THREE.Vector3(x,0,z),6))continue;
    sites.push(new THREE.Vector3(x,environment.groundHeight(x,z),z));
  }
  sites.sort((a,b)=>a.y-b.y);
  const grade=p=>Math.hypot(
    environment.groundHeight(p.x+1,p.z)-environment.groundHeight(p.x-1,p.z),
    environment.groundHeight(p.x,p.z+1)-environment.groundHeight(p.x,p.z-1)
  )/2;
  const point=${high}?sites[sites.length-1]:sites.reduce((best,p)=>grade(p)>grade(best)?p:best);
  const pp=playerObj.position;
  pp.copy(point).add(new THREE.Vector3(0,CFG.playerHeight,5));
  const spawn=(p,key='normal')=>{const b=new Boar(p.clone(),1,key==='boss',key);boars.push(b);return b;};
  const hide=b=>{b.mesh.visible=false;if(b.deathFragments)b.deathFragments.group.visible=false;};
  const corpses=[];
  for(const site of [sites[0],point])for(const key of ['normal','runner','armored','rabid','boss']){
    const b=spawn(site,key);const start=b.mesh.rotation.z;b.takeDmg(b.hp+1,null,{weaponType:'pistol'});
    for(let i=0;i<9;i++)b.update(.1,pp);
    corpses.push({key,roll:Math.abs(b.mesh.rotation.z-start),gap:corpseSurfaceGap(b),settled:b.deathPose.settled,fragments:!!b.deathFragments});
    hide(b);
  }
  const b=spawn(point),trapMesh=buildDeployableMesh('trap');
  trapMesh.position.copy(point);trapMesh.position.y+=.02;scene.add(trapMesh);
  const trap={type:'trap',mesh:trapMesh,age:1,armTime:.4,removed:false,triggered:false};deployables.push(trap);
  const start=b.mesh.position.clone(),hp=b.hp,kills=P.kills;
  updateDeployables(.1);
  const caught=b.trappedBy===trap&&trap.triggered;
  for(let i=0;i<120;i++){b.update(.1,pp);updateDeployables(1);}
  const trapped={caught,move:b.mesh.position.distanceTo(start),hpLoss:hp-b.hp,killDelta:P.kills-kills,stillHeld:b.trappedBy===trap&&!trap.removed};
  b.takeDmg(b.hp+1,null,{weaponType:'pistol'});trapped.released=trap.removed&&!b.trappedBy;hide(b);
  // A near miss by the body must not freeze it. Check all variants on a real hoof.
  const heldVariants=[];
  for(const key of ['normal','runner','armored','rabid','boss']){
    const actor=spawn(point,key);actor.mesh.rotation.y=0;actor.syncGroundSupport();
    const s=actor.mesh.scale.x,mesh=buildDeployableMesh('trap');
    mesh.position.copy(point);mesh.position.x+=s*.28+.73;
    const t={type:'trap',id:1,mesh,age:1,armTime:.4,triggered:false};
    scene.add(mesh);deployables.push(t);updateDeployables(.05);
    const miss=!t.triggered;
    mesh.position.set(point.x+s*.28,point.y+.02,point.z+s*.509);
    updateDeployables(.05);
    const hp=actor.hp;
    for(let i=0;i<8;i++){actor.update(.05,pp);updateDeployables(.05);}
    heldVariants.push({key,miss,held:actor.trappedBy===t&&t.contact.index===0,steady:hp===actor.hp&&t.mesh.children[0].getObjectByName('sledEast').rotation.z>.7});
    removeDeployable(t);actor.removed=true;hide(actor);finishSleds(.5);
  }
  // A full circle of six distinct placements exercises the real world gate and HUD.
  const arsenalBefore=unlimitedArsenalActive;
  unlimitedArsenalActive=true;pp.copy(point);pp.y+=CFG.playerHeight;
  for(let i=0;i<6;i++){
    playerObj.rotation.y=i*Math.PI/3;
    if(!placeDeployable('trap'))throw Error('Missing placement '+(i+1));
  }
  for(let i=0;i<12;i++)updateDeployables(.1);
  updateDeployables(110);
  const six={count:countDeployables('trap'),distinct:new Set(deployables.map(d=>d.id)).size,
    free:deployables.every(d=>d.paid===false&&d.landed),hud:DOM.deployableStatus.textContent};
  unlimitedArsenalActive=arsenalBefore;
  for(const d of [...deployables])removeDeployable(d);
  // The field survives switching assistance, long absences and unloading distant visuals.
  const history=[];
  unlimitedArsenalActive=true;playerObj.rotation.y=0;
  for(let z=20;z<140&&deployables.length<100;z+=3)for(let x=14;x<104&&deployables.length<100;x+=3){
    pp.set(x,playerFloorHeight(x,z),z);playerObj.updateMatrixWorld(true);
    if(isBlocked(pp,.55)||sledPlacement('mine'))continue;
    if(!placeDeployable('mine'))throw Error('Rejected a valid mine placement');
    updateDeployables(1.2);
  }
  const original=deployables.slice(),coords=original.map(d=>d.mesh.position.clone());
  if(new Set(original.map(d=>d.id)).size!==100)throw Error('Lost field placements');
  const first=original[0],firstPoint=first.mesh.position;
  pp.set(-125,playerFloorHeight(-125,-125),-125);
  unlimitedArsenalActive=false;updateDeployables(600);
  history.push(countDeployables('mine'));
  if(!original.every(d=>!d.mesh.visible))throw Error('Distant art not culled');
  pp.set(firstPoint.x,playerFloorHeight(firstPoint.x,firstPoint.z+2.35),firstPoint.z+2.35);
  unlimitedArsenalActive=true;updateDeployables(3600);
  history.push(countDeployables('mine'));
  if(!first.mesh.visible||!original.every((d,i)=>d===deployables[i]&&!d.removed&&d.mesh.position.equals(coords[i])))
    throw Error('Mine moved, expired or failed to return');
  pp.set(-125,playerFloorHeight(-125,-125),-125);
  unlimitedArsenalActive=false;
  const remote=spawn(firstPoint);remote.mesh.rotation.y=0;remote.mesh.position.z-=.45;remote.syncGroundSupport();
  remote.hp=1;const prior=P.kills;
  updateDeployables(.02);updateDeployables(.02);
  history.push(countDeployables('mine'));
  if(!first.removed||!first.triggered||P.kills-prior!==1||original.slice(1).some(d=>d.removed))
    throw Error('Expected exactly one off-screen event');
  hide(remote);
  for(const d of [...deployables])removeDeployable(d);
  unlimitedArsenalActive=arsenalBefore;
  const frames={};
  pp.copy(point).add(new THREE.Vector3(2.5,1.9,4.0));
  playerObj.rotation.y=0;camera.position.set(0,0,0);
  camera.lookAt(point.clone().add(new THREE.Vector3(0,.7,0)));
  const capture=(label)=>{
    for(const pickup of pickups)pickup.mesh.visible=false;
    scene.updateMatrixWorld(true);
    environment.renderFrame(camera);
    frames[label]=renderer.domElement.toDataURL('image/png').split(',')[1];
  };
  // Measure the visible underside over triangle interiors. A touching tip alone
  // can pass the minimum-vertex check but leaves most of the underside raised.
  const groundContact=(mesh)=>{
    mesh.updateWorldMatrix(true,false);
    const position=mesh.geometry.attributes.position;
    const radius=mesh.geometry.boundingSphere.radius;
    const center=mesh.position;
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
    const sample=new THREE.Vector3();
    let projected=0,nearGround=0,centerGap=Infinity,minGap=Infinity;
    for(let i=0;i<position.count;i+=3){
      a.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position,i+1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position,i+2).applyMatrix4(mesh.matrixWorld);
      const area=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x));
      projected+=area;
      for(const [u,v,w] of [[2/3,1/6,1/6],[1/6,2/3,1/6],[1/6,1/6,2/3]]){
        sample.copy(a).multiplyScalar(u).addScaledVector(b,v).addScaledVector(c,w);
        const gap=sample.y-environment.groundHeight(sample.x,sample.z);
        minGap=Math.min(minGap,gap);
        if(gap<.012+radius*.17)nearGround+=area/3;
        if(horizontalDistanceSq(sample,center)<(radius*.42)**2)centerGap=Math.min(centerGap,gap);
      }
    }
    return {radius,minGap,centerGap,nearFraction:nearGround/projected};
  };
  const verify=(b,cause,direction=null)=>{
    const effect=b.deathFragments;
    if(!effect)throw Error('Missing fragments '+cause);
    const centers=effect.pieces.map(p=>p.mesh.position.clone());
    const largest=effect.pieces.map((p,j)=>({j,radius:p.mesh.geometry.boundingSphere.radius}))
      .sort((a,b)=>b.radius-a.radius).slice(0,3);
    let coatVertices=0,litCoatVertices=0;
    for(const piece of effect.pieces){
      const {normal,furMask}=piece.mesh.geometry.attributes;
      if(!furMask)continue;
      for(let j=0;j<furMask.count;j++){
        if(furMask.getX(j)<=.5)continue;
        coatVertices++;
        const n=Math.hypot(normal.getX(j),normal.getY(j),normal.getZ(j));
        if(n>.99&&n<1.01)litCoatVertices++;
      }
    }
    const across=direction&&new THREE.Vector3(-direction.z,0,direction.x).normalize();
    const width=points=>{
      const lateral=largest.map(({j})=>points[j].dot(across));
      return Math.max(...lateral)-Math.min(...lateral);
    };
    const startWidth=across?width(centers):0;
    let rise=0,spread=0,largeRise=0,forward=0,fanGrowth=0;
    for(let i=1;i<=180;i++){
      b.update(1/60,pp);
      FX.update(1/60);
      if(cause==='bazooka-direct'&&[3,15,37,110].includes(i)){
        const burning=scene.children.filter(m=>m.visible&&m.name==='grom-fire');
        for(const piece of effect.pieces){
          const pos=piece.mesh.getWorldPosition(new THREE.Vector3());
          if(!burning.some(m=>Math.hypot(m.position.x-pos.x,m.position.y-m.scale.y*.25-pos.y,m.position.z-pos.z)<1e-5))
            throw Error('A moving piece lost its fire');
        }
      }
      for(const [j,piece] of effect.pieces.entries()){
        rise=Math.max(rise,piece.mesh.position.y-centers[j].y);
        spread=Math.max(spread,Math.hypot(piece.mesh.position.x-centers[j].x,piece.mesh.position.z-centers[j].z));
      }
      const offsets=largest.map(({j})=>effect.pieces[j].mesh.position.clone().sub(centers[j]));
      largeRise=Math.max(largeRise,offsets.reduce((sum,v)=>sum+v.y,0)/offsets.length);
      if(i===12&&direction)forward=offsets.reduce((sum,v)=>sum+v.dot(direction),0)/offsets.length;
      if(i===15&&across)fanGrowth=width(effect.pieces.map(p=>p.mesh.position))-startWidth;
      if(cause!=='bazooka-area'&&[3,15,37,110].includes(i))capture(cause+'-'+i);
    }
    const rest=largest.map(({j})=>groundContact(effect.pieces[j].mesh));
    const atRest=effect.pieces.map(({mesh})=>({position:mesh.position.clone(),rotation:mesh.quaternion.clone()}));
    for(let tick=0;tick<30;tick++)b.update(1/60,pp);
    const drift=effect.pieces.reduce((max,{mesh},j)=>
      Math.max(max,mesh.position.distanceTo(atRest[j].position),mesh.quaternion.angleTo(atRest[j].rotation)),0);
    if(cause!=='bazooka-area'){
      const oldPosition=pp.clone(),oldRotation=camera.quaternion.clone();
      const target=largest.reduce((sum,{j})=>sum.add(effect.pieces[j].mesh.position),new THREE.Vector3())
        .multiplyScalar(1/largest.length);
      pp.copy(target).add(new THREE.Vector3(2.6,0,2.4));
      pp.y=environment.groundHeight(pp.x,pp.z)+.68;
      camera.lookAt(target);
      capture(cause+'-rest-close');
      pp.copy(oldPosition);camera.quaternion.copy(oldRotation);
    }
    return {cause,dead:b.dead,hidden:!b.mesh.visible,pieces:effect.pieces.length,rise,spread,largeRise,forward,fanGrowth,coatVertices,litCoatVertices,rest,drift,settled:effect.pieces.every(p=>p.settled),gaps:effect.pieces.map(p=>deathSurfaceGap(p.mesh))};
  };
  const launcher=spawn(point);launcher.mesh.updateMatrixWorld(true);
  const origin=launcher.mesh.localToWorld(new THREE.Vector3(3.2,.9,0));
  const target=launcher.mesh.localToWorld(new THREE.Vector3(0,.9,0));
  const direction=target.clone().sub(origin).normalize();
  // Even an exceptionally high HP direct target must fragment before splash.
  launcher.hp=launcher.maxHp=100000;
  launchRocket(new THREE.Raycaster(origin,direction),origin,launcher.hp/2,false,7,520);
  for(let i=0;i<=Math.ceil(rocketLifetime*120)&&rockets.length;i++)advanceRockets(1/120);
  if(launcher.hp!==0||!launcher.dead)throw Error('Direct impact must be lethal');
  const direct=verify(launcher,'bazooka-direct',direction);
  const fires=scene.children.filter(m=>m.visible&&m.name==='grom-fire');
  if(fires.length!==direct.pieces||fires.some(f=>!f.material.uniforms.fragmentFire.value))
    throw Error('Each direct fragment needs fire, without a terrain fire');
  FX.blast.forgetPieces(launcher.deathFragments.pieces);
  if(fires.some(f=>f.visible))throw Error('Fire outlived removed pieces');
  hide(launcher);
  for(const key of ['runner','armored','rabid','boss']){
    const target=spawn(point,key);target.mesh.updateMatrixWorld(true);
    const start=target.mesh.localToWorld(new THREE.Vector3(3.2,.9,0));
    const axis=target.mesh.localToWorld(new THREE.Vector3(0,.9,0)).sub(start).normalize();
    launchRocket(new THREE.Raycaster(start,axis),start,1,false,7,1);
    for(let i=0;i<=Math.ceil(rocketLifetime*120)&&rockets.length;i++)advanceRockets(1/120);
    if(!target.dead||!target.deathFragments||!target.lastHitMeta.rocketDirection)
      throw Error('Direct impact failed for '+key);
    FX.blast.forgetPieces(target.deathFragments.pieces);hide(target);
  }
  const splash=spawn(point);
  splash.visual.setLod(10000,'low',2);
  explode(point,7,splash.hp+1,'bazooka');const area=verify(splash,'bazooka-area');hide(splash);
  const mined=spawn(point),mineMesh=buildDeployableMesh('mine');
  mined.mesh.updateMatrixWorld(true);
  mineMesh.position.copy(mined.mesh.localToWorld(new THREE.Vector3(0,0,.45)));
  mineMesh.position.y=environment.groundHeight(mineMesh.position.x,mineMesh.position.z)+.02;
  const mineDistance=Math.sqrt(horizontalDistanceSq(mined.mesh.position,mineMesh.position));
  if(mineDistance<.25||mineDistance>.7)throw Error('Unexpected offset of the mine fixture: '+mineDistance);
  scene.add(mineMesh);
  const mine={type:'mine',mesh:mineMesh,age:2,armTime:1.05,removed:false,triggered:false};deployables.push(mine);
  mined.hp=1;updateDeployables(.1);
  const mineDust=FX.smokePool.some(({mesh})=>mesh.visible&&mesh.material.color.getHex()===0xb8a084);
  const minedResult=verify(mined,'mine');minedResult.triggered=mine.triggered&&mine.removed;
  minedResult.dust=mineDust;
  // A single event may remove an earlier entry as well as the current one.
  const held=spawn(point),cage=buildDeployableMesh('trap');
  held.mesh.rotation.y=0;held.syncGroundSupport();held.hp=1;
  cage.position.copy(point);cage.position.z+=.45;scene.add(cage);
  const oldTrap={type:'trap',id:88,mesh:cage,age:1,armTime:.4,triggered:false};
  deployables.push(oldTrap);updateDeployables(.03);
  if(held.trappedBy!==oldTrap)throw Error('Missing occupied trap');
  const visitor=spawn(point),field=buildDeployableMesh('mine');
  visitor.mesh.position.x+=2.9;visitor.mesh.rotation.y=0;visitor.syncGroundSupport();
  visitor.hp=1;
  field.position.copy(visitor.mesh.position);field.position.z+=.45;scene.add(field);
  const fresh={type:'mine',id:89,mesh:field,age:2,armTime:1.05,triggered:false};
  const beforePair=P.kills;
  deployables.push(fresh);updateDeployables(.02);updateDeployables(.02);
  if(P.kills-beforePair!==2||!fresh.removed||!oldTrap.removed||held.trappedBy||deployables.length)
    throw Error('Mixed field cleanup failed');
  hide(visitor);hide(held);
  pp.copy(point).add(new THREE.Vector3(0,CFG.playerHeight,5));playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.35,0,0);
  scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return {corpses,trapped,heldVariants,six,history,site:{x:point.x,z:point.z,slope:grade(point)},blasts:[direct,area,minedResult],frames};
};
}`;
    await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+combatRendererHook))});
  });
  await page.goto(process.env.FOREST_URL);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'\u0412\u044b\u0439\u0442\u0438 \u043d\u0430 \u043e\u0445\u043e\u0442\u0443'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await reportCombatRenderer(page,browser);
  const {frames,...result}=await page.evaluate(()=>window.__deathTrapQA());
  for(const [name,png] of Object.entries(frames))writeFileSync(join(out,name+'.png'),Buffer.from(png,'base64'));
  await page.screenshot({path:join(out,'fragments.png')});
  writeFileSync(join(out,'death-trap.json'),JSON.stringify({browser:browser.version(),result,errors},null,2));
  console.log(JSON.stringify({browser:browser.version(),site:result.site,blasts:result.blasts,errors}));
  for(const c of result.corpses){assert.ok(c.settled&&!c.fragments&&Math.abs(c.roll-Math.PI/2)<1e-6&&Math.abs(c.gap-.018)<1e-5,JSON.stringify(c));}
  assert.deepEqual(result.history,[100,100,99]);
  assert.deepEqual(result.six,{count:6,distinct:6,free:true,hud:'🪤 6   💣 0'});
  assert.equal(result.heldVariants.length,5);
  for(const v of result.heldVariants)assert.ok(v.miss&&v.held&&v.steady,JSON.stringify(v));
  assert.deepEqual(result.trapped,{caught:true,move:0,hpLoss:0,killDelta:0,stillHeld:true,released:true});
  for(const b of result.blasts){assert.ok(b.dead&&b.hidden&&b.pieces>=6&&b.rise>.3&&b.spread>1&&b.settled&&b.gaps.every(g=>g>-.001&&g<=.02),JSON.stringify(b));}
  const [direct,,mine]=result.blasts;
  assert.ok(direct.forward>.35,'Large pieces move in the direction of a side hit');
  assert.ok(direct.fanGrowth>.4,'Large pieces separate across the direction of the hit');
  assert.ok(mine.largeRise>direct.largeRise*1.6,'A mine lifts large pieces higher than a side hit');
  for(const blast of result.blasts){
    assert.ok(blast.coatVertices>0&&blast.litCoatVertices/blast.coatVertices>.99,'The posed coat preserves usable lighting normals');
    assert.ok(blast.drift<1e-6,'Settled pieces stay still');
    for(const piece of blast.rest){
      assert.ok(piece.minGap>=-.025,'The settled shape must not cut through the terrain');
      assert.ok(piece.nearFraction>=.10&&piece.centerGap<=.012+piece.radius*.09,
        'The body of each large piece rests against the terrain: '+JSON.stringify(piece));
    }
  }
  assert.ok(mine.dust,'A mine starts a ground dust effect');
  assert.ok(mine.triggered);assert.deepEqual(errors,[]);
  console.log('Boar corpse, launcher direct/splash, mine and persistent trap PASS');
}catch(e){await captureBrowserFailure(browser,'boar-death-trap');throw e;}finally{await browser.close();}

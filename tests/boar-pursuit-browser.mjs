import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {observePage,installSafePointerLock} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
await installSafePointerLock(page.context(),true);observePage(page,errors);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
let sourceHash;
try{
  await page.route('**/src/game/runtime.js',async route=>{
    const response=await route.fetch(),raw=await response.text(),source=raw.replace(/\r\n/g,'\n'),marker='init();\n}';
    sourceHash=createHash('sha256').update(raw).digest('hex');
    assert.ok(source.includes(marker));
    const hook=String.raw`init();
window.__pursuit=(group=false)=>{
  gamePaused=true;spawnTimer=-1e9;contract=null;
  menu.prefs.invulnerable=menu.prefs.stopBoars=false;
  const pp=playerObj.position,s=shops[0],cases=[],landings=[];
  function clear(){
    for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
    boars=[];_boarMeshes=[];
    P.onGround=true;P.vel.set(0,0,0);P.hp=100;P.armor=P.damageGrace=0;
  }
  function target(x,z){pp.set(x,playerFloorHeight(x,z),z);}
  function spawn(x,z,key){
    const b=new Boar(new THREE.Vector3(x,0,z),1,key==='boss',key);
    boars.push(b);b.state=BS.CHASE;b.chargeCooldown=.25;
    b.mesh.rotation.y=Math.atan2(pp.x-x,pp.z-z);b.syncGroundSupport();return b;
  }
  const panels=[s.door.pivot.children[0],s.door.right.children[0]];
  function checkDebris(){
    // Observe the actual detached panels, not the now-empty hinge pivots.
    function snapshot(){
      scene.updateMatrixWorld(true);
      const frames=panels.filter(panel=>{
        let node=panel;
        while(node&&node!==scene&&node.visible)node=node.parent;
        return node===scene&&panel.matrixWorld.determinant()>.99;
      });
      const pieces=[],mat=new THREE.Matrix4();
      scene.getObjectByName('shop-door-remains')?.traverseVisible(m=>{
        if(!m.isInstancedMesh)return;
        for(let i=0;i<m.count;i++){
          m.getMatrixAt(i,mat);mat.premultiply(m.matrixWorld);
          if(mat.determinant()>1e-10)pieces.push(mat.toArray());
        }
      });
      return {frames:frames.map(p=>p.matrixWorld.toArray()),pieces};
    }
    const before=snapshot(),save=pp.clone();
    target(115,120);updateShopVisuals();
    for(let i=0;i<3600;i++)updateShopDoors(.05);
    pp.copy(save);updateShopVisuals();
    const after=snapshot();
    return {start:before.frames.length,end:after.frames.length,pieces:after.pieces.length,
      same:JSON.stringify(before)===JSON.stringify(after),free:solidSweepFraction(s.x,s.z+5,0,-3)===1};
  }
  function tipClearance(b,sign){
    const m=b.visual.mesh,v=new THREE.Vector3(),a=m.geometry.attributes.position;
    b.mesh.updateMatrixWorld(true);
    let distance=Infinity;
    for(let i=0;i<a.count;i++){
      if(a.getZ(i)<1.17)continue;
      v.fromBufferAttribute(a,i);m.boneTransform(i,v);v.applyMatrix4(m.matrixWorld);
      distance=Math.min(distance,(v.z-s.z-3.5)*sign);
    }
    return distance;
  }
  function step(b,dt){
    updateShopDoors(dt);
    for(const actor of boars)actor.update(dt,pp);
    return b.mesh.position;
  }
  function chase(name,b,dt,seconds){
    const r={name,hit:false,blocked:false,entered:false,hits:[],crossed:false,maxX:0,earlyHit:false};
    if(name.startsWith('closed'))r.clearance=Infinity;
    for(let i=0;i<seconds/dt;i++){
      const before=s.door.hp,closed=name.startsWith('closed')&&!s.door.broken;
      const p=step(b,dt);
      r.blocked ||= isBlocked(p,boarSolidExtra(b));
      r.entered ||= withinShop(s,p);
      r.crossed ||= p.z<pp.z+3.75;r.maxX=Math.max(r.maxX,Math.abs(p.x-pp.x));
      if(s.door.hp<before)r.hits.push({time:i*dt,hp:s.door.hp});
      if(closed&&(P.hp<100||r.entered))r.earlyHit=true;
      if(closed&&b.ram&&!s.door.broken)r.clearance=Math.min(r.clearance,tipClearance(b,1));
      if(P.hp<100){r.hit=true;r.seconds=i*dt;break;}
    }
    r.end=[b.mesh.position.x-pp.x,b.mesh.position.z-pp.z];cases.push(r);return r;
  }
  clear();
  if(group==='reverse'){
    menu.prefs.reduced=true;
    s.door.target=0;setShopDoorAngle(s.door,0);target(s.x,s.z+10);
    const inside=spawn(s.x,s.z-.1,'boss');
    let brokenAt=null,damage=false,clearance=Infinity;
    const steps=[];
    for(let i=0;i<320&&P.hp===100;i++){
      const before=s.door.hp;
      step(inside,.05);
      if(before>s.door.hp)steps.push(s.door.hp);
      if(!s.door.broken&&inside.ram)clearance=Math.min(clearance,tipClearance(inside,-1));
      if(!s.door.broken&&P.hp<100)damage=true;
      if(s.door.broken&&brokenAt===null)brokenAt=i;
    }
    const exited=!withinShop(s,inside.mesh.position);
    const remains=checkDebris();
    clear();return {steps,clearance,remains,brokenAt,damage,exited,hidden:!s.door.pivot.visible&&!s.door.right.visible};
  }
  if(group==='collapse'){
    s.door.target=0;setShopDoorAngle(s.door,0);target(s.x,s.z-2.2);
    const ram=spawn(s.x,s.z+10,'normal');
    for(let i=0;i<600&&!s.door.broken;i++)step(ram,.025);
    if(!s.door.broken)throw Error('Door still intact');
    clear();
    // Drop the shop while the frames and glass are still in flight.
    const point=new THREE.Vector3(s.x,s.base+1,s.z+3.5);
    destroyScenery({receiver:{site:s},point},new THREE.Vector3(0,0,-1));
    for(let i=0;i<640;i++)FX.update(.05);
    return {cleared:!shops.includes(s)&&!s.collapse.root.parent,remains:checkDebris()};
  }
  if(group){
    s.door.target=0;setShopDoorAngle(s.door,0);target(s.x,s.z-2.2);
    const groupActors=[-.85,.85].map(x=>spawn(s.x+x,s.z+5.06,'normal'));
    for(const [i,o] of groupActors.entries()){
      o.speed=4;o.mesh.rotation.y=(i===0?1:-1)*Math.PI/2;
    }
    const pack=chase('closed-pack',groupActors[0],.025,16);
    const crossed=new Set();
    for(let i=0;i<320;i++){
      target(s.x+3.1,s.z-2.95);step(groupActors[0],.025);
      for(const o of groupActors){
        if(withinShop(s,o.mesh.position))crossed.add(o);
        pack.blocked ||= isBlocked(o.mesh.position,boarSolidExtra(o));
      }
    }
    pack.admitted=crossed.size;
    pack.actors=groupActors.map(o=>[o.mesh.position.x-s.x,o.mesh.position.z-s.z]);clear();return pack;
  }
  // Same pair of trunks, wide and narrow. Use the actual swept tree grid.
  const trees=_treeColliders.slice(),scenery=structureBoxes.splice(0);
  for(const t of trees)_treeGrid.remove(t.x,t.z);
  for(const [key,half,dt] of [['boss',2.45,.02],['boss',3.08,.05],['normal',2.45,.02],['runner',1.93,.1]]){
    clear();target(44,34);
    for(const side of [-1,1])_treeGrid.add(44+side*half,44);
    const b=spawn(44,52,key);
    chase(key+'-'+half,b,dt,14);
    for(const side of [-1,1])_treeGrid.remove(44+side*half,44);
  }
  clear();target(44,34);
  structureBoxes.push({x:44,z:44,r:3.26});
  chase('rock',spawn(44,52,'armored'),.05,9);
  structureBoxes.pop();
  // Concave pocket. Progress requires going away from the destination first.
  clear();target(44,34);
  const pocket=[];
  for(const x of [-4,0,4])pocket.push([44+x,44]);
  for(const z of [47,50])for(const x of [40,48])pocket.push([x,z]);
  for(const [x,z] of pocket)_treeGrid.add(x,z);
  chase('backtrack',spawn(44,47.5,'boss'),.033,16);
  for(const [x,z] of pocket)_treeGrid.remove(x,z);
  clear();target(44,34);const mover=spawn(44,52,'runner');
  mover.chargeCooldown=10;
  for(let i=0;i<16;i++){target(44+i*.1,34);step(mover,.025);}
  const lead=mover.mesh.rotation.y;
  const predicted=Math.sin(lead)*(mover.mesh.position.z-pp.z)/-Math.cos(lead)+mover.mesh.position.x-pp.x;
  target(35,47);chase('new-bearing',mover,.025,9);
  for(const t of trees)_treeGrid.add(t.x,t.z);structureBoxes.push(...scenery);
  function setDoor(angle){
    s.door.target=angle;setShopDoorAngle(s.door,angle);
  }
  for(const [key,x,z,dt] of [['boss',0,11,.05],['boss',0,-9.6,.02],['runner',-9,1,.1],['armored',9,0,.033],['rabid',0,10,.05]]){
    clear();setDoor(Math.PI/2);target(s.x,s.z-1);
    chase('open-'+key+'-'+z,spawn(s.x+x,s.z+z,key),dt,17);
  }
  for(const [x,z,key] of [[4.72,-1.62,'normal'],[-4.7,-2.62,'runner'],[4.55,-2.1,'boss']]){
    clear();target(s.x+x,s.z+z);
    const b=spawn(s.x,s.z+10,key);b.foraging=true;b.state=BS.IDLE;
    chase('shelf-'+key,b,.025,15);
  }
  clear();target(s.x,s.z-2.35);
  const pack=[spawn(s.x,s.z+8.8,'normal'),spawn(s.x+3,s.z+11,'runner'),spawn(s.x-3,s.z+11,'armored')];
  const entered=new Set();let collided=false;
  for(let i=0;i<520;i++){
    target(s.x,s.z-2.35);step(pack[0],.025);
    for(const o of pack){
      if(withinShop(s,o.mesh.position))entered.add(o.variantKey);
      if(isBlocked(o.mesh.position,boarSolidExtra(o)))collided=true;
    }
  }
  clear();setDoor(0);target(s.x,s.z-1.6);
  const guard=spawn(s.x,s.z+8,'boss');
  function windup(b){for(let i=0;i<200&&!b.ram;i++)step(b,.025);return !!b.ram;}
  const started=windup(guard);
  menu.prefs.stopBoars=true;for(let i=0;i<90;i++)step(guard,.025);
  const frozen=s.door.hp;menu.prefs.stopBoars=false;
  const resumed=windup(guard);
  target(s.x+4,s.z+10);chase('leave-threshold',guard,.025,10);
  const cancelled=s.door.hp;
  clear();setDoor(0);target(s.x,s.z-1.6);
  const turn=spawn(s.x,s.z+8,'rabid');
  const opening=windup(turn);s.door.target=Math.PI/2;
  chase('opened-before-contact',turn,.025,8);
  const spared=s.door.hp;
  clear();setDoor(0);target(s.x+.8,s.z+2.7);
  const jammed=spawn(s.x,s.z+5.86,'normal');
  jammed.speed=4;jammed.mesh.rotation.y=Math.PI;
  s.door.target=shopDoorOpeningTarget(s);
  const outward=s.door.target<0;
  let jam=false;
  for(let i=0;i<180&&P.hp===100;i++){
    step(jammed,.025);jam ||= s.door.blocked;
  }
  const ajar={outward,jam,hp:s.door.hp,angle:s.door.angle,entered:withinShop(s,jammed.mesh.position),hit:P.hp<100};
  clear();setDoor(Math.PI/2);target(s.x,s.z+10);
  const exit=spawn(s.x-1.1,s.z-2.7,'normal');
  chase('exit-shop',exit,.025,10);
  function sample(b){
    const mesh=b.visual.mesh,p=new THREE.Vector3(),a=mesh.geometry.attributes.position;
    const eye=mesh.geometry.morphAttributes.position[0],f=mesh.morphTargetInfluences[0];
    b.mesh.updateMatrixWorld(true);
    let floor=Infinity,head=Infinity,body=Infinity,tip=Infinity;
    const points=[];
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i);const z=p.z;
      p.set(p.x+eye.getX(i)*f,p.y+eye.getY(i)*f,p.z+eye.getZ(i)*f);
      mesh.boneTransform(i,p);p.applyMatrix4(mesh.matrixWorld);
      const gap=p.y-playerFloorHeight(p.x,p.z)+CFG.playerHeight;
      floor=Math.min(floor,gap);
      if(z>1.08)head=Math.min(head,gap);
      if(z>1.38)tip=Math.min(tip,gap);
      if(z<.55&&z>-.8&&a.getY(i)>.54)body=Math.min(body,gap);
      points.push([p.x,p.y,p.z]);
    }
    return {floor,head,body,tip,points};
  }
  // Independent vertical rays through the posed triangles, spaced 4 cm apart.
  function profile(o,points,lower){
    const idx=o.visual.mesh.geometry.index.array,grid=new Map(),res=25;
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),hit=new THREE.Vector3();
    const ray=new THREE.Ray(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
    for(let i=0;i<idx.length;i+=3){
      a.fromArray(points[idx[i]]);b.fromArray(points[idx[i+1]]);c.fromArray(points[idx[i+2]]);
      const {x,z}=a,{x:u,z:w}=b,{x:r,z:t}=c;
      for(let ix=Math.ceil(Math.min(x,u,r)*res);ix<=Math.max(x,u,r)*res;ix++){
        for(let iz=Math.ceil(Math.min(z,w,t)*res);iz<=Math.max(z,w,t)*res;iz++){
          ray.origin.set(ix/res,Math.max(a.y,b.y,c.y)+1,iz/res);
          if(!ray.intersectTriangle(a,b,c,false,hit))continue;
          const key=ix*65536+iz,py=hit.y;
          let col=grid.get(key);
          if(!col)grid.set(key,col={x:ix/res,z:iz/res,min:py,max:py});
          col.min=Math.min(col.min,py);col.max=Math.max(col.max,py);
        }
      }
    }
    const center=new THREE.Vector3(0,.84,0).applyMatrix4(o.mesh.matrixWorld);
    const yaw=o.mesh.rotation.y,cos=Math.cos(yaw),sin=Math.sin(yaw),scale=o.mesh.scale.x;
    let gap=Infinity,mid=Infinity,front=Infinity,rear=Infinity,nearest=Infinity;
    for(const [key,col] of grid){
      const floor=playerFloorHeight(col.x,col.z)-CFG.playerHeight;
      const base=Math.max(floor,lower.get(key)??-Infinity),d=col.min-base;
      const dx=(col.x-center.x)/scale,dz=(col.z-center.z)/scale;
      const along=dx*sin+dz*cos,side=dx*cos-dz*sin;
      gap=Math.min(gap,d);
      if(Math.hypot(dx,dz)<.44)mid=Math.min(mid,d);
      if(Math.abs(side)<.44&&along>.12&&along<.69)front=Math.min(front,d);
      if(Math.abs(side)<.44&&along<-.12&&along>-.72)rear=Math.min(rear,d);
      if(d<.07)nearest=Math.min(nearest,Math.hypot(dx,dz));
      lower.set(key,Math.max(base,col.max));
    }
    const bones=o.visual.bones;
    const spine=ForestHunter.assets.boar.bones.length;
    const curve=bones.length>spine?Math.abs(bones[spine].rotation.y-bones[spine+1].rotation.y):0;
    return {gap,mid,front,rear,nearest,curve,settled:o.deathPose.settled};
  }
  function fall(b,side){
    b.arrowSide=side;
    b.takeDmg(b.hp+1,null,{weaponType:'pistol'});
    let min=Infinity;
    for(let i=0;i<12;i++){
      b.update(.08,pp);if(i%2===0)min=Math.min(min,sample(b).floor);
    }
    const {points,...rest}=sample(b);
    landings.push({key:b.variantKey,side:b.deathPose.side,min,...rest});return points;
  }
  for(const key of ['normal','runner','armored','rabid','boss'])for(const side of [-1,1]){
    clear();target(87,-48);const b=spawn(87,-54,key);b.mesh.rotation.y=side*1.14;b.syncGroundSupport();fall(b,side);
  }
  clear();target(s.x,s.z+4);fall(spawn(s.x,s.z,'normal'),1);
  clear();target(42,47);
  const a=spawn(42,42,'normal'),first=fall(a,1);
  const fixed=a.mesh.position.clone();
  const b=spawn(40.3,42,'normal');b.mesh.rotation.y=0;b.syncGroundSupport();
  const second=fall(b,-1);
  const cells=new Set(),cell=([x,y,z])=>[x,y,z].map(t=>Math.floor(t*13)).join(',');
  for(const v of first)cells.add(cell(v));
  const shared=second.filter(v=>cells.has(cell(v))).length;
  const shifted=a.mesh.position.distanceTo(fixed);
  // Three simultaneous falls reserve their spaces before any of them settles.
  clear();target(44,40);
  const crowd=[-1.72,0,1.72].map(x=>spawn(44+x,46,'normal'));
  for(const [i,o] of crowd.entries()){
    o.mesh.rotation.y=0;o.syncGroundSupport();o.arrowSide=i===0?-1:1;
    o.takeDmg(o.hp+1,null,{weaponType:'pistol'});
  }
  for(let i=0;i<11;i++)step(crowd[0],.075);
  cells.clear();let crowdShared=0;
  for(const o of crowd){
    const cloud=sample(o).points;crowdShared+=cloud.filter(v=>cells.has(cell(v))).length;
    for(const v of cloud)cells.add(cell(v));
  }
  // Repeated falls in exactly the same place, with no free lane to roll into.
  clear();target(44,40);cells.clear();
  const pile=[],fieldSupport=new Map();
  for(let i=0;i<6;i++){
    const o=spawn(44,46,'normal');o.mesh.rotation.y=0;o.syncGroundSupport();o.arrowSide=1;
    o.takeDmg(o.hp+1,null,{weaponType:'pistol'});
    for(let j=0;j<10;j++)o.update(.08,pp);
    const {points,floor}=sample(o);
    pile.push({floor,...profile(o,points,fieldSupport),center:[o.mesh.position.x-44,o.mesh.position.z-46]});
  }
  // Removing the base must not leave the upper bodies in the air.
  for(const o of boars.slice(0,4)){o.removed=true;releaseBodySupport(o);}
  for(let i=0;i<5;i++)step(boars[4],.05);
  const released=boars.slice(4).map(o=>sample(o).floor);
  // Recreate the crowded aisle. In the simultaneous case the game visits
  // the newest animal first, while its supports are still moving.
  function stockroom(together,depth=-.9,count=7,remove=[0,2]){
    clear();target(s.x,s.z-3.1);
    const variants=['normal','armored','rabid','runner','normal','normal','armored'];
    const pile=[];
    function tick(n){
      for(let j=0;j<n;j++)for(let i=pile.length-1;i>=0;i--)pile[i].update(.075,pp);
    }
    function inspect(){
      const lower=new Map();
      return pile.filter(o=>!o.removed).map(o=>{
        const {points,floor}=sample(o);
        return {floor,...profile(o,points,lower)};
      });
    }
    for(let i=0;i<count;i++){
      const angle=together?i*1.638:0;
      const o=spawn(s.x+(together?.23*Math.sin(angle):0),s.z+depth+(together?.28*Math.cos(angle):0),
        together?variants[i]:'normal');
      pile.push(o);o.mesh.rotation.y=angle;o.syncGroundSupport();o.arrowSide=together&&i%2?-1:1;
      o.takeDmg(o.hp+1,null,{weaponType:'pistol'});
      if(!together)tick(12);
    }
    if(together)tick(22);
    const before=inspect();
    const after=[];
    for(const id of remove){
      const o=pile[id];o.removed=true;scene.remove(o.mesh);releaseBodySupport(o);
      tick(14);after.push(inspect());
    }
    return {before,after};
  }
  const stacks=[stockroom(false),stockroom(true),stockroom(true,.68,6,[1,3,2,0])];
  clear();setDoor(0);target(s.x,s.z-1.6);
  const ram=spawn(s.x,s.z+10,'normal');
  const closed=chase('closed-normal',ram,.025,15);
  closed.broken=!!s.door.broken;
  closed.remains=checkDebris();
  closed.ghost=solidSweepFraction(s.x,s.z+5,0,-3)<1||shopBlocksAttack(new THREE.Vector3(s.x,0,s.z+5),pp);
  target(s.x,s.z+4.5);closed.prompt=shopInteraction()?.kind==='door';
  clear();
  return {cases,ajar,crowdShared,stacks,pile,released,landings,shared,shifted,predicted,entered:[...entered],collided,
    started,resumed,opening,frozen,cancelled,spared};
};
}`;
    await route.fulfill({response,body:source.replace(marker,()=>hook)});
  });
  async function run(mode){
    await page.goto(process.env.FOREST_URL);
    await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
    await page.locator('#hunt-btn').click();
    await page.getByRole('button',{name:'Выйти на охоту'}).click();
    await page.waitForFunction(()=>!!document.pointerLockElement);
    return page.evaluate(mode=>window.__pursuit(mode),mode);
  }
  const result=await run(false);
  result.pack=await run(true);
  result.reverse=await run('reverse');
  result.collapse=await run('collapse');
  writeFileSync(join(out,'pursuit.json'),JSON.stringify({sourceHash,...result,errors},null,2));
  assert.deepEqual(errors,[]);
  for(const c of result.cases){
    assert.ok(c.hit&&!c.blocked&&!c.earlyHit,JSON.stringify(c));
    if(/^(open|closed|shelf)/.test(c.name))assert.ok(c.entered,JSON.stringify(c));
    if(c.name==='boss-2.45')assert.ok(c.maxX>5);
    if(c.name==='boss-3.08'||c.name==='normal-2.45')assert.ok(c.maxX<.5);
    if(c.name.startsWith('closed')){
      assert.ok(c.hits.length>=3&&c.broken&&!c.ghost&&!c.prompt);
      assert.ok(c.clearance>.01&&c.clearance<.23,JSON.stringify(c));
      assert.ok(c.hits.every((h,i)=>!i||h.hp<c.hits[i-1].hp&&h.time-c.hits[i-1].time>.48));
    }
  }
  for(const r of result.landings)assert.ok(r.min>=-.001&&r.floor>=0&&r.head<.046&&r.body<.078,JSON.stringify(r));
  assert.ok(result.pack.hit&&result.pack.admitted===2&&result.pack.hits.length===5&&result.pack.entered&&!result.pack.earlyHit&&!result.pack.blocked,JSON.stringify(result.pack));
  assert.ok(result.collapse.cleared);
  for(const [remains,pieces] of [[result.cases.find(c=>c.name==='closed-normal').remains,42],
    [result.reverse.remains,8],[result.collapse.remains,42]]){
    assert.equal(remains.start,2);assert.equal(remains.end,2);assert.equal(remains.pieces,pieces);
    assert.ok(remains.same&&remains.free,JSON.stringify(remains));
  }
  assert.deepEqual(result.reverse.steps,[58,16,0]);
  assert.ok(result.reverse.clearance>.01&&result.reverse.clearance<.26,JSON.stringify(result.reverse));
  assert.ok(result.reverse.brokenAt>0&&result.reverse.exited&&!result.reverse.damage&&result.reverse.hidden,JSON.stringify(result.reverse));
  assert.ok(result.predicted>.5);
  assert.ok(result.started&&result.resumed&&result.opening);
  assert.equal(result.frozen,100);assert.equal(result.cancelled,100);assert.equal(result.spared,100);
  assert.equal(result.entered.length,3);assert.equal(result.collided,false);
  assert.ok(result.ajar.outward&&result.ajar.hit&&result.ajar.hp===100,JSON.stringify(result.ajar));
  assert.ok(result.released.every(h=>h>=0&&h<.03),JSON.stringify(result.released));
  // Contacting skins can occupy the same 7.7 cm voxel. Measure the actual
  // gap from underside to the highest triangle directly below instead.
  function supported(items){
    for(const p of items){
      assert.ok(p.settled&&p.floor>=0&&p.gap>=0&&p.gap<.06,JSON.stringify(p));
      assert.ok(p.nearest!==null&&p.nearest<.59&&p.mid!==null&&p.mid<.16,JSON.stringify(p));
    }
  }
  supported(result.pile);
  for(const stack of result.stacks){
    assert.ok(stack.before.filter(p=>p.floor>.2&&p.curve>.12).length>=2);
    supported(stack.before);
    for(const group of stack.after)supported(group);
  }
  assert.ok(result.stacks[0].before.every(p=>p.front!==null&&p.rear!==null&&p.front<.14&&p.rear<.14));
  assert.equal(result.crowdShared,0);assert.equal(result.shared,0);assert.equal(result.shifted,0);
  console.log('Boar pursuit, breach and resting poses PASS');
}finally{await browser.close();}


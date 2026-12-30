// Injected by coast-browser.cjs in an isolated browser context with a frozen hunt clock.
const assert=require('node:assert/strict');
const path=require('node:path');
function probe(){
 const selected=()=>P.weapons[P.curWeapon];
 const change=type=>{switchWeapon(P.weapons.findIndex(w=>w.type===type));return selected();};
 const ammo=w=>w.curAmmo+w.totalAmmo;
 window.audit={
 move(dt){
   const z=playerObj.position.z;
   updatePlayer(dt);
   return {forward:z-playerObj.position.z,moving:actionActive('up'),running:actionActive('run')};
 },
 level(){
   const w=change('shotgun');
   grantXP(P.xpToNext-P.xp,false);processUpgradeQueue();
   return {action:w.action,level:P.level,stop:mastery.active('stop',P,menu.prefs),offered:[...document.querySelectorAll('#uopts button')].map(e=>e.dataset.skill)};
 },
 defeat(){
   P.score=782; P.kills=6;
   const before=localStorage.getItem('forestHunterBest')===null;
   const original=Storage.prototype.setItem;let rejected=0;
   Storage.prototype.setItem=function(k,v){
     if(['forestHunterBest','forestHunterHistoryV2','forestHunterDifficultyRecordsV2'].includes(k)){rejected++;throw new DOMException('test storage quota','QuotaExceededError');}
     return original.apply(this,arguments);
   };
   try{
    playerTakeDmg(9999); for(let i=0;i<60&&deathCinematic;i++)updateDeathCinematic(.05);
    return {before,over:gameOver,score:P.score,rejected,warning:!document.getElementById('save-warning').hidden,record:document.getElementById('final-record').innerText,newRecord:!document.getElementById('final-new-record').hidden,saved:localStorage.getItem('forestHunterBest')!==null};
   }finally{Storage.prototype.setItem=original;}
 },

 enter(){
   const shop=shops[0],x=shop.x,z=shop.z-3.43;
   playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
   const dir=new THREE.Vector3(x,shop.base+shop.keeper.root.position.y+1.55,shop.z+shop.keeper.root.position.z).sub(playerObj.position);
   playerObj.rotation.y=Math.atan2(-dir.x,-dir.z);camera.rotation.x=Math.atan2(dir.y,Math.hypot(dir.x,dir.z));
   P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();P.cash=6000;openShop(shop);return shopOpen;
 },
 buy(){
   const r=[['weapon','shotgun'],['weapon','crossbow'],['gear','reclaim-crossbow'],['weapon','trap'],['weapon','mine']].map(([k,t])=>[t,buyShopItem(k,t)]);
   renderShop();return r;
 },
 shotgun(){
   const w=change('shotgun');setAimState(true);P.critChance=0;
   const results=[];
   const native=Math.random;
   try{
    for(const yaw of [0, Math.PI/2, Math.PI/4]){
     playerObj.rotation.y=yaw;camera.rotation.set(0,0,0);
     let s=32781;Math.random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
     const n=pellets.length;w.lastShot=-1e9;shootOnce=true;shoot();
     const side=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),fwd=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
     const ps=pellets.slice(n);
     const width=axis=>{const offsets=ps.map(p=>p.ray.direction.dot(axis)/p.ray.direction.dot(fwd)*50);return Math.max(...offsets)-Math.min(...offsets)};
     results.push({yaw,count:ps.length,width50m:width(side),height50m:width(new THREE.Vector3(0,1,0)),damage:ps[0]?.damage,action:w.action});
    }
   }finally{Math.random=native;setAimState(false);}
   updateHUD();return {shots:results,shown:DOM.wstats.textContent};
 },
 arrow(){
   const w=change('crossbow');setAimState(true);
   for(const tree of _treeColliders){
    if(Math.max(Math.abs(tree.x),Math.abs(tree.z))>160)continue;
    const x=tree.x-4,z=tree.z,ox=tree.x-1.70;
    const y=playerFloorHeight(x,z),oy=playerFloorHeight(ox,z);
    if(isBlocked(new THREE.Vector3(x,y,z))||isBlocked(new THREE.Vector3(ox,oy,z))||Math.abs(y-oy)>.25||playerSweep(x,z,ox-x,0)<.999)continue;
    const rc=new THREE.Raycaster(new THREE.Vector3(x,y,z),new THREE.Vector3(1,0,0),0,5);
    const test=traceShot(rc,5,true,true);
    if(test.obstacle?.receiver!==tree.impact||test.first.type==='boar'||test.first.type==='prop')continue;
    playerObj.position.set(x,y,z);playerObj.rotation.y=-Math.PI/2;camera.rotation.set(0,0,0);camera.position.set(0,0,0);
    const before=ammo(w);
    w.lastShot=-1e9;shootOnce=true;shoot();
    const a=arrows.at(-1);if(!a)return {failed:'no launch',weapon:w.type,aiming:P.aiming};
    const recover=a.shot.mod.recover;
    const actual=traceShot(new THREE.Raycaster(a.ray.origin,a.ray.direction,0,5),5,true,true);
    advanceArrows(.05);
    const after=ammo(w),attached=!!a.mesh.parent,listed=arrows.includes(a);
    playerObj.position.set(ox,oy,z);advanceArrows(.05);
    const distance=a.point?.distanceTo(playerObj.position);
    setAimState(false);
    return {tree:[tree.x,tree.z],match:actual.obstacle?.receiver===tree.impact,receiverKind:a.root?.kind,stuck:a.stuck,attached,listed,distance,accessory:w.accessory,recover,before,after,approached:ammo(w)};
   }
   return {failed:'no tree'};
 },
 setTrap(t){const w=change(t);w.lastShot=-1e9;updateHUD();return w.type;},
 place(t){
    const w=selected(),before=ammo(w),n=deployables.length;
    const reason=sledPlacement(t),x=sledPoint.x,level=sledPoint.y;
    shootOnce=true;shoot();
    return {reason,x,level,delta:deployables.length-n,before,after:ammo(w),water:seaDepth(sledPoint),winter:environment.weather().winter};
 }
 };
}

async function check({page,call,out}){
  const test=(key,...args)=>page.evaluate(([k,a])=>audit[k](...a),[key,args]);
  const view=(x,z,yaw,pitch=0,season='summer')=>call('view',x,z,yaw,pitch,'day','clear',0,season);
  const locked=()=>page.waitForFunction(()=>!!document.pointerLockElement);
  const close=async()=>{await page.locator('#shop-close').click();await locked();};
  await call('quality','low');
  await view(0,0,0);
  await page.keyboard.down('w');
  const control=await test('move',.08);
  await page.keyboard.down('ShiftRight');
  const sprint=await test('move',.08);
  await page.keyboard.up('ShiftRight');await page.keyboard.up('w');
  assert.ok(control.forward>0&&!control.running&&sprint.running&&sprint.forward>control.forward);
  await page.keyboard.press('Escape');
  await page.locator('#pause-screen [data-action=controls]').click();
  await page.locator('[data-action="bind:up"]').click();await page.keyboard.press('ShiftRight');
  assert.match(await page.locator('[data-action="bind:up"]').innerText(),/Shift R/i);
  assert.match(await page.locator('[data-action="bind:run"]').innerText(),/Shift L/i);
  await page.keyboard.press('Escape');await page.locator('#resume-btn').click();await locked();
  await view(0,0,0);await page.keyboard.down('ShiftRight');
  const rebound=await test('move',.08);await page.keyboard.up('ShiftRight');
  assert.ok(rebound.moving&&!rebound.running&&Math.abs(rebound.forward-control.forward)<1e-6,JSON.stringify(rebound));

  assert.ok(await test('enter'));
  const buys=await test('buy');
  assert.ok(buys.every(x=>x[1]),JSON.stringify(buys));await close();
  await view(10,-25,0);
  const {shots,shown}=await test('shotgun');
  console.log('Spread at 50 m',shots);
  assert.match(shown,/28 × 8/);
  assert.ok(shots[0].width50m>.01&&shots[0].height50m>.01);
  for(const shot of shots){
    assert.equal(shot.count,8);
    assert.ok(Math.abs(shot.width50m-shots[0].width50m)<1e-6);
    assert.ok(Math.abs(shot.height50m-shots[0].height50m)<1e-6);
  }

  const a=await test('arrow');
  console.log('Bolt recovery',a);
  assert.ok(a.match&&a.stuck&&a.recover&&a.distance<1.6&&a.listed&&a.attached,JSON.stringify(a));
  assert.equal(a.after,a.before-1);assert.equal(a.approached,a.before);
  for(const [t,z,season] of [['trap',0,'winter'],['mine',7,'summer']]){
    assert.equal(await test('setTrap',t),t);
    for(const yaw of [-Math.PI/2,Math.PI/2]){
      await view(432,z,yaw,-.4,season);
      const blocked=await test('place',t);
      assert.equal(blocked.reason,'sledBlocked');
      assert.equal(blocked.delta,0);assert.equal(blocked.after,blocked.before);
    }
    await view(396,z,Math.PI/2,-.4,season);
    const valid=await test('place',t);
    assert.equal(valid.delta,1,JSON.stringify(valid));assert.equal(valid.after,valid.before-1);
  }

  assert.ok(await test('enter'));
  await page.locator('[data-category="gear"]').click();
  await page.locator('[data-item="gear:slug-shotgun"]').click();
  await page.locator('button[data-kind=gear][data-type="slug-shotgun"]').click();
  await page.locator('[data-category="weapon"]').click();
  await page.locator('[data-item="weapon:shotgun"]').click();
  const shop=await page.locator('#shop-detail').innerText();
  assert.match(shop,/Медведь/i);
  assert.equal(await page.locator('#shop-detail .stat').first().locator('b').innerText(),'210');
  assert.doesNotMatch(shop,/Урон дробины|восемь дробин/i);
  assert.doesNotMatch(await page.locator('[data-item="weapon:shotgun"]').innerText(),/× 8/);
  await close();await view(10,-25,0);
  const slug=await test('shotgun');
  assert.match(slug.shown,/Медведь.*210/i);
  assert.ok(slug.shots.every(x=>x.count===1&&x.action==='slug'&&x.damage===210),JSON.stringify(slug));
  await page.screenshot({path:path.join(out,'slug.png')});
  const level=await test('level');
  assert.ok(level.action==='slug'&&!level.stop&&level.offered.length>0&&!level.offered.includes('stop'),JSON.stringify(level));
  await page.locator('#uopts button:enabled').first().waitFor();
  await page.keyboard.press('Digit1');await locked();

  const death=await test('defeat');
  assert.ok(death.before&&death.over&&death.rejected===3&&!death.newRecord&&!death.saved&&death.warning,JSON.stringify(death));
  assert.ok(!death.record.includes('782'));
  await page.screenshot({path:path.join(out,'retry.png')});
  await page.evaluate(()=>localStorage.setItem('forestHunterDifficultyRecordsV2',JSON.stringify({normal:{}})));
  await page.locator('#retry-save').click();
  assert.ok(await page.locator('#save-warning').isVisible());
  assert.ok(await page.locator('#final-new-record').isHidden());
  await page.evaluate(()=>localStorage.setItem('forestHunterDifficultyRecordsV2','{}'));
  await page.locator('#retry-save').click();
  assert.ok(await page.locator('#save-warning').isHidden());
  assert.ok(await page.locator('#final-new-record').isVisible());
  await page.locator('#death-home-btn').click();
  await page.waitForFunction(()=>window.audit&&document.documentElement.dataset.forestBoot==='ready'&&document.getElementById('start-screen').offsetHeight>0);
  assert.match(await page.locator('#start-record').textContent(),/782/);
  const saved=await page.evaluate(()=>['forestHunterBest','forestHunterDifficultyRecordsV2','forestHunterHistoryV2'].map(k=>JSON.parse(localStorage.getItem(k))));
  assert.equal(saved[0].score,782);assert.equal(saved[2].length,1);assert.equal(saved[2][0].score,782);
  assert.equal(saved[1][saved[2][0].difficulty].score,782);
}
module.exports={probe,check};

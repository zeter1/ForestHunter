// Injected only by the isolated coast-browser.cjs harness.
const assert=require('node:assert/strict');
function probe(){
  const shop=shops[0];
  window.fieldQA={
    enter(){
      const x=shop.x,z=shop.z-3.43;
      playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
      const dir=new THREE.Vector3(x,shop.base+shop.keeper.root.position.y+1.55,shop.z+shop.keeper.root.position.z).sub(playerObj.position);
      playerObj.rotation.y=Math.atan2(-dir.x,-dir.z);camera.rotation.x=Math.atan2(dir.y,Math.hypot(dir.x,dir.z));
      P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();P.cash=6000;openShop(shop);return shopOpen;
    },
    state(){
      for(let i=0;i<6;i++)updateViewMotion(.05);
      updateNavigator();
      const p=P.weapons[1],nav=gpsVisual.userData.navigation;
      return {gps:!!hunt.gps,selected:gpsRequested,visible:gpsVisual.visible,mode:nav?.mode,target:nav?.target,
        heading:nav?.heading,shots:P.shotCount,ammo:p.curAmmo,gun:p.model.visible,cash:P.cash,
        pistol:[p.rof,p.dmg,p.recoilScale,p.magazine],count:P.weapons.length,paused:gamePaused};
    },
    arsenal(value){menu.prefs.unlimitedArsenal=value;applyArsenalPreference();return this.state();},
    locale(en){menu.prefs.language=en?'en':'ru';applyGameLanguage(menu.prefs.language);},
    ready(){
      const w=P.weapons[P.curWeapon],now=performance.now();
      return {elapsed:now-w.lastShot,cooldown:1000/w.rof,remaining:w.visualReloadLeft,paused:gamePaused,
        gate:weaponFireGate(w,{now,aiming:true,unlimitedAmmo:unlimitedArsenalActive,shootOnce:true})};
    },
    launch(){
      coastQA.view(407,0,-Math.PI/2,.165,'day','clear',4);
      switchWeapon(P.weapons.findIndex(w=>w.type==='bazooka'));
      for(let i=0;i<22;i++)updateViewMotion(.05);
      setAimState(true);shootOnce=true;shoot();setAimState(false);
      return this.rocket(0);
    },
    sideView(){
      const r=rockets[0];
      const a=new THREE.Vector3(404,playerFloorHeight(404,16),16);
      const dir=r.position.clone().addScaledVector(r.direction,-24).sub(a).normalize();
      coastQA.view(a.x,a.z,Math.atan2(-dir.x,-dir.z),Math.asin(dir.y),'day','clear',0);
      return !coastQA.state().underwater;
    },
    rocket(n){
      for(let i=0;i<n;i++){FX.update(.025);advanceRockets(.025);updateReloads(.025);updateViewMotion(.025);}
      const r=rockets[0];
      if(!r)return {gone:true,active:FX.rocketModels.some(m=>m.visible)};
      return {age:r.age,travel:r.start.distanceTo(r.position),position:r.position.toArray(),visible:r.mesh.visible,
        glow:r.ember.scale.x,smoke:FX.smokePool.filter(p=>p.mesh.visible&&p.trail).length};
    }
  };
}
async function check({page,snap,call}){
  const run=(key,...args)=>page.evaluate(([k,a])=>fieldQA[k](...a),[key,args]);
  const state=()=>run('state');
  const wheel=async n=>{await page.mouse.wheel(0,n);await page.waitForFunction(()=>fieldQA.state().selected===true);};
  assert.equal((await run('arsenal',true)).count,10);
  await page.keyboard.press('1');await page.keyboard.press('F3');await page.keyboard.press('Shift+F3');
  await page.mouse.wheel(0,-100);
  await page.waitForFunction(()=>document.querySelector('.slot.active')?.dataset.type==='mine');
  assert.equal((await state()).gps,false);
  await run('arsenal',false);assert.equal(await run('enter'),true);
  await page.locator('[data-category="weapon"]').click();
  assert.equal(await page.locator('[data-item="gear:gps"]').count(),1);
  await page.locator('[data-category="gear"]').click();
  assert.equal(await page.locator('[data-item^="gear:"]').count(),77);
  const buy=async type=>{
    await page.locator('[data-item="gear:'+type+'"]').click();
    await page.locator('button[data-kind=gear][data-type="'+type+'"]').click();
  };
  await page.locator('[data-item^="gear:"] img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  assert.equal(await page.locator('[data-item^="gear:"] .module img:last-child').evaluateAll(imgs=>new Set(imgs.map(img=>img.src)).size),74);
  await snap('workshop');
  await buy('gps');
  assert.equal((await state()).cash,5800);
  assert.equal(await page.locator('[data-item="gear:gps"]').getAttribute('data-unavailable'),'shopOwned');
  await buy('brake-pistol');await buy('rapid-pistol');await buy('large-pistol');
  assert.deepEqual((await state()).pistol,[4.2,42,.55,18]);
  await page.locator('[data-item="gear:power-pistol"]').click();
  assert.match(await page.locator('#shop-detail').innerText(),/Лёгкий затвор/);
  await snap('modules');
  await buy('power-pistol');
  assert.deepEqual((await state()).pistol,[3.15,53,.55,18]);
  await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement);
  await call('view',0,17,0,-.05,'day','clear',12);
  await wheel(100);
  let d=await state();
  assert.ok(d.selected&&d.visible&&!d.gun&&d.mode==='map');
  await snap('gps-map');
  await page.mouse.click(640,350);assert.equal((await state()).mode,'compass');
  await page.mouse.click(640,350,{button:'right'});
  assert.match((await state()).target,/Лагерь 1/);
  await snap('gps-compass');
  await page.mouse.click(640,350);await page.keyboard.press('r');
  d=await state();assert.ok(d.mode==='map'&&d.selected&&d.shots===0&&d.ammo===12);
  await page.keyboard.press('Escape');await page.waitForFunction(()=>coastQA.state().paused);
  d=await state();assert.ok(!d.visible&&!d.selected);
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!coastQA.state().paused);
  await wheel(100);assert.equal((await state()).mode,'map');
  await page.keyboard.press('2');assert.ok((await state()).gun);
  await run('arsenal',true);await page.keyboard.press('1');await wheel(-100);assert.equal((await state()).mode,'map');
  await page.setViewportSize({width:1024,height:768});await run('locale',true);
  await call('view',390,50,-1.62,-.06,'day','overcast',4);
  await snap('gps-43');
  await page.mouse.click(400,200);await snap('compass-43');
  await page.mouse.wheel(0,100);await page.waitForFunction(()=>!fieldQA.state().selected);
  await page.setViewportSize({width:1600,height:900});await run('locale',false);
  let last=await run('launch');assert.ok(last.visible);
  for(const n of [5,15,34,32,28]){
    const f=await run('rocket',n);console.log('Flight',f);
    assert.ok(f.visible&&f.travel>last.travel&&f.smoke>0);
    if(f.age>.49&&f.age<.51)assert.ok(f.travel>68&&f.travel<71);
    last=f;
    await snap('rocket-'+Math.round(f.age*100));
  }
  assert.ok(last.travel>375);
  await page.setViewportSize({width:1024,height:768});
  await snap('rocket-43');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>coastQA.state().paused);
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!coastQA.state().paused);
  assert.deepEqual((await run('rocket',0)).position,last.position);
  const distant=await run('rocket',65);
  assert.ok(distant.visible&&distant.travel>580);
  await snap('rocket-450');
  assert.deepEqual(await run('rocket',65),{gone:true,active:false});
  // Simulation time is advanced manually. The fire-rate gate also uses a real clock.
  const gate=await run('ready');
  console.log('Second shot',gate);
  assert.equal(gate.remaining,0);assert.equal(gate.paused,false);
  await page.waitForFunction(()=>fieldQA.ready().gate==='ready',null,{timeout:5000});
  assert.ok((await run('launch')).visible);
  await run('rocket',18);await snap('rocket-reload-43');
  assert.ok(await run('sideView'));await snap('rocket-side');
  await run('rocket',36);await snap('rocket-seat-43');
  await run('rocket',37);await snap('rocket-return-43');
  await run('rocket',24);await snap('rocket-ready-43');
  assert.deepEqual(await run('rocket',130),{gone:true,active:false});
  console.log('Shop, upgrades, GPS and flight PASS');
}
module.exports={probe,check};

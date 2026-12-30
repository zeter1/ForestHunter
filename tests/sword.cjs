// Isolated scenario for coast-browser.cjs. Use actual input and render the same
// camera rig as the game. Only the test controls the clock and the encounter.
const assert=require('node:assert/strict');
function probe(){
  const cues=[],hitRates=[],regions=ForestHunter.audio.swordSounds.regions;
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){
    const value=start.apply(this,args);
    if(this.buffer?.duration>3.5&&this.buffer.duration<3.75){
      const cue=Object.keys(regions).find(k=>regions[k][0][0]===args[1]);
      if(cue)cues.push(cue);
      if(cue==='swordHit')hitRates.push(this.playbackRate.value);
    }
    return value;
  };
  const sword=P.weapons[0],pistol=P.weapons[1],shop=shops[0];
  const state=()=>({
    items:P.weapons.map(w=>w.type),selected:P.weapons[P.curWeapon].type,shots:P.shotCount,aim:P.aiming,
    ammo:pistol.curAmmo,stock:pistol.totalAmmo,kills:P.kills,health:boars.map(b=>b.hp),
    charging:boars.map(b=>b.state===BS.CHARGE),wounds:boars.map(b=>b.swordWound?.ticks||0),
    cash:P.cash,cues:cues.slice(),time:sword.cut?.age,hit:sword.cut?.impact,
    visible:sword.model.visible,alpha:sword.model.getObjectByName('alpha-fang').visible,
    reach:document.querySelector('#sword-ready i').style.transform,
    target:supplyWeapon().type,stats:DOM.wstats.textContent,
    pose:sword.model.getObjectByName('sword-wrist').position.toArray(),paused:gamePaused
  });
  let wall;
  window.swordQA={
    state,
    impact(){
      const marks=boars.map(b=>{
        const shader={uniforms:{},vertexShader:'',fragmentShader:''};
        b.visual.material.onBeforeCompile(shader);
        const u=shader.uniforms,count=u.uBoarCutCount.value;
        const axes=u.uBoarCutAxis.value.slice(0,count);
        return {count,bullet:u.uBoarHitCount.value,length:u.uBoarCuts.value[0].w,
          unit:axes.every(a=>Math.abs(Math.hypot(a.x,a.y,a.z)-1)<1e-5),age:axes[0]?.w,
          lastLength:u.uBoarCuts.value[count-1]?.w};
      });
      return {marks,resistance:sword.cut?.resistance||0,blocked:!!sword.cut?.blocked,hitRates,
        drops:scene.getObjectByName('boar-bullet-blood-drops').count,
        spray:scene.getObjectByName('boar-bullet-blood-mist').children.filter(o=>o.visible).length};
    },
    input(){return [actionActive('up'),actionActive('run'),P.aiming,shooting];},
    tryExit(){return !window.dispatchEvent(new Event('beforeunload',{cancelable:true}));},
    setup(){
      for(const b of boars){b.removed=true;scene.remove(b.mesh);}
      boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=10000;
      P.xpToNext=100000;menu.prefs.stopBoars=true;menu.prefs.reduced=false;
      coastQA.view(0,0,0,-.045,'day','clear',4);
      return state();
    },
    encounter(coords,charge=false){
      this.setup();
      menu.prefs.stopBoars=!charge;
      for(const [x,z,kind='normal'] of coords){
        const b=new Boar(new THREE.Vector3(x,environment.groundHeight(x,z),z),1,kind==='boss',kind);
        b.mesh.rotation.y=Math.atan2(-x,-z);b.mesh.updateMatrixWorld(true);
        if(charge){b.state=BS.CHARGE;b.chargeT=.84;b.chargeDir.set(0,0,1);}
        boars.push(b);
      }
      return state();
    },
    cover(on){
      if(on){
        wall={box:new THREE.Box3(new THREE.Vector3(-3,-2,-.54),new THREE.Vector3(3,4,-.44))};
        shopWalls.push(wall);
      }else shopWalls.splice(shopWalls.indexOf(wall),1);
    },
    tick(dt){
      if(!gamePaused){
        runSeconds+=dt;updateViewMotion(dt);mods.tick(dt);updateHUD();
        for(const b of boars)b.visual.updateHitMarks(dt);
        FX.bulletBlood.update(dt);
      }
      return state();
    },
    endHunt(){
      playerDie(null,true);
      const position=camera.position.clone();
      updateViewMotion(.5);
      return gameOver&&!sword.cut&&position.equals(camera.position);
    },
    empty(){pistol.curAmmo=1;pistol.totalAmmo=0;pistol.lastShot=-1e5;},
    supply(){claimHuntOption('supply',1,false);return state();},
    arsenal(value){menu.prefs.unlimitedArsenal=value;applyArsenalPreference();return state();},
    shop(){
      const x=shop.x,z=shop.z-3.43;
      playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
      P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();P.cash=6000;openShop(shop);return shopOpen;
    },
    language(lang){menu.prefs.language=lang;applyGameLanguage(lang);},
    reduced(value){menu.prefs.reduced=value;},
    clear(){coastQA.view(-5,0,.094,-.055,'day','clear',3);}
  };
}
async function check({page,snap,call}){
  const qa=(name,...args)=>page.evaluate(([k,a])=>swordQA[k](...a),[name,args]);
  const key=k=>page.keyboard.press(k);
  const click=async(button='left')=>{await page.mouse.down({button});await page.mouse.up({button});};
  const tick=t=>qa('tick',t),state=()=>qa('state');
  const fight=async(t,step=.05)=>{
    while(t>1e-7){const dt=Math.min(step,t);await tick(dt);t-=dt;}
    return state();
  };
  await page.setViewportSize({width:1280,height:720});
  let s=await qa('setup');assert.deepEqual(s.items,['sword','pistol']);assert.equal(s.selected,'pistol');
  // A browser gesture may request navigation without releasing either button.
  // Simulate the Opera identity in this single browser fixture. Native Opera
  // gesture interception itself requires the separate clean-profile check.
  assert.equal(await page.locator('.opera-notice:visible').count(),0);
  await page.evaluate(()=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:navigator.userAgent+' OPR/142.0'}));
  await qa('empty');await page.keyboard.down('KeyW');await page.keyboard.down('ShiftLeft');
  await page.mouse.down({button:'right'});await page.mouse.move(528,329);await page.mouse.down({button:'left'});
  assert.deepEqual(await qa('input'),[true,true,true,true]);
  assert.ok(await qa('tryExit'));assert.ok((await state()).paused);
  assert.deepEqual(await qa('input'),[false,false,false,false]);assert.equal(await qa('tryExit'),false);
  await page.mouse.up({button:'left'});await page.mouse.up({button:'right'});
  await page.keyboard.up('ShiftLeft');await page.keyboard.up('KeyW');
  await page.waitForFunction(()=>!document.pointerLockElement);
  const warning=page.locator('#menu-dialog[open] .opera-notice');
  assert.equal(await warning.locator('.opera-copy').getAttribute('href'),'opera://settings/shortcuts');
  await warning.locator('summary').click();
  assert.equal(await warning.locator('img[src]').evaluate(async img=>{await img.decode();return img.naturalWidth;}),950);
  assert.ok((await state()).paused);
  await page.locator('[data-action=resume-opera]').click();
  await page.waitForFunction(()=>!!document.pointerLockElement&&!swordQA.state().paused);
  // Opera may also consume mouseup without attempting to close the tab.
  await page.mouse.down({button:'right'});
  await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousemove',{buttons:0,movementX:1})));
  await page.mouse.up({button:'right'});
  await page.waitForFunction(()=>!document.pointerLockElement&&swordQA.state().paused);
  assert.ok(await warning.isVisible());
  await key('Escape');
  assert.ok((await state()).paused);
  await page.locator('#resume-btn').click();
  await page.waitForFunction(()=>!!document.pointerLockElement&&!swordQA.state().paused);
  await page.evaluate(()=>{delete navigator.userAgent;});
  s=await state();
  assert.equal(s.ammo,0);assert.equal(s.shots,1);
  assert.ok(await page.locator('#wslots .slot').first().evaluate(s=>s.classList.contains('suggested')));
  await key('1');await fight(.6);
  assert.equal((await qa('supply')).stock,24);
  await qa('encounter',[[0,-2]],true);
  await click();await click('right');await tick(.1);s=await tick(.05);
  assert.deepEqual(s.health,[330]);assert.equal(s.aim,false);assert.deepEqual(s.charging,[true]);
  s=await tick(.01);console.log('First cut',s);
  assert.deepEqual(s.health,[210]);assert.deepEqual(s.charging,[true]);
  const first=await qa('impact'),atContact=s.pose;
  assert.equal(first.marks[0].count,1);assert.equal(first.marks[0].bullet,0);assert.ok(first.marks[0].unit);
  assert.ok(first.drops>0&&first.drops<=80&&first.spray>0&&first.resistance>0);
  const loaded=(await tick(.04)).pose;
  await key('r');await fight(.41);assert.deepEqual((await state()).health,[210]);
  assert.equal((await qa('impact')).drops,0);
  await click('right');s=await fight(.44);assert.equal(s.kills,0);
  s=await tick(.01);assert.equal(s.kills,1);assert.equal(s.shots,1);
  assert.equal(s.stock,24);
  const second=await qa('impact');
  assert.equal(second.marks[0].count,2);assert.ok(second.marks[0].age>first.marks[0].age);
  assert.ok(second.marks[0].lastLength>first.marks[0].length);
  assert.ok(second.resistance>first.resistance&&second.hitRates[1]<second.hitRates[0]);
  await fight(.8);await qa('encounter',[[0,-2]]);
  await click('right');await tick(.1);await key('2');await fight(.5);await key('1');
  await fight(.8);assert.deepEqual((await state()).health,[330]);
  await qa('cover',true);await click();await fight(.16);
  const wall=await qa('impact');assert.ok(wall.blocked);assert.equal(wall.marks[0].count,0);
  s=await fight(.46);assert.deepEqual(s.health,[330]);
  await qa('cover',false);await qa('encounter',[[0,-4]]);
  await click('right');assert.deepEqual((await fight(1.21,.1)).health,[330]);
  await qa('encounter',[[0,2]]);
  await click();const air=(await fight(.16)).pose,passing=(await tick(.04)).pose;
  const miss=await qa('impact');assert.equal(miss.marks[0].count,0);assert.equal(miss.resistance,0);assert.equal(miss.drops,0);
  // Same direction after two quick swings. A free arc travels farther in 40 ms.
  assert.ok(Math.abs(loaded[0]-atContact[0])<Math.abs(passing[0]-air[0])*.65);
  assert.deepEqual((await fight(.41)).health,[330]);
  await qa('encounter',[[0,-2]]);
  await click('right');await tick(.08);await key('Escape');await page.waitForFunction(()=>swordQA.state().paused);
  s=await state();await snap('pause');assert.equal((await state()).time,s.time);
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!swordQA.state().paused);
  await fight(1.2,.1);assert.deepEqual((await state()).health,[110]);
  await qa('setup');await qa('clear');
  const capture=async(tag)=>{
    await key('2');await key('1');await tick(.1);await snap(tag+'-draw');await fight(.53);await snap(tag+'-ready');
    await click();await tick(.095);await snap(tag+'-wind');await tick(.065);await snap(tag+'-hit');
    await tick(.1);await snap(tag+'-follow');await fight(.36);await snap(tag+'-recover');
    await click();await fight(.16);await snap(tag+'-reverse');await fight(.45);
    await click('right');await fight(.28);await snap(tag+'-lift');await fight(.17);await snap(tag+'-chop');
    await fight(.21);await snap(tag+'-low');await fight(.55);await snap(tag+'-rest');
    await key('v');await fight(.72);await snap(tag+'-inspect');await fight(1.15,.1);
  };
  await capture('wide');
  await page.setViewportSize({width:1024,height:768});await capture('normal');
  await qa('reduced',true);await click();await fight(.16);await snap('reduced');await fight(.5);await qa('reduced',false);
  s=await qa('arsenal',true);assert.equal(s.items.length,10);
  await key('0');assert.equal((await state()).selected,'mine');
  await page.mouse.wheel(0,95);await page.waitForFunction(()=>swordQA.state().selected==='sword');
  assert.deepEqual((await qa('arsenal',false)).items,['sword','pistol']);
  assert.ok(await qa('shop'));
  await page.locator('[data-category="gear"]').click();
  await page.locator('[data-filter="sword"]').click();
  const items=page.locator('[data-item^="gear:"]');
  assert.equal(await items.count(),5);
  await items.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  assert.equal(await page.locator('[data-item="gear:alphaFang-sword"] img').first().getAttribute('src'),'src/assets/hud-icons/sword-alpha.png');
  await snap('workshop');
  for(const name of ['diamond','bloodEdge','lightGrip','cleave','alphaFang']){
    const type=name+'-sword';
    await page.locator('[data-item="gear:'+type+'"]').click();
    await page.locator('button[data-kind=gear][data-type="'+type+'"]').click();
  }
  s=await state();assert.equal(s.cash,3100);
  await page.locator('[data-go="detach"]').click();
  assert.equal((await state()).cash,s.cash);
  await page.locator('[data-go="equip"]').click();
  assert.equal((await state()).cash,s.cash);
  await snap('fitted');
  await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement);
  await qa('clear');s=await fight(.71);assert.ok(s.alpha);assert.match(s.stats,/192.*352/);
  await snap('alpha');
  await qa('language','en');s=await tick(0);assert.match(s.stats,/LMB 192.*RMB 352/);
  await qa('language','ru');
  await qa('encounter',[[-.88,-1.62],[.88,-1.62],[0,-4]]);
  await click();s=await tick(.1);assert.deepEqual(s.health,[330,330,330]);
  s=await tick(.04);console.log('Upgraded cut',s);assert.deepEqual(s.health,[138,138,330]);
  assert.deepEqual(s.wounds,[3,3,0]);
  assert.deepEqual((await qa('impact')).marks.map(m=>m.count),[1,1,0]);
  s=await fight(.36);assert.equal(s.time,undefined);
  await key('2');s=await fight(2.7,.1);assert.deepEqual(s.health,[93,93,330]);
  assert.deepEqual(s.wounds,[0,0,0]);
  assert.deepEqual((await qa('impact')).marks.map(m=>m.count),[1,1,0]);
  assert.equal(s.shots,1);
  for(const cue of ['swordDraw','swordLight','swordHeavy','swordHit','swordWood'])assert.ok(s.cues.includes(cue),cue);
  await key('1');await click('right');await tick(.1);
  assert.ok((await state()).time);assert.ok(await qa('tryExit'));
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!swordQA.state().paused);
  assert.ok(await qa('endHunt'));assert.equal(await qa('tryExit'),false);
  console.log('Sword, resistance, cuts, spray, timing, cover, browser exit, resume, upgrades, refit, bleed, audio and HUD PASS');
}
module.exports={probe,check};

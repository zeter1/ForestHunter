// Local, isolated hunt. The game loop is frozen by coast-browser after boot.
// All hooks below live only in its injected probe, never in the shipped page.
const assert=require('node:assert/strict');
function probe(){
  const rules=ForestHunter.game.stashes;
  let roll=null;
  const rng=ForestHunter.core.createSeededRng(13701);
  stashField=initCaches(()=>roll??rng());
  const list=stashField.list;
  const p=playerObj.position;
  let cache,signals=0;
  const play=snd;
  snd=(cue,...args)=>{if(cue==='gpsTarget')signals++;return play(cue,...args);};
  function advance(dt){
    runSeconds+=dt;stashField.update(runSeconds,dt);updateSledFocus(dt);
    updateNavigator();updateHUD();sceneDirty=true;
  }
  function show(x,z,dist=1.73,pitch=-.64,time='day'){
    coastQA.view(x,z+dist,0,pitch,time,'clear',2);
    advance(0);
  }
  function aim(kind,rank,night=false){
    const s={id:1000+Object.keys(rules.kinds).indexOf(kind),kind,rank,x:3,z:2,y:environment.groundHeight(3,2),
      night,yaw:.26,land:runSeconds,opened:null,expires:runSeconds+600};
    list.splice(0,1,s);cache=s;
    show(s.x,s.z,1.64,-.68,night?'night':'day');
    return [focusedCache()?.id===s.id,scene.children.find(m=>m.name==='stash-'+kind&&m.position.x===3)?.visible];
  }
  function state(){
    const node=scene.children.find(m=>m.name==='stash-'+cache.kind&&m.position.x===cache.x);
    return {cash:P.cash,levels:P.level,open:cache.opened,rewards:cache.rewards?.map(o=>o.type),
      models:scene.children.filter(g=>g.name.startsWith('stash-')).length,
      angle:node?.getObjectByName('lid').rotation.x,paused:gamePaused,time:runSeconds,
      markers:stashField.navigation().markers.map(m=>m.id),signals};
  }
  window.stashQA={
    initial(){
      menu.prefs.stopBoars=true;menu.prefs.invulnerable=true;spawnTimer=-1e9;
      const coords=list.map(s=>[s.x,s.z,s.y,environment.groundHeight(s.x,s.z),isBlocked(s,.9)]);
      const s=list[0];cache=s;
      const a=Math.sin(s.yaw),b=Math.cos(s.yaw);
      coastQA.view(s.x+a*1.49,s.z+b*1.49,s.yaw,-.73,'day','clear',1);
      advance(0);
      return {coords,id:focusedCache()?.id,count:list.length};
    },
    aim,state,advance,
    kit(){
      const body=scene.getObjectByName('field-kit-'+cache.kind);
      const flap=scene.getObjectByName('field-kit-'+cache.kind+'-lid');
      return [body.material.map.image?.naturalWidth||0,body.geometry.index.count,flap.geometry.index.count];
    },
    detail(age){
      cache.opened=runSeconds-age;
      show(cache.x,cache.z,1.31,-.87);
    },
    configure(k){
      if(k==='gps'){hunt.gps=true;equipGps();updateGpsPose(.35);advance(0);return gpsVisual.userData.navigation;}
      if(k==='f4'){menu.prefs.keys.reload='KeyE';menu.prefs.language='en';applyGameLanguage('en');}
      if(k==='back'){menu.prefs.keys.reload='KeyR';menu.prefs.language='ru';applyGameLanguage('ru');}
      if(k==='reduced')menu.prefs.reduced=true;
      if(k==='normal')menu.prefs.reduced=false;
      if(k==='far')show(cache.x,cache.z,2.7,-.49);
      if(k==='away')show(cache.x,cache.z,1.65,.21);
      if(k==='near')show(cache.x,cache.z);
      if(k==='wall'){
        const wall={box:new THREE.Box3(new THREE.Vector3(1,-10,2.95),new THREE.Vector3(5,20,3.05))};
        shopWalls.push(wall);const result=!!focusedCache();shopWalls.pop();return result;
      }
      if(k==='stow')stowGps();
      advance(0);
    },
    roll(n){roll=n;},
    guards(){
      cache.guarded=true;cache.guardsReady=false;
      const before=boars.length;
      show(cache.x,cache.z,31,0);
      advance(.1);advance(.1);
      return [boars.length-before,boars.filter(b=>b.cachePost===cache).length];
    },
    drop(){
      for(let i=0;i<61;i++){
        advance(10);
        const cargo=list.find(s=>s.kind==='drop'&&s.land>runSeconds);
        if(cargo){
          const target=stashField.navigation().target;
          const height=scene.getObjectByName('stash-drop').position.y-cargo.y;
          return [cargo.rank,cargo.land-runSeconds,list.length,target?.serial===cargo.id,height,isBlocked(cargo,6.6)];
        }
      }
      return [];
    },
    treasure(){
      const target=stashField.navigation().target;
      const found=list.find(s=>s.marked);
      return [found?.kind,found?.rank,target?.serial===found?.id,cache.rewards?.some(o=>o.type==='map')];
    },
    rig(){
      const mesh=scene.getObjectByName('drop-canopy');
      const data=mesh.geometry.attributes.position,cords=mesh.getObjectByName('suspension').geometry.attributes.position;
      const lid=mesh.parent.getObjectByName('lid'),metal=lid.children[0].geometry.attributes.position;
      const a=new THREE.Vector3(),v=new THREE.Vector3(),b=new THREE.Vector3();
      const nearest=(attr,pt)=>{
        let min=Infinity;
        for(let i=0;i<attr.count;i++)min=Math.min(min,v.fromBufferAttribute(attr,i).distanceTo(pt));
        return min;
      };
      return mesh.userData.lines.map(([down,up])=>{
        a.fromArray(up);b.fromArray(down);
        return [nearest(data,a),nearest(cords,a),nearest(cords,b),nearest(metal,b.sub(lid.position)),down.join('/')];
      });
    },
    cargo(age,angle=0,dist=22){
      cache.land=runSeconds-age;
      DOM.eventFeed.replaceChildren();
      if(age<0){
        coastQA.view(cache.x+Math.sin(angle)*dist,cache.z+Math.cos(angle)*dist,angle,
          Math.atan2(-4*age+2.6,dist),'day','clear',2);advance(0);
      }else show(cache.x,cache.z,age<3?10:1.75,age<3?.16:-.68);
      return [focusedCache()?.id===cache.id,scene.children.find(m=>m.name==='stash-drop'&&m.position.x===3)?.position.y-cache.y];
    },
    boostTest(){
      roll=null;stowGps();
      const until=runSeconds+2,gun=P.weapons[1],before=P.cash;
      menu.prefs.invulnerable=false;P.hp=P.maxHp;P.damageGrace=0;
      boosts.plate=boosts.supply=boosts.luck=boosts.stim=until;
      playerTakeDmg(20);const damage=P.maxHp-P.hp;
      const old=gun.curAmmo;gun.curAmmo=0;gun.lastShot=-1e9;shootOnce=true;
      const free=shoot(),remaining=gun.curAmmo;
      registerKill({variant:BOAR_VARIANTS.normal});
      const lucky=P.cash-before;advance(1);const healed=P.hp;
      advance(1.2);P.damageGrace=0;
      const restored=P.hp;playerTakeDmg(20);const ordinary=restored-P.hp;
      const normal=freeAmmo(gun);gun.curAmmo=old;menu.prefs.invulnerable=true;
      return {damage,free,remaining,lucky,healed,restored,ordinary,normal,hp:P.maxHp};
    },
    workshop(){
      const gun=P.weapons[1];
      applyGear(P,'brake-pistol',WDEFS);grantCacheItem({type:'module',id:'lynx-pistol'});
      const before=gun.barrel;
      const shop=shops[0];
      const x=shop.x,z=shop.z-3.43;
      p.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
      const dir=new THREE.Vector3(x,shop.base+shop.keeper.root.position.y+1.55,shop.z+shop.keeper.root.position.z).sub(p);
      playerObj.rotation.y=Math.atan2(-dir.x,-dir.z);camera.rotation.x=Math.atan2(dir.y,Math.hypot(dir.x,dir.z));
      updateShopInteraction();openShop(shop);return [before,P.cash,shopOpen];
    },
    part(){return [P.weapons[1].barrel,P.cash];},
    bonus(){
      menu.prefs.unlimitedArsenal=true;applyArsenalPreference();
      grantCacheItem({type:'weapon',id:'rifle'});menu.prefs.unlimitedArsenal=false;applyArsenalPreference();
      const owned=P.weapons.filter(w=>w.type==='rifle'&&!w.assistanceOnly);
      grantCacheItem({type:'token'});P.xp=P.xpToNext-50;
      grantCacheItem({type:'xp',n:50});
      return [owned.length,P.level,P.xp,hunt.tokens,upgradeQueue];
    },
    fresh(){return [list.length,P.cash,P.level,hunt.tokens,Object.keys(boosts).length,!!hunt.gps,!!hunt.workshop?.size];}
  };
}
async function check({page,snap,info,call,out}){
  assert.ok(+info.revision>=137);
  const run=(k,...args)=>page.evaluate(([k,a])=>stashQA[k](...a),[k,args]);
  const first=await run('initial');
  assert.equal(first.count,7);assert.equal(first.id,1);
  first.coords.forEach(([x,z,y,ground,blocked],i)=>{
    assert.equal(y,ground);assert.equal(blocked,false);assert.ok(Math.hypot(x,z)>=35);
    for(const [a,b] of first.coords.slice(0,i))assert.ok(Math.hypot(x-a,z-b)>=40);
  });
  const hint=page.locator('#stash-hint'),panel=page.locator('#stash-loot');
  const press=k=>page.keyboard.press(k);
  await page.setViewportSize({width:1280,height:720});
  const kinds=['crate','pack','tools','medic','army','drum','stump','stones','snare','case','drop','tackle','axe','safe','legend'];
  for(const [i,kind] of kinds.entries()){
    assert.deepEqual(await run('aim',kind,kind==='drop'?3:i%5),[true,true],kind);
    if(kind==='pack'||kind==='snare'){
      await page.waitForFunction(()=>stashQA.kit()[0]>0);
      const [width,base,lid]=await run('kit');
      assert.ok(width>=1024&&base>=10000&&lid>3000);
    }
    await snap('model-'+kind);
    if(['pack','snare','legend','stones','stump','drop','tools','medic'].includes(kind)){
      await run('detail',.50);await snap('inside-'+kind);
    }
  }
  await run('aim','stump',2,true);await snap('night');
  await run('aim','safe',0);
  for(const action of ['far','away']){
    await run('configure',action);await press('KeyE');assert.equal((await run('state')).open,null);
  }
  await run('configure','near');assert.equal(await run('configure','wall'),false);
  await run('roll',.1);
  await hint.waitFor({state:'visible'});assert.match(await hint.innerText(),/Открыть/);
  await press('KeyE');await panel.waitFor({state:'visible'});
  const once=await run('state');assert.equal(once.cash,250);
  await press('KeyE');assert.equal((await run('state')).cash,250);
  await run('advance',.16);const a=await run('state');
  assert.ok(a.angle<0&&a.angle>-1.98);await snap('unlatch');
  await run('advance',.3);assert.equal((await run('state')).angle,-1.98);await snap('opened');
  await press('Escape');await page.locator('#resume-btn').waitFor({state:'visible'});
  const before=await run('state');await press('KeyE');assert.deepEqual(await run('state'),before);
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!stashQA.state().paused);
  await run('advance',3);assert.equal((await run('state')).models,6);
  await run('advance',2);assert.equal(await panel.isVisible(),false);
  console.log('Models, sight line, one-shot E, pause and cleanup PASS');
  await page.setViewportSize({width:1024,height:768});
  await run('configure','f4');await run('aim','legend',4);
  await run('configure','gps');const nav=await run('state');
  assert.ok(nav.markers.includes('stash-1014'));await snap('gps');
  await run('configure','stow');
  await run('configure','near');assert.equal((await run('state')).signals,nav.signals);
  assert.match(await hint.innerText(),/F4/);await snap('remapped');
  await press('KeyE');assert.equal((await run('state')).open,null);
  await run('configure','reduced');await press('F4');await run('advance',.05);
  const opened=await run('state');assert.equal(opened.angle,-1.98);assert.equal(opened.rewards.length,4);
  assert.ok(!opened.markers.includes('stash-1014'));
  assert.doesNotMatch(await panel.innerText(),/[А-Яа-яЁё]/u);
  await snap('reduced-en');await run('configure','normal');await run('configure','back');
  await run('advance',6);
  await run('roll',null);await run('aim','army',3);
  assert.deepEqual(await run('guards'),[2,2]);
  await run('aim','drop',3);assert.deepEqual((await run('cargo',-3))[0],false);await snap('parachute');
  const rig=await run('rig');assert.equal(rig.length,20);
  const rings=new Map();
  for(const [panel,line,anchor,metal,id] of rig){
    assert.ok(panel<1e-5&&line<.013&&anchor<.024&&metal<.012);
    rings.set(id,(rings.get(id)||0)+1);
  }
  assert.deepEqual([...rings.values()],[5,5,5,5]);
  await run('cargo',-2,.66,6);await snap('underside');
  await run('cargo',-.65,1.43,11);await snap('side');
  await run('cargo',-10,0,22);await snap('distant');
  await call('live',true);
  const start=(await run('state')).time,sample=await call('frames',90);
  await call('live',false);
  assert.ok((await run('state')).time>start);
  console.log('Canopy · 20 lines, 4 anchors. Active scene FPS',Math.round(90000/sample.times.reduce((a,b)=>a+b)));
  const landed=await run('cargo',2.85);assert.ok(Math.abs(landed[1])<.05);await snap('smoke');
  assert.equal((await run('cargo',4))[0],true);
  const effects=await run('boostTest');console.log('Boosts',effects);
  assert.deepEqual(effects,{damage:14,free:true,remaining:0,lucky:100,healed:88,restored:90,ordinary:20,normal:false,hp:100});
  const [beforePart,balance,shop]=await run('workshop');assert.equal(beforePart,'brake');assert.ok(shop);
  await page.locator('[data-category=gear]').click();
  await page.locator('[data-item="gear:lynx-pistol"]').click();await snap('lynx');
  await page.locator('#shop-detail [data-go=equip]').click();
  assert.deepEqual(await run('part'),['lynx',balance]);
  await press('Escape');await page.waitForFunction(()=>!stashQA.state().paused);
  assert.deepEqual(await run('bonus'),[1,2,0,1,1]);
  await page.waitForFunction(()=>stashQA.state().paused);
  const cards=()=>page.locator('#uopts button').evaluateAll(nodes=>nodes.map(el=>el.dataset.skill));
  const old=await cards();
  await page.locator('#hunt-swap').click({timeout:5000});
  const redrawn=await cards();
  assert.equal(redrawn.length,3);assert.ok(!redrawn.some(id=>old.includes(id)));
  assert.ok(await page.locator('#hunt-swap').isHidden());
  await page.locator('#uopts button').first().click({timeout:5000});
  await page.waitForFunction(()=>!stashQA.state().paused);
  await press('Escape');await page.locator('#resume-btn').waitFor({state:'visible'});
  await page.locator('#restart-btn').click();
  await Promise.all([page.waitForEvent('domcontentloaded'),page.locator('[data-action=confirm-reload]').click()]);
  await page.waitForFunction(()=>window.stashQA&&document.documentElement.dataset.forestBoot==='ready');
  if(await page.locator('[data-action=choose-start]').isVisible())await press('Escape');
  for(const lang of ['en','ru']){
    const name=lang==='en'?'Ranger caches':'Тайники егерей';
    await page.locator('#start-language button[lang="'+lang+'"]').click();
    await page.locator('#start-screen [data-action=about]').click();
    const book=page.locator('.forest-guide');
    assert.equal(await book.locator('.guide-chapter').count(),9);
    if(lang==='en')assert.doesNotMatch(await book.textContent(),/[А-Яа-яЁё]/u);
    const selector=book.locator('.guide-picker');
    if(await selector.isVisible())await selector.selectOption({label:name});
    else await book.locator('.guide-link').filter({hasText:name}).click();
    const chapter=book.locator('.guide-chapter[aria-label="'+name+'"]');
    await chapter.waitFor({state:'visible'});
    assert.match(await chapter.innerText(),/30–60/);
    await page.screenshot({path:require('node:path').join(out,'guide-'+lang+'.png')});
    await press('Escape');
  }
  await page.locator('#hunt-btn').click();
  await page.locator('[data-action=choose-start]').click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  assert.deepEqual(await run('fresh'),[7,0,1,0,0,false,false]);
  await call('start');await run('initial');
  await run('aim','safe',1);await run('roll',.44);await press('KeyE');
  await run('advance',.35);
  assert.deepEqual(await run('treasure'),['legend',4,true,true]);await snap('treasure');
  await run('roll',null);
  const [rank,remaining,count,selected,height,blocked]=await run('drop');
  assert.ok(rank>=3&&remaining>0&&remaining<=18&&count<=15&&selected&&height>0&&!blocked);
  console.log('F4, guards, GPS, bonuses, shop, XP, redraw, RU/EN guide, restart, treasure and scheduled drop PASS');
}
module.exports={probe,check};

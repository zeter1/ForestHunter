import assert from 'node:assert/strict';
import {join} from 'node:path';
import {installSafePointerLock,observePage} from './browser-diagnostics.mjs';

// This function runs inside the intercepted runtime closure only in local QA.
// Use the actual choice, shop, hit, AI, pause and death paths. World positions
// and XP are controlled inputs to avoid relying on a particular random hunt.
function installFixture(){
  const time=()=>runSeconds;
  const point=(x,z)=>new THREE.Vector3(x,walkSurfaceHeight(x,z),z);
  function add(x,z,boss=false){
    const b=new Boar(point(x,z),1,boss,'normal');boars.push(b);return b;
  }
  function clean(){
    for(const b of boars){b.removed=true;scene.remove(b.mesh);}
    boars=[];_boarMeshes=[];spawnTimer=-1e9;
  }
  function shootAt(b,v,head,amount=100,type='smg'){
    const p=b.mesh.position.clone();p.y+=.75;
    const hit={object:{userData:{hitZone:head?'head':'body'}},point:p,distance:8};
    const ray=new THREE.Ray(p.clone().add(new THREE.Vector3(0,0,8)),new THREE.Vector3(0,0,-1));
    resolveShot({first:{type:'boar'},liveHit:{boar:b,hit}},ray,amount,ray.origin,false,
      {weaponType:type,volley:v,visualTracer:false});
  }
  function equip(){
    clean();setQuality('low');menu.prefs.reduced=true;
    for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
    for(const type of ['smg','trap','mine'])addWeapon(type);
    switchWeapon(2);P.cash=5000;
  }
  function level(){grantXP(P.xpToNext-P.xp,false);processUpgradeQueue();}
  function alpha(){
    const b=add(10,-10,true);bossActive=true;bossBoar=b;
    b.takeDmg(b.hp,null);b.takeDmg(999999,null);processUpgradeQueue();
    return [hunt.crowns,P.trophies.boss,P.level];
  }
  function battle(){
    clean();
    const p=playerObj.position;p.copy(point(0,0));p.y+=CFG.playerHeight;
    const b=add(2.2,-.12);
    b.state=BS.CHARGE;b.chargeT=.01;b.chargeDir.set(0,0,1);b.mesh.rotation.y=0;
    b.update(.02,p);
    const dodge=hunt.counterEnd>time(),health=P.hp;
    const tree=_treeColliders[0],target=point(tree.x,tree.z);
    const bait=add(tree.x+3,tree.z),hit={kind:'tree',receiver:tree.impact,point:target};
    const was=runSeconds;
    hunt.focus=tree.impact;hunt.focusAt=was-1.1;
    const v={id:1};mastery.beginShot(hunt,v,'smg',time());
    huntField.onStoneOrTree(hit,v,'smg',22);
    huntField.onStoneOrTree(hit,v,'smg',22);
    const lured=bait.lureUntil>time()&&hunt.lureAt>time()&&hunt.stats.lure.uses===1;
    bait.update(.03,p);
    b.hp=b.maxHp=900;
    const head={id:2};mastery.beginShot(hunt,head,'smg',time());
    shootAt(b,head,true);
    const first=b.hp;
    mastery.evade(hunt,runSeconds);
    const response={id:3};mastery.beginShot(hunt,response,'smg',time());
    shootAt(b,response,false);
    const second=b.hp;
    const last={id:4};mastery.beginShot(hunt,last,'smg',time());
    shootAt(b,last,false);
    const result={dodge,health,lured,first,second,third:b.hp,counter:last.counter===true,mark:hunt.stats.mark.damage};
    clean();setPaused(true,false);
    return result;
  }
  function store(){
    const s=shops[0],x=s.x,z=s.z-3.43;
    playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
    const dir=new THREE.Vector3(s.x,s.base+s.keeper.root.position.y+1.55,s.z+s.keeper.root.position.z).sub(playerObj.position);
    playerObj.rotation.y=Math.atan2(-dir.x,-dir.z);camera.rotation.x=Math.atan2(dir.y,Math.hypot(dir.x,dir.z));
    P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();openShop(s);
    return shopOpen;
  }
  function goods(){
    const w=P.weapons[2],before=w.totalAmmo;
    const sold=sellShopItem('trophy','boss');P.trophies.runner=1;
    const sold2=sellShopItem('trophy','runner');
    return [w.magazine,w.reload,P.maxHp,P.hp,hunt.shells,sold,sold2,w.totalAmmo-before];
  }
  function contractLevel(){
    menu.prefs.language='en';applyGameLanguage('en');
    contract=createHuntContract(P.level,'',1,()=>.55);
    contract.progress=contract.target-1;
    updateContract('kill',{variantKey:'runner'});
    level();
    return [hunt.swap,hunt.owned.bigGame];
  }
  function exercise(){
    clean();const get=(id,master=false)=>{
      if(!hunt.owned[id])claimHuntOption(id,7,false);
      if(master&&!hunt.mastered[id]){hunt.crowns++;claimHuntOption(id,7,true);}
    };
    for(const id of ['trail','herd','echo','wrap','guard','bounce','burst','timber'])get(id,true);
    const a=add(0,-6),b=add(3,-6),boss=add(5,-6,true);
    b.state=BS.CHARGE;huntField.snare(a);
    const herd=[b.slowRate,b.state===BS.CHASE,boss.slowRate];
    const start=runSeconds;
    huntField.echo(a.mesh.position.clone(),680,7.2);
    a.hp=a.maxHp=2000;
    runSeconds=start+1.49;huntField.update();const early=a.hp;
    runSeconds=start+1.51;huntField.update();const late=a.hp;
    runSeconds=start+3.1;huntField.update();const once=a.hp;
    const before=b.hp;
    huntField.onStoneOrTree({receiver:{kind:'stone'},point:point(3,-5).add(new THREE.Vector3(0,.8,0))},{id:7},'smg',100);
    const bounce=before-b.hp;
    huntField.update();
    const prints=scene.getObjectByName('hunter-tracks')?.count??0;
    huntField.treeFall(point(-3,-6),point(8,-6),.2);
    const tree=[a.stunTimer,boss.slowRate,boss.stunTimer];
    runSeconds+=7;huntField.update();
    const gone=scene.getObjectByName('hunter-tracks')?.count??0;
    const obstacle=_treeColliders[0],x=obstacle.x,z=obstacle.z;
    playerObj.position.copy(point(x,z+3));playerObj.position.y+=CFG.playerHeight;
    playerObj.updateMatrixWorld(true);a.mesh.position.copy(point(x,z-3));
    a.hp=a.maxHp=2000;
    const volley={id:99};mastery.beginShot(hunt,volley,'shotgun',runSeconds);
    for(let i=0;i<8;i++)shootAt(a,volley,false,1,'shotgun');
    const blast=2000-a.hp-8;
    huntField.update();
    const seen=scene.getObjectByName('hunter-silhouette')?.visible===true;
    runSeconds+=2.1;huntField.update();
    const faded=!scene.getObjectByName('hunter-silhouette')?.visible;
    runSeconds+=4.1;huntField.update();
    P.damageGrace=0;const anchor=playerTakeDmg(40,null,true);runSeconds+=5.1;updatePlayer(.01);
    const recovered=P.hp;
    P.damageGrace=0;playerTakeDmg(999,null);const revived=P.hp;
    clean();setPaused(true,false);
    return {herd,early,late,once,bounce,prints,tree,gone,blast,seen,faded,anchor,recovered,revived,used:P.lastStandUsed};
  }
  function end(){
    menu.prefs.language='ru';applyGameLanguage('ru');P.damageGrace=0;playerTakeDmg(999,null);
  }
  window.__masteryQA={equip,level,alpha,battle,store,goods,contractLevel,exercise,end,
    state:()=>({swap:hunt.swap,history:hunt.history.length,paused:gamePaused,level:P.level,owned:Object.keys(hunt.owned)})};
}

// The caller owns a fresh browser, a loopback preview of the source tree,
// and a dedicated directory for screenshots. No access to a user's profile.
export async function runMastery(browser,url,out){
  const ctx=await browser.newContext({viewport:{width:1366,height:768},serviceWorkers:'block'});
  await installSafePointerLock(ctx,true);
  await ctx.addInitScript(()=>{let seed=106;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
  const page=await ctx.newPage(),errors=[];
  observePage(page,errors);
  const call=key=>page.evaluate(k=>window.__masteryQA[k](),key);
  const shot=name=>page.screenshot({path:join(out,name+'.png')});
  const active=()=>page.waitForFunction(()=>!!document.pointerLockElement&&!window.__masteryQA.state().paused);
  const ready=async()=>{
    await page.locator('#uopts button:enabled').first().waitFor();
    assert.ok(await page.locator('#upgrade-screen').evaluate(el=>el.clientWidth>=el.scrollWidth));
    return page.locator('#uopts button').evaluateAll(nodes=>nodes.map(el=>el.dataset.skill));
  };
  try{
    await page.route('**/src/game/runtime.js',async route=>{
      const response=await route.fetch(),source=(await response.text()).replace(/\r/g,'');
      const marker='init();\n}';assert.ok(source.includes(marker));
      await route.fulfill({response,body:source.replace(marker,'init();\n('+installFixture.toString()+')();\n}')});
    });
    await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
    for(const lang of ['en','ru']){
      await page.locator('#start-language button[lang="'+lang+'"]').click();
      await page.locator('#start-screen [data-action=about]').click();
      const guide=page.locator('.hunt-guide'),book=page.locator('.forest-guide');
      assert.equal(await book.locator('.guide-chapter').count(),9);
      assert.match(await book.textContent(),lang==='en'?/Ranger caches/:/Тайники егерей/);
      assert.equal(await book.locator('.guide-weapon').count(),10);
      assert.equal(await guide.locator('article').count(),20);
      if(lang==='en')assert.doesNotMatch(await book.textContent(),/[А-Яа-яЁё]/u);
      await shot('about-'+lang);
      assert.ok(await page.locator('#menu-dialog').evaluate(d=>d.clientWidth===innerWidth&&d.clientHeight===innerHeight));
      assert.equal(await page.locator('#menu-dialog-title').textContent(),lang==='en'?'About & tutorial':'Об игре и обучение');
      const search=book.locator('.guide-search');
      await search.fill(lang==='en'?'Alpha boar':'Альфа-вепрь');
      await book.locator('.guide-result').filter({hasText:'500 XP'}).click();
      assert.match(await book.locator('.guide-match').textContent(),/10, 20, 30/);
      if(await book.locator('.guide-picker').isVisible())await book.locator('.guide-picker').selectOption({index:5});
      else await book.locator('.guide-link').nth(5).click();
      await guide.locator('summary').nth(1).click();
      assert.equal(await guide.locator('article:visible').count(),10);
      await page.keyboard.press('Escape');
      await page.locator('#start-screen [data-action=contacts]').click();
      assert.equal(await page.getByRole('link',{name:'GitHub',exact:true}).getAttribute('href'),'https://github.com/zeter1');
      await page.keyboard.press('Escape');
    }
    await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await active();
    await call('equip');
    for(const [i,ids] of [['3',['burst','wrap','lure']],['2',['feed','dodge','herd']],['1',['mark','guard','echo']]]){
      await call('level');assert.deepEqual(await ready(),ids);
      if(i==='3')await shot('level-2');
      await page.keyboard.press('Digit'+i);await active();
    }
    assert.deepEqual(await call('alpha'),[1,1,5]);
    assert.deepEqual(await ready(),['lure','dodge','mark']);
    await shot('alpha');
    await page.getByRole('button',{name:/Контратака/}).click();await active();
    const fight=await call('battle');console.log('Mixed hunt',JSON.stringify(fight));
    assert.deepEqual(fight,{dodge:true,health:100,lured:true,first:720,second:545,third:420,counter:false,mark:50});
    await page.locator('#hunt-pause summary').click();assert.equal(await page.locator('#hunt-pause .hunt-list b').count(),4);
    await shot('pause');await page.locator('#resume-btn').click();await active();
    assert.equal(await call('store'),true);
    await page.locator('[data-category="gear"]').click();
    assert.equal(await page.locator('[data-item^="gear:"]').count(),77);
    await shot('gear');
    const buy=async type=>{
      await page.locator('[data-item="gear:'+type+'"]').click();
      await page.locator('button[data-kind=gear][data-type="'+type+'"]').click();
    };
    await buy('vest');assert.equal(await page.locator('[data-item="gear:vest"]').getAttribute('data-unavailable'),'shopOwned');
    await buy('shells');await buy('large-smg');
    await page.locator('[data-category=weapon]').click();
    await page.locator('[data-item="weapon:smg"]').click();
    assert.equal(await page.locator('#shop-detail .stat b').nth(1).textContent(),'45');
    await page.locator('[data-go=compare]').click();
    await page.locator('[data-item="weapon:rifle"]').click();
    await page.locator('#shop-ref').selectOption('smg');
    assert.equal(await page.locator('#shop-detail .stat .old').nth(1).textContent(),'45');
    await page.locator('[data-category=gear]').click();await buy('fast-smg');
    assert.deepEqual(await call('goods'),[30,1.8,125,125,6,true,true,60]);
    await page.locator('#shop-close').click();await active();
    assert.deepEqual(await call('contractLevel'),[true,true]);
    const old=await ready();
    await page.setViewportSize({width:390,height:844});await shot('mobile');
    assert.doesNotMatch(await page.locator('#upgrade-screen').innerText(),/[А-Яа-яЁё]/u);
    await page.locator('#hunt-swap').click();const redrawn=await ready();
    assert.equal(redrawn.length,3);assert.ok(!redrawn.some(id=>old.includes(id)));
    assert.ok(await page.locator('#hunt-swap').isHidden());assert.equal((await call('state')).swap,false);
    await page.setViewportSize({width:1366,height:768});await page.keyboard.press('Digit1');await active();
    const result=await call('exercise');console.log('Field effects',JSON.stringify(result));
    assert.deepEqual(result.herd,[.4,true,.2]);
    assert.equal(result.early,2000);assert.equal(result.late,1762);assert.equal(result.once,result.late);
    assert.ok(Math.abs(result.bounce-80)<.001);assert.ok(result.prints>0);assert.equal(result.gone,0);
    assert.deepEqual(result.tree,[4,.3,0]);assert.ok(result.anchor&&result.used);
    assert.ok(Math.abs(result.blast-56)<.001,'Only one explosion for eight pellets');
    assert.ok(result.seen&&result.faded,'The silhouette must expire after two seconds');
    assert.equal(result.recovered,115);assert.equal(result.revived,50);
    await page.locator('#resume-btn').click();await active();await call('end');
    await page.locator('#hunt-report summary').click();
    assert.match(await page.locator('#hunt-report').innerText(),/Лечение 60/);
    assert.match(await page.locator('#hunt-report').innerText(),/Защита 20/);
    await shot('report');
    await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
    const fresh=await call('state');assert.equal(fresh.history,0);assert.deepEqual(fresh.owned,[]);assert.equal(fresh.level,1);
    assert.deepEqual(errors,[]);
    console.log('Mastery UI, simulated charge, Alpha trophy, workshop, redraw, field, revive and restart PASS');
  }catch(e){await shot('failed').catch(()=>{});throw e;}finally{await ctx.close();}
}

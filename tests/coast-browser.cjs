// Local Playwright fixture, injected only into the isolated test page.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
module.exports=async function check({launchBrowser,getContextOptionsWithHeaders},{
  source=f=>path.join(root,f),out,full=true,scenario
}={}){
  assert.ok(path.isAbsolute(out));
  const browser=await launchBrowser('chromium',{headless:true,chromiumSandbox:true,args:['--enable-webgl','--mute-audio']});
  let error;
  try{
    const page=await browser.newPage(getContextOptionsWithHeaders({viewport:{width:1600,height:900},deviceScaleFactor:1,serviceWorkers:'block'}));
    const errors=[],missing=[];
    page.on('response',response=>{if(response.status()>=400)missing.push(new URL(response.url()).pathname);});
    page.on('requestfailed',request=>{if(request.failure()?.errorText!=='net::ERR_ABORTED')missing.push(new URL(request.url()).pathname);});
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,320));});
    page.on('console',m=>{if(m.type()==='error'&&/WebGL|shader/i.test(m.text())){
      errors.push(m.text().slice(0,550));console.error(errors.at(-1));
    }});
    await page.addInitScript(()=>{
      let s=123456789,target=null;
      Math.random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
      Object.defineProperty(document,'pointerLockElement',{get:()=>target});
      const change=()=>queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')));
      Element.prototype.requestPointerLock=function(){target=this;change();};
      document.exitPointerLock=()=>{target=null;change();};
    });
    const origin='http://127.0.0.1:53481';
    await page.route('**/*',r=>{
      const u=new URL(r.request().url()),f=decodeURIComponent(u.pathname.slice(1))||'index.html';
      if(u.origin!==origin||! /^(index\.html|(?:src|Audio)\/[\p{L}0-9 _().\/-]+)$/u.test(f)||f.includes('..'))return r.abort();
      if(f!=='src/game/runtime.js')return r.fulfill({path:source(f)});
      const js=fs.readFileSync(source(f),'utf8').replace(/\r/g,'');
      assert.equal(js.split('init();\n}').length,2);
      const extra=scenario?'('+scenario.probe.toString()+')();':'';
      return r.fulfill({contentType:'application/javascript',body:js.replace('init();\n}',()=>'init();\n('+probe.toString()+')();\n'+extra+'\n}')});
    });
    function probe(){
      const p=playerObj.position,natural=clock.getDelta.bind(clock);
      const state=()=>({x:p.x,y:p.y,z:p.z,air:P.breath.air,hp:P.hp,depth:seaDepth(p),paused:gamePaused,over:gameOver,
        underwater:!seaGlass.hidden,bar:!breathPanel.hidden,ground:P.onGround,shown:breathValue.textContent});
      function place(x,z,yaw,pitch){
        p.set(x,playerFloorHeight(x,z),z);
        playerObj.rotation.y=yaw;camera.position.set(0,0,0);camera.rotation.set(pitch,0,0);
        P.onGround=true;P.vel.y=0;P.knockback=null;
        scene.updateMatrixWorld(true);
      }
      window.coastQA={
        ready:()=>!FX.preparation||((FX.preparation.done||FX.preparation.cancelled)&&!renderer.info.programs.some(p=>p.forestFinish)),
        start(){
          updateAdaptivePerformance=()=>{};
          setQuality('high');PERF.adaptiveLevel=0;applyAdaptiveVisualBudget();
          clock.getDelta=()=>0;runSeconds=8;
          const gl=renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info');
          return {revision:document.querySelector('[name=game-version]').dataset.revision,device:dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),
            trees:_treeColliders.length,examples:_treeColliders.filter((v,i)=>i%80===0).map(t=>[t.x,t.z]),
            pyramids:!!scene.getObjectByName('forest-distant-hills'),water:scene.getObjectByName('open-sea')?.children.length,
            bed:scene.getObjectByName('shore-bed')?.children.length,viewport:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
        },
        view(x,z,yaw,pitch,time='day',weather='clear',t=0,season='summer'){
          environment.weather().configure({weatherSeason:season,weatherTime:time,weatherType:weather},true);
          place(x,z,yaw,pitch);
          for(let i=0;i<t;i++)environment.updateEnvironmentVisuals(.05);
          updatePlayer(0);environment.updateEnvironmentVisuals(0);updateHUD();return state();
        },
        state,
        tick(n,dt=.05){for(let i=0;i<n;i++)updatePlayer(dt);return state();},
        live(on){clock.getDelta=on?natural:()=>0;natural();},
        reset(){P.breath=createBreath();P.hp=P.maxHp;P.damageGrace=0;keys={};place(0,0,0,0);updatePlayer(0);return state();},
        frame:()=>_frameN,
        quality(q){setQuality(q);},
        banks(){
          const ground=scene.getObjectByName('forest-ground'),dunes=scene.getObjectByName('shore-dunes');
          const half=CFG.worldSize/2,seen=new Set();
          for(const m of dunes.children){
            if(m.material!==ground.material||!m.receiveShadow)throw Error('Mismatched shore material');
            const {position,uv,color}=m.geometry.attributes;
            for(let i=0;i<position.count;i++){
              const x=position.getX(i),z=position.getZ(i);
              if(Math.max(Math.abs(x),Math.abs(z))!==half)continue;
              if(Math.abs(uv.getX(i)-.5-x/(2*half))>1e-6||Math.abs(uv.getY(i)-.5+z/(2*half))>1e-6||
                Math.abs(position.getY(i)-environment.groundHeight(x,z))>1e-5||!(color.getY(i)>0))throw Error('Seam '+[x,z]);
              seen.add([x,z].join(','));
            }
          }
          return [dunes.children.length,seen.size];
        },
        sprayTest(){
          const mesh=scene.getObjectByName('sea-spray');
          const w=P.weapons[P.curWeapon],ammo=w.curAmmo;
          w.lastShot=-10000;setAimState(true);
          const gate=weaponFireGate(w,{shootOnce:true,now:performance.now(),aiming:P.aiming});
          shootOnce=true;shoot();setAimState(false);advancePellets(.08);
          environment.updateEnvironmentVisuals(.095);
          return {gate,weapon:w.type,spray:mesh.visible,ammoUsed:ammo-w.curAmmo,
            ring:scene.getObjectByName('open-sea').children[0].material.uniforms.stepRing.value.toArray()};
        },
        stormDive(){
          const rain=scene.getObjectByName('forest-weather-rain');
          this.view(414,0,-1.4,-.14,'day','storm',8);const before=rain.visible;
          this.view(427,0,-1.4,.15,'day','storm',8);const inside=rain.visible;
          this.view(414,0,-1.4,-.14,'day','storm',8);return [before,inside,rain.visible];
        },
        underwaterEffects(){
          const sea=scene.getObjectByName('open-sea'),uniforms=sea.children[0].material.uniforms;
          return {time:uniforms.clockSea.value,bubbles:scene.getObjectByName('sea-bubbles').visible,
            surf:environment.weather().sound.surf,submerged:environment.weather().sound.underwater};
        },
        routes(){
          for(const b of boars){b.removed=true;scene.remove(b.mesh);}
          boars=[];_boarMeshes=[];spawnTimer=-1e9;
          const checks=[];
          const mesh=scene.getObjectByName('shore-bed'),rc=new THREE.Raycaster();
          for(const [a,b] of [[1,0],[0,-1],[-1,0],[0,1],[1,1],[-1,1],[-1,-1],[1,-1]]){
            this.reset();place(a*397,b*397,Math.atan2(-a,-b),0);
            let shallow=false,worst=0,hits=0;
            keys.KeyW=true;
            for(let i=0;i<320&&seaDepth(p)<2.4;i++){
              updatePlayer(.05);
              const radius=Math.max(Math.abs(p.x),Math.abs(p.z));
              if(radius<=400)continue;
              if(i%5===0){
                rc.set(new THREE.Vector3(p.x,12,p.z),new THREE.Vector3(0,-1,0));
                const h=rc.intersectObject(mesh,true)[0];
                if(!h)throw Error('Hole in shore '+[a,b,p.x,p.z]);
                worst=Math.max(worst,Math.abs(h.point.y+CFG.playerHeight-p.y));
                const d=environment.groundHitDistance(rc.ray,30);
                if(d===null||Math.abs(d-h.distance)>1e-5)throw Error('Ray misses shore');
                hits++;
              }
              if(seaDepth(p)>.2&&seaDepth(p)<1.1)shallow=true;
            }
            keys={};const deep=this.tick(32);
            keys.KeyS=true;
            for(let i=0;i<340&&Math.max(Math.abs(p.x),Math.abs(p.z))>=397;i++)updatePlayer(.05);
            keys={};const back=this.tick(60);
            checks.push({a,b,shallow,deep,back,worst,hits});
          }
          this.reset();
          const limit=[];
          for(const x of [397,439]){
            place(x,0,0,0);playerKnockback(new THREE.Vector3(x-2,p.y,0),9,17);
            const before=p.x;this.tick(25,.016);
            limit.push([before,p.x]);this.reset();
          }
          return {checks,limit,animal:solidSweepFraction(397,0,9,0)};
        },
        protect(v){menu.prefs.invulnerable=v;},
        winterTest(){
          const weather=environment.weather(),sea=scene.getObjectByName('open-sea'),ice=scene.getObjectByName('frozen-sea');
          const season=weatherSeason=>applyWeatherSettings({weatherSeason,weatherType:'clear',weatherTime:'day'});
          this.reset();
          this.view(430,0,-Math.PI/2,-.26,'day','clear',4);
          const before=this.tick(42);
          season('winter');
          const frozen=state(),checks=[];
          if(!weather.winter||!ice.visible||sea.visible||weather.sound.surf||weather.sound.underwater)throw Error('Missing ice');
          const ray=new THREE.Ray(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
          for(const [a,b] of [[1,0],[0,-1],[-1,0],[0,1],[1,1],[-1,1],[-1,-1],[1,-1]]){
            place(a*398,b*398,Math.atan2(-a,-b),-.25);
            keys.KeyW=true;this.tick(260);keys={};
            const s=state();ray.origin.set(p.x,12,p.z);
            const hit=environment.groundHitDistance(ray,30,true);
            if(hit?.object!==ice||Math.abs(hit.point.y+CFG.playerHeight-p.y)>1e-5)throw Error('Ice contact '+[a,b]);
            checks.push(s);
          }
          const shot=this.sprayTest();
          season('spring');const thawed=this.tick(44);
          if(weather.winter||ice.visible||!sea.visible)throw Error('Sea did not thaw');
          this.reset();return {before,frozen,checks,shot,thawed};
        },
        async frames(n){
          const times=[];
          let previous=performance.now();
          for(let i=0;i<n;i++){
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const t=performance.now();times.push(t-previous);previous=t;
          }
          return {times,programs:renderer.info.programs.length,quality:SETTINGS.quality,level:PERF.adaptiveLevel};
        }
      };
    }
    const call=(name,...args)=>page.evaluate(([k,a])=>window.coastQA[k](...a),[name,args]);
    const start=Date.now();
    const boot=()=>page.waitForFunction(()=>window.coastQA&&document.documentElement.dataset.forestBoot==='ready',null,{timeout:45000});
    const hunt=async()=>{
      if(await page.locator('#hunt-btn').isVisible()&&!await page.locator('[data-action=choose-start]').isVisible())await page.locator('#hunt-btn').click();
      await page.locator('[data-action=choose-start]').click();
      await page.waitForFunction(()=>!!document.pointerLockElement);
    };
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'});await boot();
    const bootMs=Date.now()-start;
    await hunt();const info=await call('start');
    console.log({browser:browser.version(),bootMs,...info});
    assert.ok(!info.pyramids&&info.water&&info.bed);assert.equal(info.trees,1640);
    await page.waitForFunction(()=>coastQA.ready(),null,{timeout:55000});
    assert.deepEqual(await call('banks'),[68,4*16*49]);
    const snap=async(name,...args)=>{
      if(args.length)await call('view',...args);
      await page.waitForFunction(n=>coastQA.frame()>=n+3,await call('frame'));
      await page.screenshot({path:path.join(out,name+'.png')});
    };
    if(scenario){
      await scenario.check({page,call,snap,info,out});
      assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);return;
    }
    const firstView=await call('view',397,0,-1.05,-.16,'day','cloudy');
    const cold=await call('frames',20);
    console.log('Initial coast, max frame ms',Math.max(...cold.times));
    await snap('comparison');
    await snap('fall-edge',400.5,-11,-.11,-.23,'day','rain',16,'autumn');
    await snap('fall-grass',399.6,-11,-.58,-.8,'day','overcast',12,'autumn');
    await snap('fall-bank',399.4,32,-.29,-.23,'day','overcast',14,'autumn');
    await snap('winter-bank',-401,-15,.37,-.31,'morning','clear',6,'winter');
    await snap('summer-bank',-401,-15,.37,-.31,'day','clear',6,'summer');
    if(!full){
      await call('quality','low');
      await snap('low-bank',399.4,32,-.29,-.23,'day','overcast',14,'autumn');
      assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);return;
    }
    await call('quality','ultra');
    assert.deepEqual(await call('banks'),[68,4*16*49]);
    await snap('east',405,3,-.56,-.19,'day','clear',15);
    await snap('shore',410,-28,-1.94,-.21,'day','clear',20);
    await snap('dusk',-408,6,2.4,-.14,'sunset','clear',7);
    await snap('dusk-wide',-409,12,2.18,-.15,'sunset','cloudy',28);
    await snap('corner',405,405,-1.96,-.24,'morning','cloudy',16);
    await snap('shallow',418,0,-1.83,-.27,'day','clear',22);
    await snap('dawn',415,-8,-1.17,-.16,'morning','cloudy',22);
    await snap('wild',420,5,-1.95,-.14,'day','storm',60);
    await snap('west',-413,22,1.81,-.19,'day','clear',15);
    await snap('beach',407,388,-2.62,-.13,'morning','clear',12);
    await snap('shoal',411,407,-2.51,-.22,'morning','cloudy',23);
    await snap('frost',410,-28,-1.94,-.25,'day','clear',21,'winter');
    await snap('ice',424,-25,-1.31,-.42,'day','clear',24,'winter');
    await snap('frozen-bay',-419,12,2.18,-.34,'sunset','clear',28,'winter');
    await snap('snow',411,407,-2.51,-.25,'morning','snow',32,'winter');
    await snap('blizzard',425,0,1.67,-.23,'day','blizzard',28,'winter');
    await call('reset');
    await call('view',427,0,-1.68,.22,'day','clear',20);
    await call('tick',72);await snap('deep');
    await snap('toward',425,0,1.67,-.16,'day','clear',25);
    const submerged=await call('underwaterEffects');
    assert.ok(submerged.bubbles&&submerged.surf>.9&&submerged.submerged);
    await call('reset');
    if(full){
      const {checks,limit,animal}=await call('routes');
      console.log('Routes',checks.map(c=>[c.a,c.b,c.hits,c.worst,c.deep.depth,c.deep.air,c.back.hp]),limit,animal);
      assert.equal(checks.length,8);
      for(const row of checks){
        const {deep,back}=row;
        assert.ok(row.shallow&&row.hits>=6&&row.worst<1e-5&&deep.underwater&&deep.bar&&deep.air<8&&deep.air>0);
        assert.ok(!back.underwater&&!back.bar&&back.hp===100&&back.air===8&&Math.max(Math.abs(back.x),Math.abs(back.z))<397);
      }
      assert.ok(Math.abs(limit[0][1]-406)<1e-5&&Math.abs(limit[1][1]-440)<1e-5&&animal===1);
      const winter=await call('winterTest');
      console.log('Freeze/thaw',winter.before.air,winter.frozen.air,winter.checks.length,winter.shot,winter.thawed.air);
      assert.ok(winter.before.underwater&&winter.before.air<8&&winter.frozen.air===8&&!winter.frozen.bar&&!winter.frozen.underwater);
      assert.equal(winter.checks.length,8);
      for(const row of winter.checks)assert.ok(!row.underwater&&!row.bar&&row.hp===100&&row.depth===0&&row.air===8&&
        Math.abs(Math.max(Math.abs(row.x),Math.abs(row.z))-440)<1e-5);
      assert.ok(winter.thawed.air<8&&winter.thawed.underwater&&winter.thawed.bar);
      assert.ok(!winter.shot.spray&&winter.shot.ammoUsed===1);
      assert.deepEqual(await call('stormDive'),[true,false,true]);
      await call('view',418,0,-Math.PI/2,-.26);
      const impact=await call('sprayTest');
      console.log('Water impact',impact);
      assert.ok(impact.spray&&impact.ring[0]>419&&impact.ammoUsed===1);
      await snap('impact');
      await call('view',418,0,-Math.PI/2,-.18);
      const safe=await call('tick',170,.1);
      assert.ok(safe.hp===100&&safe.depth>0&&safe.air===8&&!safe.underwater);
      await page.keyboard.down('w');const under=await call('tick',60);await page.keyboard.up('w');
      assert.ok(under.underwater&&under.air<8);
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>coastQA.state().paused);
      const frozen=await call('underwaterEffects');
      assert.deepEqual(await call('tick',150,.1),{...under,paused:true});
      assert.deepEqual(await call('underwaterEffects'),frozen);
      await page.locator('#resume-btn').click();await page.waitForFunction(()=>!coastQA.state().paused);
      await page.keyboard.down('s');const dry=await call('tick',120);await page.keyboard.up('s');
      assert.ok(dry.hp===100&&dry.air===8&&!dry.underwater&&!dry.bar);
      console.log('Keyboard, pause and recovery OK');
      await call('protect',true);await call('view',436,0,-1.53,.1);
      const empty=await call('tick',80,.1);
      assert.equal(empty.shown,'0%');assert.equal(empty.hp,95);
      assert.equal((await call('tick',8,.1)).hp,85);
      await call('protect',false);await call('reset');
      const bench={};
      for(const q of ['ultra','medium']){
        await call('quality',q);await call('view',415,-8,-1.17,-.16,'morning','cloudy');
        await call('live',true);
        const a=await call('underwaterEffects'),frames=await call('frames',132);
        await call('live',false);
        const b=await call('underwaterEffects');
        assert.ok(b.time>a.time&&frames.quality===q);
        const t=frames.times.slice(12).sort((a,b)=>a-b);
        console.log('Frames ms',q,frames.level,t.length,Math.round(t.reduce((a,b)=>a+b)),t[59],t[113],t[118],t[119],t.filter(v=>v>33.4).length);
        bench[q]=frames;
      }
      await page.setViewportSize({width:1024,height:768});await call('quality','low');
      assert.deepEqual(await call('banks'),[68,4*16*49]);
      await snap('north',15,-406,.2,-.24,'day','snow',24);
      await snap('south',-12,411,2.9,-.15,'night','clear',22);
      await call('reset');await call('view',427,0,-1.68,.22);
      const low=await call('tick',79,.1);
      assert.equal(low.hp,100);assert.ok(low.bar&&low.air<.2);
      await snap('low-air');
      assert.equal((await call('tick',10,.1)).hp,85);
      const drowned=await call('tick',68,.1);
      assert.ok(drowned.over&&drowned.hp===0);
      await call('live',true);
      await page.locator('#death-screen').waitFor({state:'visible',timeout:12000});
      assert.equal(await page.locator('#drowned').innerText(),'Вы утонули');
      await page.screenshot({path:path.join(out,'drowned.png')});
      await Promise.all([page.waitForEvent('domcontentloaded'),page.locator('#new-hunt-btn').click()]);
      await boot();await hunt();
      const fresh=await call('state');console.log('After drowning, new hunt',fresh);
      assert.ok(fresh.hp===100&&fresh.air===8&&!fresh.bar&&!fresh.over&&!fresh.underwater);
      fs.writeFileSync(path.join(out,'coast-checks.json'),JSON.stringify({info,bootMs,firstView,cold,bench,checks,limit,animal,
        impact,winter,safe,under,frozen,dry,low,drowned,fresh,missing,errors},null,2),{flag:'wx'});
    }
    assert.deepEqual(missing,[]);
    assert.deepEqual(errors,[]);
  }catch(e){error=e;throw e;}
  finally{
    try{await browser.close();}
    catch(e){if(error)throw new AggregateError([error,e]);throw e;}
  }
};

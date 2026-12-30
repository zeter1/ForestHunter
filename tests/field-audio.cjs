// Scenario for tests/coast-browser.cjs. Observe Web Audio on the isolated page only.
const assert=require('node:assert/strict');
module.exports={
  probe:function fieldProbe(){
    const samples=[],regions=ForestHunter.audio.fieldSounds.regions;
    const extra=ForestHunter.audio.trailSounds.regions;
    const impacts=ForestHunter.audio.impactSounds.regions;
    const start=AudioBufferSourceNode.prototype.start,loops=new Set(),music=new Set();
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args);
      if(this.loop&&this.buffer?.duration>95&&this.buffer.duration<97){
        music.add(this);
        this.addEventListener('ended',()=>music.delete(this));
        return result;
      }
      if(this.buffer?.duration>70){
        const [name,variants]=Object.entries(this.buffer.duration>120?extra:regions).find(([,v])=>v.some(([a])=>a===args[1]))||[];
        if(!name)throw Error('Unknown field recording');
        if(this.loop){
          loops.add(this);
          this.addEventListener('ended',()=>loops.delete(this));
        }
        samples.push({name,offset:args[1],duration:args[2],state:this.context.state,loop:this.loop,
          index:variants.findIndex(([a])=>a===args[1])});
      }
      if(this.buffer?.duration<5&&args.length===3){
        const entry=Object.entries(impacts).find(([,vs])=>vs.some(([a,b])=>a===args[1]&&b===args[2]));
        if(entry){
          const [name,vs]=entry;
          samples.push({name,offset:args[1],duration:args[2],state:this.context.state,
            index:vs.findIndex(([a])=>a===args[1])});
        }
      }
      return result;
    };
    window.fieldQA={
      samples,loops,music,clear:()=>{samples.length=0;},
      step(){
        P.stepTimer=1;keys={KeyW:true};updatePlayer(.01);keys={};
      },
      jump(){jumpQueued=true;updatePlayer(.01);for(let i=0;i<36;i++)updatePlayer(.05);},
      doors(){
        const d=shops[0].door;
        d.target=0;
        for(let i=0;i<24;i++)updateShopDoors(.05);
        if(d.angle!==0)throw Error('Door blocked during setup');
        d.target=shopDoorOpeningTarget(shops[0]);
        for(let i=0;i<24;i++)updateShopDoors(.05);
        if(d.angle===0||d.angle!==d.target)throw Error('Door did not open');
      },
      drink(){
        P.hp=P.maxHp;drinkWater();P.hp-=25;drinkWater();drinkWater();
      },
      noRain(on){
        if(on){this.savedRain=regions.rain;delete regions.rain;}
        else regions.rain=this.savedRain;
      },
      explore(){
        const before=runSeconds;
        P.hp=P.maxHp*.21;keys={KeyW:true,ShiftLeft:true};
        for(let i=0;i<65;i++){
          // Turn before reaching the shop wall on the seeded map.
          if(i===22)keys={KeyS:true,ShiftLeft:true};
          if(i===44)keys={KeyW:true,ShiftLeft:true};
          runSeconds+=.05;updatePlayer(.05);
        }
        keys={};P.hp=P.maxHp;
        const stop=samples.length;
        for(let i=0;i<115;i++){runSeconds+=.05;updatePlayer(.05);}
        const recovery=samples.slice(stop).map(a=>a.name);
        runSeconds=before;
        return recovery;
      },
      shrubs(){
        const shrub=scene.children.find(m=>m.name.startsWith('forest-shrubs-'));
        const a=shrub.instanceMatrix.array;
        for(let j=12;j<shrub.count*16;j+=16){
          if(!a[j-7]||!environment.inShrub(a[j],a[j+2]))continue;
          coastQA.view(a[j],a[j+2],0,0,'day','clear',1,'summer');
          hunterSounds.bush=false;hunterSounds.rustle=0;
          keys={KeyW:true};updatePlayer(.01);updatePlayer(.01);keys={};updatePlayer(.05);
          return;
        }
        throw Error('No active shrub');
      },
      noExtra(){
        const pack=ForestHunter.audio.trailSounds;
        const before=AudioBufferSourceNode.prototype.start;
        let starts=0;
        AudioBufferSourceNode.prototype.start=function(...args){
          if(this.buffer.duration<5)starts++;
          return before.apply(this,args);
        };
        try{
          ForestHunter.audio.trailSounds=null;
          return ['armTrap','plant','smg','sniper'].map(key=>{
            const n=starts;snd(key);return starts>n;
          });
        }finally{
          ForestHunter.audio.trailSounds=pack;
          AudioBufferSourceNode.prototype.start=before;
        }
      },
      impacts(){
        const item=(kind,red=false)=>scene.children.find(g=>g.userData.field===kind&&
          Boolean(g.children[0].userData.prop)===red);
        const tractor=item('tractor'),tools=item('tools'),red=item('barrel',true);
        const shoot=(g,origin,end,type='rifle',count=1)=>{
          const at=xyz=>g.localToWorld(new THREE.Vector3(...xyz));
          const a=at(origin),b=at(end),ray=new THREE.Ray(a,b.clone().sub(a).normalize());
          const volley={id:++P.shotCount,offset:new THREE.Vector3()};
          const before=samples.length;
          for(let i=0;i<count;i++)launchPellet(ray,a,1,false,volley,type,false,a.distanceTo(b));
          advancePellets(.03);
          return samples.slice(before).map(s=>s.name);
        };
        const hood=()=>shoot(tractor,[0,1.17,2.4],[0,1.17,1.7]);
        const barrel=red.children[0].userData.prop;
        const hp=barrel.hp;
        const results={
          burst:[hood(),hood(),hood(),hood()],
          rim:shoot(tractor,[1.5,.746,-1.03],[.94,.746,-1.03]),
          tyre:shoot(tractor,[1.5,1.32,-1.03],[.94,1.32,-1.03]),
          can:shoot(tools,[0,.28,.36],[0,.28,0]),
          spare:shoot(tools,[.8,.56,-.073],[.38,.56,-.073]),
          drum:shoot(item('barrel'),[0,.43,.48],[0,.43,0]),
          fuel:shoot(red,[0,.42,.49],[0,.42,0]),
          pellets:shoot(red,[0,.42,.49],[0,.42,0],'shotgun',8),
          crate:shoot(item('crate'),[0,.217,.5],[0,.217,0]),
          logs:shoot(item('logs'),[0,.216,1.9],[0,.216,1.38])
        };
        return {results,loss:hp-barrel.hp};
      },

      triggers(){
        audio.startle();audio.startle();
        for(const name of ['crossbow','arrow','rocketLaunch','jet','smgGlass','rip','steelHit','sobolMud',
          'sobolRelease','rifleRelease','smgRelease','sniperRelease','egerRelease','ravenSeat','gromSeat',
          'sledCatch','krotSet','boarBoss','gpsOn','gpsMode','gpsTarget'])snd(name);
        const p=playerObj.position.clone();
        p.x+=1;p.z+=1;sobolSound('boarBrush',p,.8);
      },
      roof(kind){
        const g=scene.children.find(o=>o.userData.field===kind&&o.userData.rainRoof);
        if(!g)throw Error('Missing shelter '+kind);
        coastQA.view(g.position.x,g.position.z,0,0,'day','rain',6,'summer');
        return environment.weather().sound.roof;
      },
      lowAir(){P.breath.air=BREATH_SECONDS*.3;},
      variations(){
        for(let i=0;i<7;i++)snd('step');
        for(const name of ['ui','pistol','rifle','smg','shotgun','sniper','empty','trade','boarRush','levelup'])snd(name);
      }
    };
  },
  async check({page,call,info}){
    const read=()=>page.evaluate(()=>fieldQA.samples);
    const clear=()=>page.evaluate(()=>fieldQA.clear());
    const act=k=>page.evaluate(k=>fieldQA[k](),k);
    const names=async()=> (await read()).map(v=>v.name);
    await call('view',0,0,0,0,'day','clear',4,'summer');
    await clear();await act('variations');
    const events=await read();
    assert.deepEqual(events.filter(e=>e.name==='step').map(e=>e.index),[0,1,2,3,4,5,0]);
    assert.deepEqual(events.filter(e=>!e.loop&&e.name!=='step').slice(0,10).map(e=>e.name),
      ['ui','pistol','rifle','bizon','shotgun','svd','empty','coins','rush','award']);
    assert.ok(events.every(e=>e.state==='running'&&(e.loop||e.duration>0)));
    assert.deepEqual(await act('noExtra'),[true,true,true,true]);
    await clear();await act('triggers');
    assert.deepEqual((await names()).filter(k=>!['birds','pecker','crow'].includes(k)),[
      'wings','bow','arrow','launch','jet','glass','rip','steelHit','mud','pistolMag','akMag','ppMag',
      'svdBolt','pump','lock','tube','snapTrap','lock','alphaRoar','target','mode','target','boarBrush']);
    await clear();
    const {results,loss}=await act('impacts');
    assert.deepEqual(results,{
      burst:[['steelHit'],['steelHit'],['steelHit'],['steelHit']],rim:['steelHit'],tyre:['tyreHit'],
      can:['drumHit'],spare:['tyreHit'],drum:['drumHit'],fuel:['drumHit'],pellets:['drumHit'],
      crate:['boardHit'],logs:['boardHit']
    });
    assert.equal(loss,9);
    const impacts=await read();
    assert.deepEqual(impacts.slice(0,4).map(s=>s.index),[1,2,0,1]);
    assert.ok(impacts.every(s=>s.state==='running'&&s.duration>0&&s.duration<.35));
    console.log('Material impacts PASS',JSON.stringify(results));

    await clear();await act('doors');await act('drink');
    assert.deepEqual((await names()).filter(k=>['open','close','drink'].includes(k)),['close','open','drink']);
    assert.equal((await names()).filter(k=>k==='well').length,1);
    await clear();await act('jump');
    assert.deepEqual((await names()).filter(k=>['cloth','step'].includes(k)),['cloth','step']);
    await clear();const recovery=await act('explore');
    for(const cue of ['pulse','breath','gear','jacket'])assert.ok((await names()).includes(cue),cue);
    assert.ok(recovery.includes('breath')&&!recovery.includes('pulse'));
    await clear();await act('shrubs');
    assert.equal((await names()).filter(k=>k==='bush').length,1);
    await clear();await call('view',427,0,-1.4,0,'day','clear',4,'summer');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='under'&&e.loop));
    await act('lowAir');
    await act('step');await call('view',0,0,0,0,'day','clear',4,'summer');
    assert.deepEqual((await names()).filter(k=>['splash','bubble'].includes(k)),['splash','bubble','splash']);
    assert.equal((await names()).filter(k=>k==='gasp').length,1);
    await page.waitForFunction(()=>!fieldQA.loops.size);
    await clear();
    assert.equal(await page.evaluate(()=>fieldQA.roof('tent')),'canvas');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='canvasRoof'&&e.loop));
    await call('view',0,0,0,0,'day','clear',4,'summer');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='drips')&&!fieldQA.loops.size);
    await clear();await call('view',0,0,0,0,'day','overcast',20,'winter');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='pines'&&e.loop));
    assert.ok(!(await names()).includes('blizzard'));
    await clear();await call('view',421,0,0,0,'night','blizzard',4,'winter');
    await page.waitForFunction(()=>['iceFlex','blizzard'].every(k=>fieldQA.samples.some(e=>e.name===k)));
    assert.ok(!(await names()).includes('crickets'));
    await call('view',0,0,0,0,'night','clear',4,'summer');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='crickets'&&e.loop));
    await call('view',0,0,0,0,'day','clear',4,'summer');
    await page.waitForFunction(()=>!fieldQA.loops.size);
    await page.evaluate(()=>fieldQA.noRain(true));
    await clear();await call('view',414,0,-1.4,0,'day','rain',10,'summer');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='sea'&&e.loop));
    assert.ok(!(await names()).includes('rain'));
    await page.evaluate(()=>fieldQA.noRain(false));
    await page.waitForFunction(()=>['sea','rain'].every(k=>fieldQA.samples.some(e=>e.name===k&&e.loop)));
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>coastQA.state().paused&&!fieldQA.loops.size);
    await clear();await act('step');assert.deepEqual(await names(),[]);
    await page.locator('#pause-screen [data-action=settings]').click();
    // Saving any slider reapplies menu preferences. Match the simulated coast
    // so the random season cannot replace the rain while testing music.
    await page.locator('[data-climate=weatherSeason]').selectOption('summer');
    await page.locator('[data-climate=weatherType]').selectOption('rain');
    await page.locator('[data-climate=weatherTime]').selectOption('day');
    const slider=page.locator('[data-volume=musicVolume]');
    const setMusic=value=>slider.evaluate((el,v)=>{
      el.value=v;
      el.dispatchEvent(new Event('input',{bubbles:true}));
    },value);
    assert.equal(await slider.inputValue(),'0');
    await setMusic(80);
    await page.waitForFunction(()=>fieldQA.music.size===1);
    await setMusic(45);
    await setMusic(80);
    const music=await page.evaluate(()=>{
      const [source]=fieldQA.music;
      return [fieldQA.music.size,source.context.state,source.buffer.duration,source.buffer.numberOfChannels];
    });
    assert.equal(music[0],1);
    assert.equal(music[1],'running');
    assert.ok(Math.abs(music[2]-96)<.1);
    assert.equal(music[3],2);
    await page.locator('#menu-dialog .dialog-close').click();
    await page.locator('#resume-btn').click();
    await page.waitForFunction(()=>!coastQA.state().paused&&fieldQA.loops.size===2);
    assert.deepEqual((await read()).filter(e=>e.loop).map(e=>e.name).sort(),['rain','sea']);
    assert.equal(await page.evaluate(()=>fieldQA.music.size),1);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>coastQA.state().paused&&!fieldQA.loops.size);
    await page.locator('#pause-screen [data-action=settings]').click();
    assert.equal(await slider.inputValue(),'80');
    await setMusic(0);
    await page.waitForFunction(()=>!fieldQA.music.size);
    await page.locator('#menu-dialog .dialog-close').click();
    await page.locator('#resume-btn').click();
    await page.waitForFunction(()=>!coastQA.state().paused&&fieldQA.loops.size===2);
    assert.equal(await page.evaluate(()=>fieldQA.music.size),0);
    console.log('Music PASS',music,'pause, volume, resume, mute');
    console.log('Field audio PASS',info.revision,events.length,'starts, 6 steps, gear, recovery, brush, flock, weapons, roof, coast, winter, night, pause/resume');
  }
};

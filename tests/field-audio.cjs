// Scenario for tests/coast-browser.cjs. Observe Web Audio on the isolated page only.
const assert=require('node:assert/strict');
module.exports={
  probe:function fieldProbe(){
    const samples=[],regions=ForestHunter.audio.fieldSounds.regions;
    const start=AudioBufferSourceNode.prototype.start,loops=new Set();
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args);
      if(this.buffer?.duration>70){
        const [name,variants]=Object.entries(regions).find(([,v])=>v.some(([a])=>a===args[1]))||[];
        if(!name)throw Error('Unknown field recording');
        if(this.loop){
          loops.add(this);
          this.addEventListener('ended',()=>loops.delete(this));
        }
        samples.push({name,offset:args[1],duration:args[2],state:this.context.state,loop:this.loop,
          index:variants.findIndex(([a])=>a===args[1])});
      }
      return result;
    };
    window.fieldQA={
      samples,loops,clear:()=>{samples.length=0;},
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
      ['ui','pistol','rifle','pistol','shotgun','shotgun','empty','coins','rush','award']);
    assert.ok(events.every(e=>e.state==='running'&&(e.loop||e.duration>0)));
    await clear();await act('doors');await act('drink');
    assert.deepEqual((await names()).filter(k=>['open','close','drink'].includes(k)),['close','open','drink']);
    await clear();await act('jump');
    assert.deepEqual((await names()).filter(k=>['cloth','step'].includes(k)),['cloth','step']);
    await clear();await call('view',227,0,-1.4,0,'day','clear',4,'summer');
    await act('step');await call('view',0,0,0,0,'day','clear',4,'summer');
    assert.deepEqual((await names()).filter(k=>['splash','bubble'].includes(k)),['splash','bubble','splash']);
    await page.waitForFunction(()=>!fieldQA.loops.size);
    await page.evaluate(()=>fieldQA.noRain(true));
    await clear();await call('view',214,0,-1.4,0,'day','rain',10,'summer');
    await page.waitForFunction(()=>fieldQA.samples.some(e=>e.name==='sea'&&e.loop));
    assert.ok(!(await names()).includes('rain'));
    await page.evaluate(()=>fieldQA.noRain(false));
    await page.waitForFunction(()=>['sea','rain'].every(k=>fieldQA.samples.some(e=>e.name===k&&e.loop)));
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>coastQA.state().paused&&!fieldQA.loops.size);
    await clear();await act('step');assert.deepEqual(await names(),[]);
    await page.locator('#resume-btn').click();
    await page.waitForFunction(()=>!coastQA.state().paused&&fieldQA.loops.size===2);
    assert.deepEqual((await read()).filter(e=>e.loop).map(e=>e.name).sort(),['rain','sea']);
    console.log('Field audio PASS',info.revision,events.length,'starts, 6 steps, door, well, jump, dive, rain + surf, pause/resume');
  }
};

// Scenario for the isolated Playwright fixture in coast-browser.cjs.
const assert=require('node:assert/strict');
function probe(){
  const shop=shops[0],player=playerObj.position;
  window.huntQA={
    setup(){
      menu.prefs.unlimitedArsenal=true;applyArsenalPreference();switchWeapon(4);
      for(let i=0;i<20;i++)updateViewMotion(.05);
      return boars.map(b=>Math.sqrt(horizontalDistanceSq(b.mesh.position,shop)));
    },
    entry(z){
      coastQA.view(0,shop.z+z,0,-.07,'night','clear',4);
      updateShopVisuals();
      return [shopInteriorLight.visible,shopInteriorLight.intensity,!!insideShop()];
    },
    rain(field=false,reduced=false,clear=false){
      const g=scene.children.find(o=>o.userData.field&&o.userData.roof?.[2]>2);
      const anchor=field?g.position:shop;
      menu.prefs.reduced=reduced;
      coastQA.view(anchor.x+(field?0:4.4),anchor.z+(field?6:5.1),0,.05,'day',clear?'clear':'rain',24);
      updateShopVisuals();
      const m=scene.getObjectByName('forest-weather-contacts'),a=m.geometry.attributes;
      const u=m.material.uniforms,now=u.weatherTime.value,falls=[];
      for(let i=0;i<m.geometry.instanceCount;i++){
        if(a.wxEvent.getX(i)!==7||now-a.wxSeed.getW(i)>=a.wxEvent.getY(i))continue;
        const x=a.wxSeed.getX(i),z=a.wxSeed.getZ(i),h=a.wxEvent.getW(i);
        falls.push([h,a.wxSeed.getY(i)-h-environment.groundHeight(x,z),a.wxEvent.getY(i)]);
      }
      return {amount:u.wxRain.value,falls};
    },
    chase(x,winter=false){
      for(const b of boars){b.removed=true;scene.remove(b.mesh);}
      boars=[];_boarMeshes=[];spawnTimer=-1e9;
      coastQA.reset();coastQA.view(x,0,Math.PI/2,-.12,'day','clear',4,winter?'winter':'summer');
      const b=new Boar(new THREE.Vector3(397,0,0),1,false,'normal');
      boars.push(b);b.state=BS.CHASE;b.mesh.rotation.y=Math.PI/2;
      for(let i=0;i<350&&P.hp===100;i++)b.update(.05,player);
      const pos=b.mesh.position;
      updateHUD();
      return {x:pos.x,y:pos.y,hp:P.hp,depth:SEA_LEVEL-environment.groundHeight(pos.x,pos.z)};
    },
    corpse(){
      const b=boars[0],original=window.setTimeout;
      let cleanup,delay;
      try{
        window.setTimeout=(f,t,...args)=>{
          if(t>60000){cleanup=f;delay=t;return 0;}
          return original(f,t,...args);
        };
        b.takeDmg(1e6,b.mesh.position.clone(),{weaponType:'pistol'});
      }finally{window.setTimeout=original;}
      const visible=b.dead&&b.mesh.parent===scene&&boars.includes(b);
      cleanup();
      return {visible,delay,removed:b.removed&&!b.mesh.parent&&!boars.includes(b)};
    }
  };
}
async function check({page,snap,call,out}){
  const run=(key,...args)=>page.evaluate(([k,a])=>huntQA[k](...a),[key,args]);
  const initial=await run('setup');
  console.log('Initial shop distances',initial);
  assert.ok(initial[0]>=34&&initial[0]<75&&initial.slice(1).every(d=>d>=115));
  for(const z of [11,3.38,3.34]){
    assert.deepEqual(await run('entry',z),[true,1.45,z<3.36]);
    await snap('night-'+z);
  }
  for(const [width,height] of [[1600,900],[1276,600],[900,650],[960,540],[1024,768]]){
    await page.setViewportSize({width,height});
    await call('view',15,22,1,-.16,'day','clear',4);
    await snap('belt-'+width);
    const [health,slots,hints,ammo]=await Promise.all(['.health','#wslots','.hints','#ammo-block'].map(q=>page.locator(q).boundingBox()));
    assert.ok(health.y+health.height<slots.y&&slots.y+slots.height<hints.y);
    assert.ok(Math.abs(health.x-slots.x)<1&&Math.abs(slots.x-hints.x)<1&&slots.x+slots.width<width*.51);
    assert.ok(hints.y+hints.height<=height&&slots.x+slots.width<ammo.x);
    assert.equal(await page.locator('#wslots .slot').count(),10);
  }
  await page.setViewportSize({width:1276,height:600});
  await page.keyboard.press('Escape');
  const pause=page.locator('#pause-screen');
  await pause.waitFor({state:'visible'});
  await page.screenshot({path:require('node:path').join(out,'pause.png')});
  for(const action of ['about','contacts']){
    const button=pause.locator('[data-action='+action+']');
    await button.click();
    await page.locator('#menu-dialog[open]').waitFor();
    if(action==='contacts')assert.ok(await page.locator('.contact-grid a').count()>0);
    else assert.match(await page.locator('#menu-dialog-title').innerText(),/Об игре/i);
    await page.keyboard.press('Escape');
    await page.locator('#menu-dialog').waitFor({state:'hidden'});
    assert.ok((await call('state')).paused);
  }
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!coastQA.state().paused);
  for(const field of [false,true]){
    const r=await run('rain',field);
    console.log('Eaves',field,r.amount,r.falls.length);
    assert.ok(r.amount>0&&r.falls.length>0);
    for(const [h,y,t] of r.falls)assert.ok(h>0&&Math.abs(y-.014)<.001&&Math.abs(t-.34-Math.sqrt(h/4.905))<.001);
    await snap(field?'roof':'window');
    if(!field){
      await run('rain');
      await snap('window-later');
    }
  }
  const quiet=await run('rain',false,true);
  assert.ok(quiet.amount>0);assert.deepEqual(quiet.falls,[]);
  assert.deepEqual(await run('rain',false,false,true),{amount:0,falls:[]});
  for(const [x,winter] of [[409,false],[422,false],[431,true]]){
    const result=await run('chase',x,winter);
    console.log('Chase',x,winter,result);
    assert.ok(result.x>x-3&&result.hp<100);
    if(x===422)assert.ok(result.depth>0);
    await snap('chase-'+x);
  }
  assert.deepEqual(await run('corpse'),{visible:true,delay:120000,removed:true});
  console.log('Hunt, HUD, pause, runoff, pursuit and corpse cleanup OK');
}
module.exports={probe,check};

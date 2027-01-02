// Run in the isolated coast-browser page. All time skips are active simulation time.
const assert=require('node:assert/strict');
function probe(){
  const shop=shops[0],player=playerObj.position;
  const radius=b=>Math.hypot(b.mesh.position.x-shop.x,b.mesh.position.z-shop.z);
  const clear=()=>{
    for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
    boars=[];_boarMeshes=[];
  };
  window.shopHuntQA={
    start(){
      const guards=shop.defense.guards;
      return {inside:insideShop()===shop,ground:player.y===shop.base+CFG.playerHeight,
        guards:guards.map(g=>[g.post.type,g.view.root.parent===scene,g.view.root.position.z>shop.z+3.5]),
        cash:P.cash,trades:shopHistory.length,near:boars.filter(b=>radius(b)<85).length};
    },
    visits(){
      const before=SETTINGS.diff,counts={};
      coastQA.view(shop.x,shop.z,0,0);
      for(const mode of ['easy','normal','hard']){
        SETTINGS.diff=DIFFICULTIES[mode];
        clear();runSeconds=0;nextShopTrailAt=45;
        spawnInitialBoars();
        const nearby=()=>boars.filter(b=>boarContactActive(b)&&radius(b)<85);
        const series=counts[mode]=[nearby().length];
        runSeconds=44.99;updateShopTrails();series.push(nearby().length);
        for(let i=0;i<2;i++){
          runSeconds=nextShopTrailAt;updateShopTrails();series.push(nearby().length);
          if(nextShopTrailAt-runSeconds<45||nextShopTrailAt-runSeconds>75)throw Error('Trail timer');
        }
        clear();P.level=25;
        coastQA.view(shop.x+155,shop.z,0,0);
        for(let i=0;i<16;i++)spawnBoar();
        if(boars.length!==10)throw Error('Expected a full forest herd before returning');
        coastQA.view(shop.x,shop.z,0,0);
        series.push(nearby().length);
        runSeconds=nextShopTrailAt;updateShopTrails();series.push(nearby().length);
        updateShopTrails();series.push(nearby().length);
        P.level=1;
      }
      SETTINGS.diff=before;clear();
      return counts;
    },
    boss(){
      P.level=10;P.radar=true;bossesDue=1;
      coastQA.view(shop.x,shop.z+9,Math.PI,0);
      spawnBoss();spawnBoss();
      const b=bossBoar;
      const result={distance:radius(b),visible:b.mesh.visible,count:boars.length,due:bossesDue};
      result.limit=boarSweepFraction(b,shop.x+170,shop.z,-340,0,boarSolidExtra(b));
      for(let i=0;i<1200;i++){
        runSeconds+=.05;b.update(.05,player);
        if(b.mesh.visible||b.state===BS.CHASE||b.ram)throw Error('Boss approached the shop');
      }
      updateRadarDots();
      result.radar=b.radarDot.visible;
      result.bar=document.getElementById('boss-wrap').style.display;
      const p=b.mesh.position;
      const dx=(p.x-shop.x)/radius(b),dz=(p.z-shop.z)/radius(b);
      coastQA.view(p.x-14*dx,p.z-14*dz,Math.atan2(-dx,-dz),-.08);
      // The hunter is close, but a solid obstacle cuts the sight line.
      structureBoxes.push({x:p.x-7*dx,z:p.z-7*dz,r:2,h:40});
      try{
        b.update(.05,player);
        if(b.inEncounter)throw Error('Detected hunter through solid cover');
      }finally{structureBoxes.pop();}
      for(let i=0;i<15;i++)b.update(.05,player);
      result.found=b.mesh.visible&&b.state===BS.CHASE;
      result.shots=shop.defense.guards[0].gun.shots;
      return result;
    },
    retreat(){
      const b=bossBoar,p=b.mesh.position;
      // Move only the hunter. The original boss must cross its old boundary,
      // stay awake beyond 160 m and find the open door under its own power.
      coastQA.view(shop.x,shop.z-2,Math.PI,0);
      const start=radius(b);let min=start,steps=0;
      for(;steps<1800&&!withinShop(shop,p);steps++){
        runSeconds+=.05;b.update(.05,player);min=Math.min(min,radius(b));
        if(!b.mesh.visible||!b.inEncounter)throw Error('Lost a pursuing boss');
      }
      updateRadarDots();
      return {min,start,steps,inside:withinShop(shop,p),visible:b.mesh.visible,x:p.x,z:p.z};
    }
  };
}
async function check({page,call,snap}){
  const run=name=>page.evaluate(n=>shopHuntQA[n](),name);
  const initial=await run('start');
  assert.deepEqual(initial,{inside:true,ground:true,guards:[['rifle',true,true]],cash:0,trades:0,near:1});
  await snap('start');
  await page.keyboard.down('s');
  try{await call('tick',22);}finally{await page.keyboard.up('s');}
  assert.equal((await run('start')).inside,false);
  await snap('guard',0,-12,0,-.08);
  const visits=await run('visits');console.log('Visits',visits);
  for(const counts of Object.values(visits)){
    assert.deepEqual(counts.slice(0,5),[1,1,2,2,0]);
    assert.ok([1,2].includes(counts[5])&&counts[6]===counts[5]);
  }
  const boss=await run('boss');console.log('Boss',boss);
  assert.ok(boss.distance>=210&&boss.distance<=250&&boss.count===1&&boss.due===0);
  assert.ok(!boss.visible&&!boss.radar&&boss.found&&boss.shots===0);
  assert.ok(boss.limit<=10/340+1e-8&&boss.bar==='none');
  assert.ok(await page.locator('#boss-wrap').isVisible());
  await snap('woods');
  const back=await run('retreat');console.log('Retreat',back);
  assert.ok(back.start>160&&back.inside&&back.visible&&back.min<4);
  assert.ok(await page.locator('#boss-wrap').isVisible());
  assert.ok(await page.locator('#shop-guide').isHidden());
  await snap('back');
}
module.exports={probe,check};

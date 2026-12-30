// Scenario for the isolated Playwright fixture in coast-browser.cjs.
const assert=require('node:assert/strict');

function probe(){
  const tiles=scene.children.filter(g=>g.name.startsWith('forest-crown-near-'));
  const check=(test,why)=>{if(!test)throw Error(why);};
  const m=new THREE.Matrix4(),v=new THREE.Vector3();
  const lensDetail=new Set();
  let draws=0,cut;
  window.forestQA={
    watch(){
      for(const g of tiles){
        const [tips,,skyline]=g.children;
        check(skyline?.name==='forest-skyline','No far crown for '+g.name);
        for(const pass of g.children){
          check(pass.instanceMatrix===g.instanceMatrix&&pass.instanceColor===g.instanceColor&&
            pass.geometry.boundingSphere===g.geometry.boundingSphere&&pass.count===g.count,'Detached crown '+g.name);
        }
        check(skyline.geometry.attributes.position===tips.geometry.attributes.position&&
          skyline.geometry.index.count*4===tips.geometry.index.count,'Unexpected skyline geometry');
        skyline.onBeforeRender=()=>{draws++;};
        g.onBeforeRender=renderer=>{
          if(renderer.getRenderTarget()?.isForestOptic)lensDetail.add(g);
        };
      }
      return tiles.reduce((n,g)=>n+g.count,0);
    },
    inspect(){
      const clip=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      let pattern='',inView=0,far=0;
      for(const g of tiles){
        const enabled=[g,...g.children].map(o=>Number(o.visible&&o.material.visible&&o.layers.test(camera.layers))).join('');
        const tier=['1100','0110','0001'].indexOf(enabled);
        check(g.visible&&tier>=0,'Missing or double crown '+g.name+' '+enabled);
        pattern+=tier;
        for(let i=0;i<g.count;i++){
          g.getMatrixAt(i,m);
          v.setFromMatrixPosition(m).add(g.position).applyMatrix4(clip);
          if(Math.abs(v.x)>.995||Math.abs(v.y)>.995||Math.abs(v.z)>1)continue;
          inView++;
          if(tier===2)far++;
        }
      }
      const detailedInLens=tiles.filter(g=>lensDetail.has(g)&&g.children[2].layers.test(camera.layers)).length;
      const result={pattern,inView,far,draws,detailedInLens,fov:camera.getEffectiveFOV()};
      draws=0;
      return result;
    },
    scope(aim,step){
      if(aim){
        if(!P.weapons.some(w=>w.type==='sniper'))addWeapon('sniper');
        switchWeapon(P.weapons.findIndex(w=>w.type==='sniper'));
      }
      setAimState(aim);
      if(!aim){switchWeapon(1);return;}
      const model=P.weapons[P.curWeapon].model;
      for(let i=0;i<Math.abs(step);i++)model.adjustOptic(Math.sign(step)*100,0);
      showOpticPower(model);
      // Simulation time is frozen. Raise the rifle via the visual clock.
      for(let i=0;i<45;i++)updateViewMotion(1/60);
      lensDetail.clear();
      return model.liveOpticPower();
    },
    fell(){
      const g=tiles.find(t=>t.layers.test(camera.layers)&&t.count>1);
      const i=g.count-1;
      g.getMatrixAt(i,m);v.setFromMatrixPosition(m).add(g.position);
      const tree=_treeColliders.find(t=>Math.hypot(t.x-v.x,t.z-v.z)<.001);
      check(tree,'Tree has no collider');
      const point=new THREE.Vector3(tree.x,environment.groundHeight(tree.x,tree.z)+.68,tree.z);
      check(destroyScenery({kind:'tree',receiver:tree.impact,point},new THREE.Vector3(1,0,0)),'Tree cut failed');
      check(!_treeColliders.includes(tree),'Collider survived the cut');
      cut={g,i};
    },
    checkCut(){
      const {g,i}=cut;
      for(const pass of [g,...g.children]){
        pass.getMatrixAt(i,m);
        check(m.elements[13]===-1000,'Cut crown returned');
      }
      return g.children[2].layers.test(camera.layers);
    }
  };
}

async function check({page,call,snap,info}){
  const run=(k,...args)=>page.evaluate(([k,a])=>window.forestQA[k](...a),[k,args]);
  assert.equal(await run('watch'),info.trees);
  for(const [name,x,z,yaw,weather] of [['south',0,0,Math.PI,'rain'],['ridge',295,175,1.38,'rain'],['clear',0,0,0,'clear']]){
    await snap(name,x,z,yaw,-.055,'day',weather,5);
    const {inView,far,draws}=await run('inspect');
    assert.ok(far>0&&draws>0,'No distant canopy drawn in '+name);
    console.log(name,{inView,far,draws});
  }
  const base=await run('inspect');
  for(const [q,yaw,weather] of [['low',Math.PI,'fog'],['medium',1.38,'storm'],['ultra',-1.6,'snow'],['high',0,'clear']]){
    await call('quality',q);
    await call('view',0,0,yaw,-.055,'day',weather,5,weather==='snow'?'winter':'summer');
    await call('frames',3);
    const current=await run('inspect');
    assert.ok(current.pattern===base.pattern&&current.draws>0,'Canopy changed on turn or weather switch '+q);
  }
  // Look towards the same distant stand at both ends of the scope range.
  await call('view',0,0,3.09458,.05915,'day','clear');
  assert.ok(Math.abs((await run('scope',true,2))-1)<.01);
  await snap('scope-1');
  const wide=await run('inspect');
  assert.ok(Math.abs((await run('scope',true,-14))-8)<.01);
  await snap('scope-8');
  const scoped=await run('inspect');
  console.log('Detailed lens tiles at 1x and 8x',wide.detailedInLens,scoped.detailedInLens);
  assert.ok(scoped.fov<base.fov&&wide.detailedInLens>0&&scoped.detailedInLens>0,'Missing optical detail');
  assert.ok(wide.pattern===scoped.pattern,'Scope zoom changed the surrounding forest');
  await run('scope',false);
  await call('view',0,0,0,-.055,'day','clear');
  await call('frames',3);
  await run('inspect');
  await run('fell');
  const states=new Set();
  for(let i=0;i<=24;i++){
    await call('view',i*12,0,Math.PI/2,-.055,'day','rain');
    await call('frames',2);
    states.add((await run('inspect')).pattern);
    await run('checkCut');
  }
  assert.ok(states.size>20&&await run('checkCut'),'No transition after cut');
  await call('quality','low');
  await call('view',0,0,0,-.055,'day','clear');
  await call('frames',3);
  assert.equal(await run('checkCut'),false);
  console.log('Forest route, distinct layouts',states.size);
}
module.exports={probe,check};

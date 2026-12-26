// Scenario for coast-browser.cjs. Keep rain in the scene while comparing
// stationary wet surfaces at two times. Freeze wind, light and wetness.
const assert=require('node:assert/strict');
function probe(){
  const shop=shops[0],player=playerObj.position;
  const uniforms=scene.getObjectByName('forest-weather-contacts').material.uniforms;
  window.shopRainQA=()=>{
    scene.updateMatrixWorld(true);
    const a=scene.getObjectByName('forest-weather-contacts').geometry.attributes;
    const ray=new THREE.Raycaster(),counts={left:0,right:0,rear:0};
    let gap=0;
    for(let i=0;i<a.wxEvent.count;i++){
      if(a.wxEvent.getX(i)!==7||uniforms.weatherTime.value-a.wxSeed.getW(i)>=a.wxEvent.getY(i))continue;
      const start=new THREE.Vector3().fromBufferAttribute(a.wxSeed,i);
      const dx=start.x-shop.x,dz=start.z-shop.z;
      ray.set(start,new THREE.Vector3(0,0,dz>0?-1:1));
      ray.far=.006;
      const hit=ray.intersectObject(shop.mesh,true)[0];
      if(!hit)throw Error('Detached shop drip '+start.toArray());
      gap=Math.max(gap,hit.distance);
      if(dz<0)counts.rear++;
      else if(Math.abs(dx)<7.075){
        // Bronze trim in build-arsenal.py, not the higher gutter behind it.
        const height=start.y-shop.base;
        if(Math.abs(dx)<3.73||Math.abs(dz-5.412)>.006||height<3.601||height>3.651)
          throw Error('Wrong shop awning '+start.toArray());
        counts[dx<0?'left':'right']++;
      }
    }
    return {...counts,gap,indoor:environment.weather().snapshot().indoor};
  };
  function compare(g,y,pitch,z=0,yaw=0){
    const world=new THREE.Scene(),eye=new THREE.PerspectiveCamera(73,1,.04,20);
    for(const child of g.children)if(child.material?.userData.field)world.add(new THREE.Mesh(child.geometry,child.material));
    world.add(new THREE.AmbientLight(0xffffff,.85));
    eye.position.set(z*Math.sin(yaw),y,z*Math.cos(yaw));eye.rotation.set(pitch,yaw,0,'YXZ');
    const size=256,target=new THREE.WebGLRenderTarget(size,size);
    const prior=renderer.getRenderTarget(),time=uniforms.weatherTime.value;
    try{
      renderer.setRenderTarget(target);
      function read(value){
        uniforms.weatherTime.value=value;
        const pixels=new Uint8Array(size*size*4);
        renderer.render(world,eye);
        renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
        return pixels;
      }
      const a=read(time),b=read(time),c=read(time+.73);
      if(z&&!a.some((v,i)=>i%4!==3&&v>0))throw Error('Empty close-up');
      if(a.some((v,i)=>v!==b[i]))throw Error('Unstable control render');
      return c.reduce((n,v,i)=>n+(v!==a[i]),0);
    }finally{
      uniforms.weatherTime.value=time;
      renderer.setRenderTarget(prior);target.dispose();
    }
  }
  window.shelterQA=(kind,offset)=>{
    const g=scene.children.find(o=>o.userData.field===kind);
    if(!g&&kind!=='shop')throw Error('Missing '+kind);
    const p=g?g.position:shop,side=kind==='tent'&&offset>2?Math.PI/2:0,yaw=(g?g.rotation.y:0)+side;
    const z=g?offset:5.16,x=g?0:offset;
    const h=kind==='tower'?4.84:1.72;
    const close=({tractor:-.08,logs:-.25,sign:-.12,tent:offset>2?-.21:undefined})[kind];
    const pitch=close??(g?(offset>2?.38:1.14):.15);
    environment.weather().configure({weatherSeason:'summer',weatherTime:'day',weatherType:'rain'},true);
    player.set(p.x+x*Math.cos(yaw)+z*Math.sin(yaw),(g?p.y:shop.base)+h,p.z+z*Math.cos(yaw)-x*Math.sin(yaw));
    playerObj.rotation.y=yaw;camera.rotation.set(pitch,0,0);
    P.onGround=true;P.knockback=null;P.vel.set(0,0,0);
    updatePlayer=()=>{};updateShopVisuals();
    for(let i=0;i<32;i++)environment.updateEnvironmentVisuals(.05);
    scene.updateMatrixWorld(true);
    const weather=environment.weather().snapshot();
    if(!weather.rainVisible||uniforms.wxRain.value<=0||uniforms.wxWater.value<=.24)throw Error('Missing rain');
    let panes=0;
    shop.mesh.traverse(o=>{
      if(o.name!=='shop-window-glass')return;
      if(o.material.customProgramCacheKey().includes('climate'))throw Error('Wet glass');
      panes++;
    });
    if(close!==undefined)return {changed:compare(g,h,pitch,z,side)};
    if(!g||offset>2)return {panes};
    const [w,d,y,rise]=g.userData.rainRoof;
    const a=scene.getObjectByName('forest-weather-contacts').geometry.attributes;
    let drops=0;
    for(let i=0;i<a.wxEvent.count;i++){
      if(a.wxEvent.getX(i)!==7||uniforms.weatherTime.value-a.wxSeed.getW(i)>=a.wxEvent.getY(i))continue;
      const dx=a.wxSeed.getX(i)-p.x,dz=a.wxSeed.getZ(i)-p.z;
      const u=Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw)),v=Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw));
      if(u<w&&v<d)throw Error('Drop inside '+kind);
      if(Math.abs(u-w-.025)<.001&&v<d)drops++;
    }
    return {drops,indoor:weather.indoor,inside:compare(g,h,Math.PI/2),outside:compare(g,y+rise+1.3,-Math.PI/2)};
  };
}
async function check({page,snap,call}){
  await page.setViewportSize({width:1280,height:608});
  const checkShop=()=>page.evaluate(()=>shopRainQA());
  await snap('shop-angle',5,-15,.56,.53,'day','rain',40);
  const front=await checkShop();
  console.log('shop front',front);
  assert.ok(front.left&&front.right&&!front.indoor);
  await snap('shop-rear',0,-36,Math.PI,.46,'day','rain',40);
  const rear=await checkShop();
  console.log('shop rear',rear);
  assert.ok(rear.rear&&!rear.indoor);
  for(const [x,z,covered] of [[4,5.25,true],[4,5.7,false],[0,5.7,true],[0,6.15,false]]){
    await call('view',x,-25+z,0,.2,'day','rain',3);
    assert.equal((await checkShop()).indoor,covered,'shop cover '+x+','+z);
  }
  const view=(name,x)=>page.evaluate(([k,x])=>shelterQA(k,x),[name,x]);
  const affected=[];
  for(const [kind,z] of [['tractor',4.2],['logs',3.3],['sign',2],['tent',3.2]]){
    const r=await view(kind,z);console.log(kind,r);
    await snap(kind+'-rain');
    if(r.changed)affected.push(kind);
  }
  assert.deepEqual(affected,[],'Moving streaks on stationary surfaces');
  for(const x of [-4.4,0,4.4]){
    assert.equal((await view('shop',x)).panes,4);
    await snap('shop-'+x);
  }
  for(const name of ['well','tower','gazebo','woodshed','cabin','warehouse','tent','hide','dugout']){
    const r=await view(name,name==='well'?.75:0);
    console.log(name,r);
    await snap(name);
    assert.ok(r.indoor&&r.drops>0&&r.inside===0,name);
    assert.equal(r.outside,0,name+' exposed slope');
  }
  await view('cabin',3.3);await snap('gable');
}
module.exports={probe,check};

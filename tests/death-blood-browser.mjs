import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1000,height:650}});
const errors=[];observePage(page,errors);await installSafePointerLock(page.context(),true);
try{
  await page.route('**/src/game/runtime.js',async route=>{
    const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
    assert.ok(source.includes(marker));
    const hook=`init();
window.__deathBloodQA=()=>{
  gamePaused=true;setQuality('low',true);
  const sites=[];
  for(let x=-70;x<=70;x+=5)for(let z=-70;z<=70;z+=5){
    if(isBlocked(new THREE.Vector3(x,0,z),4))continue;
    sites.push({x,z,y:environment.groundHeight(x,z)});
  }
  sites.sort((a,b)=>a.y-b.y);
  const results=[];
  for(const [site,boss] of [[sites[0],false],[sites[sites.length-1],true]]){
    const p=new THREE.Vector3(site.x,site.y,site.z),m=createDeathBlood(p,boss);
    const a=m.geometry.attributes.position,tex=m.material.map;
    let err=0,clear=0,solid=0,partial=0,edge=0;
    for(let i=0;i<a.count;i++)err=Math.max(err,Math.abs(a.getY(i)+m.position.y-environment.groundHeight(p.x+a.getX(i),p.z+a.getZ(i))-.028));
    const rgba=tex.image.getContext('2d').getImageData(0,0,256,256).data;
    for(let i=3;i<rgba.length;i+=4){const x=((i-3)/4)%256,y=Math.floor((i-3)/1024);if(!rgba[i])clear++;else if(rgba[i]>150)solid++;else partial++;if((x===0||x===255||y===0||y===255)&&rgba[i])edge++;}
    let disposed=0;for(const item of [m.geometry,m.material,tex])item.addEventListener('dispose',()=>disposed++);
    disposeObject3D(m,true);
    results.push({boss,site,err,clear,solid,partial,edge,disposed,size:m.geometry.parameters.width});
  }
  const site=sites[sites.length-1],p=new THREE.Vector3(site.x,site.y,site.z);
  const b=new Boar(p,1,false,'normal');boars.push(b);
  b.takeDmg(b.hp+1,null,{weaponType:'pistol'});
  const stain=scene.children.find(m=>m.name==='boar-death-blood');
  if(!stain)throw Error('death did not create blood');
  b.mesh.visible=false;
  playerObj.position.set(p.x,p.y+CFG.playerHeight,p.z+3.1);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.42,0,0);
  scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return {results,dead:b.dead,stain:stain.name};
};
}`;
    await route.fulfill({response,body:source.replace(marker,hook)});
  });
  await page.goto(process.env.FOREST_URL);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'\u0412\u044b\u0439\u0442\u0438 \u043d\u0430 \u043e\u0445\u043e\u0442\u0443'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
  const result=await page.evaluate(()=>window.__deathBloodQA());
  await page.screenshot({path:join(out,'blood.png')});
  writeFileSync(join(out,'blood.json'),JSON.stringify({result,errors},null,2));
  console.log(JSON.stringify({result,errors}));
  assert.equal(result.dead,true);assert.equal(result.stain,'boar-death-blood');
  for(const r of result.results){assert.ok(r.err<1e-6);assert.ok(r.clear>25000&&r.solid>5000&&r.partial>1000);assert.equal(r.edge,0);assert.equal(r.disposed,3);}
  assert.ok(result.results[1].size>result.results[0].size);assert.deepEqual(errors,[]);
}catch(e){await captureBrowserFailure(browser,'death-blood');throw e;}finally{await browser.close();}

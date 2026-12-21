import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
import {installSafePointerLock,observePage,captureBrowserFailure} from './browser-diagnostics.mjs';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--ignore-gpu-blocklist',...(process.env.SHOP_HARDWARE?['--use-angle=d3d11','--disable-software-rasterizer']:['--enable-unsafe-swiftshader'])]});
const context=await browser.newContext({viewport:{width:process.env.SHOP_NATIVE?1907:1280,height:process.env.SHOP_NATIVE?893:720}});
const page=await context.newPage(),errors=[];
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
await installSafePointerLock(context);observePage(page,errors);
if(process.env.SHOP_QA_SEED||process.env.SHOP_RENDER_ONLY||process.env.SHOP_ACCESS_ONLY||process.env.SHOP_SHOOT_ONLY){const seed=Number(process.env.SHOP_QA_SEED||123456789)>>>0;console.log("Shop QA seed",seed);await context.addInitScript(initial=>{let seed=initial;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},seed);}
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
window.__shopQA={
 rendererProof:()=>{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return {unmasked:!!e,renderer:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};},
 setup:()=>{for(const b of boars){b.removed=true;scene.remove(b.mesh);}boars=[];_boarMeshes=[];spawnTimer=-1e9;setQuality('low');P.hp=50;contract=null;},
 turnToDoor:()=>{playerObj.rotation.y=0;camera.rotation.x=0;},
 move:(id,side)=>{const s=shops[id-1];playerObj.position.set(s.x+(side==='handle'?1.8:0),0,s.z+(side==='front'||side==='handle'?5:side==='back'?-8.4:side==='outside'?7:0));playerObj.position.y=environment.groundHeight(playerObj.position.x,playerObj.position.z)+CFG.playerHeight;playerObj.rotation.y=0;camera.rotation.x=0;P.onGround=true;P.vel.set(0,0,0);},
 view:mode=>{const s=shops[0],x=s.x+(mode==='exterior'?5:.65),z=s.z+(mode==='exterior'?10:3.24);playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);const target=new THREE.Vector3(s.x,s.base+(mode==='exterior'?2.8:1.9),s.z-1);const d=target.sub(playerObj.position);playerObj.rotation.y=Math.atan2(-d.x,-d.z);camera.rotation.x=Math.atan2(d.y,Math.hypot(d.x,d.z));P.onGround=true;P.vel.set(0,0,0);},
 sites:()=>shops.map(s=>({id:s.id,x:s.x,z:s.z})),
  approachClearance:()=>{
    const crownMeshes=scene.children.filter(m=>m.isInstancedMesh&&m.name.startsWith('forest-crown-near-'));
    const mat=new THREE.Matrix4();let crownRadius=0;
    const seen=new Map();
    for(const mesh of crownMeshes){
      const attr=mesh.geometry.attributes.position;
      let radius=seen.get(attr);
      if(radius===undefined){radius=0;for(let i=0;i<attr.count;i++)radius=Math.max(radius,Math.hypot(attr.getX(i),attr.getZ(i)));seen.set(attr,radius);}
      for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,mat);const e=mat.elements;crownRadius=Math.max(crownRadius,radius*Math.hypot(e[0],e[1],e[2]));}
    }
    return {crownRadius,treeCount:_treeColliders.length,shops:shops.map(s=>({id:s.id,x:s.x,z:s.z,
      minTreeDistance:Math.min(..._treeColliders.map(t=>Math.hypot(Math.max(0,Math.abs(t.x-s.x)-6),Math.max(0,3.5-(t.z-s.z),(t.z-s.z)-12)))),
      approachBlocked:[[-5.7,9.6],[0,11.5],[5.7,9.6]].map(([dx,dz])=>isBlocked(new THREE.Vector3(s.x+dx,0,s.z+dz)))}))};
  },
 door:id=>{const s=shops[id-1];return {angle:s.door.angle,target:s.door.target,player:solidSweepFraction(s.x,s.z+5,0,-3),animal:solidSweepFraction(s.x,s.z+5,0,-3,.55),blocked:isBlocked(playerObj.position),ray:firstObstacleHit(new THREE.Ray(new THREE.Vector3(s.x,s.base+2,s.z+5),new THREE.Vector3(0,0,-1)),2)?.kind||null};},
 advance:(id,n,goal,withAnimal=false)=>{const s=shops[id-1];let overlap=false,visualMismatch=false,minZ=Infinity,maxZ=-Infinity,minAngle=Infinity,maxAngle=-Infinity,maxHeight=0,animalMoved=false,animalOverlap=false,animalEntered=false;
   const b=withAnimal?boars.find(o=>!o.removed&&!o.dead):null,animalStart=b?.mesh.position.clone(),hp=P.hp;
   for(let i=0;i<n;i++){updateShopDoors(.02);updatePlayer(.02);const p=playerObj.position;if(b){b.update(.02,p);const v=b.mesh.position,[ax,az]=doorLocal(s,v.x,v.z);animalMoved ||= horizontalDistanceSq(animalStart,v)>1e-4;const pad=shopAnimalPad(boarSolidExtra(b));animalOverlap ||= insideWall(ax,az,_doorLocalBox,pad);animalEntered ||= withinShop(s,v);}const [x,z]=doorLocal(s,p.x,p.z);overlap ||= insideWall(x,z,_doorLocalBox,.25)||insideWall(...doorLocal(s,p.x,p.z,s.door.angle,-1),_doorLocalBox,.25);s.door.pivot.updateWorldMatrix(true,false);const tip=new THREE.Vector3(SHOP_DOOR_WIDTH,1.5,0).applyMatrix4(s.door.pivot.matrixWorld);const angle=s.door.angle;
     visualMismatch ||= angle!==s.door.pivot.rotation.y||-angle!==s.door.right.rotation.y||Math.abs(tip.x-(s.x-1.55+SHOP_DOOR_WIDTH*Math.cos(angle)))>1e-7||Math.abs(tip.z-(s.z+3.5-SHOP_DOOR_WIDTH*Math.sin(angle)))>1e-7||Math.abs(tip.y-(s.base+1.5))>1e-7;maxHeight=Math.max(maxHeight,p.y-environment.groundHeight(p.x,p.z)-CFG.playerHeight);minZ=Math.min(minZ,p.z-s.z);maxZ=Math.max(maxZ,p.z-s.z);minAngle=Math.min(minAngle,s.door.angle);maxAngle=Math.max(maxAngle,s.door.angle);if(goal&&(goal.sign>0?(goal.axis==="x"?p.x-s.x:p.z-s.z)>=goal.value:(goal.axis==="x"?p.x-s.x:p.z-s.z)<=goal.value))break;}
   updateShopInteraction();return {overlap,visualMismatch,minZ,maxZ,minAngle,maxAngle,maxHeight,animalMoved,animalOverlap,animalEntered,hp,afterHp:P.hp,blocked:s.door.blocked,angle:s.door.angle,target:s.door.target,z:playerObj.position.z-s.z,x:playerObj.position.x-s.x};},
 accessProbe:()=>{
   const out=[],oldInvulnerable=menu.prefs.invulnerable,oldArmor=P.armor;
    for(const s of shops)for(const side of [-1,1]){
      const extra=.75,px=s.x+side*8.75,pz=s.z-8.5;
      const rear=solidSweepFraction(s.x,pz,side*8.75,0,extra);
      const flank=solidSweepFraction(px,pz,0,15.3,extra);
      if(rear!==1||flank!==1)throw Error('Shop pursuit corridor blocked '+JSON.stringify({id:s.id,side,rear,flank}));
    }
   menu.prefs.invulnerable=false;
   for(const s of shops){
    for(const type of ['normal','runner','armored','rabid','boss']){
     for(const angle of [0,Math.PI/2,-Math.PI/2]){
      setShopDoorAngle(s.door,angle);s.door.target=angle;s.door.hp=100;s.door.cooldown=0;
      playerObj.position.set(s.x,playerFloorHeight(s.x,s.z-.4),s.z-.4);P.onGround=true;P.vel.set(0,0,0);P.hp=100;P.armor=0;P.damageGrace=0;
      // Keep the front approach depth and angle matrix; a fixed X may land inside a random scenery collider.
      const boss=type==='boss',extra=boarSolidExtra({isBoss:boss,variant:boss?null:BOAR_VARIANTS[type]});
      const startZ=s.z+(boss?13:10),offset=[.17,-1.7,1.7,-2.5,2.5,-3.3,3.3].find(x=>!isBlocked(new THREE.Vector3(s.x+x,0,startZ),extra));
      if(offset===undefined)throw Error('No legal front access fixture '+JSON.stringify({id:s.id,type,angle,startZ}));
      const b=new Boar(new THREE.Vector3(s.x+offset,0,startZ),1,boss,boss?null:type);
      boars.push(b);b.state=BS.CHASE;b.chargeCooldown=10;
      let entered=false,hit=false,wallOverlap=false,doorOverlap=false,minZ=Infinity;
      const pad=shopAnimalPad(boarSolidExtra(b)),initialBlocked=isBlocked(b.mesh.position,boarSolidExtra(b));
      let blockedDetail=null;
      if(initialBlocked){
       const p=b.mesh.position,extra=boarSolidExtra(b);
       const circles=(items,radius)=>items.map(o=>({x:o.x,z:o.z,distance:Math.hypot(p.x-o.x,p.z-o.z),radius:radius(o)})).filter(o=>o.distance<o.radius);
       blockedDetail={position:p.toArray(),extra,trees:circles(_treeColliders,()=>TREE_MOVEMENT_RADIUS+extra),structures:circles(structureBoxes,o=>o.r+extra),walls:shopWalls.filter(w=>w.walk&&insideWall(p.x,p.z,w.box,pad)).map(w=>({min:w.box.min.toArray(),max:w.box.max.toArray()})),doors:shops.filter(s=>{const [x,z]=doorLocal(s,p.x,p.z);return insideWall(x,z,_doorLocalBox,pad);}).map(s=>s.id)};
      }
      for(let i=0;i<450;i++){
       updateShopDoors(.02);b.update(.02,playerObj.position);
       const p=b.mesh.position,[x,z]=doorLocal(s,p.x,p.z);
       minZ=Math.min(minZ,p.z-s.z);entered ||= withinShop(s,p);
       wallOverlap ||= shopWalls.some(w=>w.walk&&insideWall(p.x,p.z,w.box,pad-1e-5));
       doorOverlap ||= insideWall(x,z,_doorLocalBox,pad-1e-5)||insideWall(...doorLocal(s,p.x,p.z,s.door.angle,-1),_doorLocalBox,pad-1e-5);
       if(P.hp<100){hit=true;break;}
        if(!angle&&s.door.hp<100)break;
      }
      out.push({id:s.id,type,angle,entered,hit,wallOverlap,doorOverlap,doorHp:s.door.hp,minZ,initialBlocked,initialOffset:offset,...(blockedDetail?{blockedDetail}:{})});
      b.removed=true;scene.remove(b.mesh);boars=boars.filter(o=>o!==b);_boarMeshes=_boarMeshes.filter(o=>o.userData.boar!==b);
     }
    }
    for(const angle of [0,Math.PI/2])for(const side of ['left','right','rear']){
      setShopDoorAngle(s.door,angle);s.door.target=angle;s.door.hp=100;s.door.cooldown=0;
      playerObj.position.set(s.x,playerFloorHeight(s.x,s.z-.4),s.z-.4);P.onGround=true;P.vel.set(0,0,0);P.hp=100;P.armor=0;P.damageGrace=0;
      const candidates=[8.75,9,9.3,9.6].flatMap(d=>[0,-.7,.7].map(o=>side==='rear'?[o,-d]:[side==='left'?-d:d,o]));
      const initial=candidates.find(([x,z])=>!isBlocked(new THREE.Vector3(s.x+x,0,s.z+z),.55));
      if(!initial)throw Error('No legal approach fixture '+s.id+' '+side);
      const b=new Boar(new THREE.Vector3(s.x+initial[0],0,s.z+initial[1]),1,false,'normal');boars.push(b);b.state=BS.CHASE;b.chargeCooldown=20;
      const pad=shopAnimalPad(boarSolidExtra(b));let entered=false,hit=false,wallOverlap=false,doorOverlap=false;
      for(let i=0;i<1000;i++){
        updateShopDoors(.02);b.update(.02,playerObj.position);
        const p=b.mesh.position,[x,z]=doorLocal(s,p.x,p.z);
        entered ||= withinShop(s,p);
        wallOverlap ||= shopWalls.some(w=>w.walk&&insideWall(p.x,p.z,w.box,pad-1e-5));
        doorOverlap ||= insideWall(x,z,_doorLocalBox,pad-1e-5)||insideWall(...doorLocal(s,p.x,p.z,s.door.angle,-1),_doorLocalBox,pad-1e-5);
        if(P.hp<100){hit=true;break;}
        if(!angle&&s.door.hp<100)break;
      }
      out.push({id:s.id,type:'normal',side,angle,initial,entered,hit,wallOverlap,doorOverlap,doorHp:s.door.hp,initialBlocked:false,end:[b.mesh.position.x-s.x,b.mesh.position.z-s.z]});
      b.removed=true;scene.remove(b.mesh);boars=boars.filter(o=>o!==b);_boarMeshes=_boarMeshes.filter(o=>o.userData.boar!==b);
    }
    s.door.hp=100;s.door.cooldown=0;
    for(let i=0;i<20;i++)updateShopDoors(.02);
    setShopDoorAngle(s.door,Math.PI/2);s.door.target=0;
    playerObj.position.set(s.x,playerFloorHeight(s.x,s.z),s.z);P.hp=100;P.vel.set(0,0,0);
    const b=new Boar(new THREE.Vector3(s.x+.17,0,s.z+3.5),1,false,'normal');boars.push(b);
    let overlap=false;const pad=shopAnimalPad(boarSolidExtra(b));
    for(let i=0;i<100;i++){updateShopDoors(.02);const [x,z]=doorLocal(s,b.mesh.position.x,b.mesh.position.z);overlap ||= insideWall(x,z,_doorLocalBox,pad-1e-5);}
    out.push({id:s.id,doorSafety:true,overlap,angle:s.door.angle,target:s.door.target});
    b.removed=true;scene.remove(b.mesh);boars=boars.filter(o=>o!==b);_boarMeshes=_boarMeshes.filter(o=>o.userData.boar!==b);
    setShopDoorAngle(s.door,0);s.door.target=0;
   }
   menu.prefs.invulnerable=oldInvulnerable;P.armor=oldArmor;P.hp=50;P.damageGrace=0;P.vel.set(0,0,0);return out;
 },
 windowProbe:()=>shops.map(s=>{
   const panes=s.mesh.children.filter(m=>m.name==='shop-window-glass');
   s.mesh.updateWorldMatrix(true,true);
   const views=panes.map(m=>{
    const start=new THREE.Vector3(s.x+m.position.x+m.scale.x*.24,s.base+m.position.y+m.scale.y*.23,s.z+6);
    const ray=new THREE.Raycaster(start,new THREE.Vector3(0,0,-1),0,16);
    const hits=ray.intersectObject(s.mesh,true);
    const opaque=hits.find(v=>!v.object.material?.transparent),glass=hits.find(v=>v.object===m);
    return {transparent:m.material.transparent,opacity:m.material.opacity,depthWrite:m.material.depthWrite,glass:glass?.distance??null,opaque:opaque?.distance??null,blocked:firstObstacleHit(ray.ray,4)?.kind,walk:solidSweepFraction(start.x,start.z,0,-4),animal:solidSweepFraction(start.x,start.z,0,-4,.55)};
   });
   return {id:s.id,views};
 }),
 windowView:(id,side,quality)=>{
   const s=shops[id-1],m=s.mesh.children.filter(m=>m.name==='shop-window-glass')[side];
   const x=s.x+m.position.x+m.scale.x*.15,z=s.z+5.25;
   playerObj.position.set(x,playerFloorHeight(x,z),z);playerObj.rotation.y=0;camera.rotation.x=Math.atan2(s.base+m.position.y-playerObj.position.y,z-s.z-3.5);
   P.onGround=true;P.vel.set(0,0,0);setQuality(quality);updateShopVisuals();
   return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 },
 doorView:(id,mode)=>{const s=shops[id-1],inside=mode==='inside',x=s.x,z=s.z+(inside?1.2:mode==='closed'?8:7.3);playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);playerObj.rotation.y=inside?Math.PI:0;camera.rotation.x=mode==='closed'?.10:.04;P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();},
 deployFixture:()=>{for(const type of ['trap','mine'])if(!P.weapons.some(w=>w.type===type))addWeapon(type);return P.weapons.map(w=>w.type);},
 deployState:()=>({type:P.weapons[P.curWeapon].type,ammo:P.weapons[P.curWeapon].curAmmo,reserve:P.weapons[P.curWeapon].totalAmmo,trap:countDeployables('trap'),mine:countDeployables('mine')}),
 deployFacingOut:id=>{const s=shops[id-1];playerObj.position.set(s.x,environment.groundHeight(s.x,s.z+2.65)+CFG.playerHeight,s.z+2.65);playerObj.rotation.y=Math.PI;camera.rotation.x=0;P.onGround=true;P.vel.set(0,0,0);},
 doorReminder:id=>{
   const s=shops[id-1],initial=window.__shopQA.door(id);
   const p=playerObj.position,before=p.clone(),d=s.door,old=audio.warnDoor;
   const messages=[];
   audio.warnDoor=()=>messages.push(document.getElementById('msg').textContent);
   const move=(z,dt=.02)=>{p.set(s.x,s.base+CFG.playerHeight,s.z+z);updateShopkeepers(.02,dt);};
   try{
     move(5);move(2.7);move(3.1,3);move(.75,3.99);
     const early=messages.length;
     move(.75,.01);const first=messages.length;
     move(.75,10);move(4.5);move(2.6);move(2.6,6.99);move(5);
     move(2.6);move(2.6,.02);const reentry=messages.length;
     move(2.6,6.98);const returned=messages.length;
     move(4.5);move(2.6);move(2.6,6.99);
     d.target=0;setShopDoorAngle(d,0);move(2.6,8);move(5);
     const closed=messages.length;
     setShopDoorAngle(d,Math.PI/2);move(2.6);move(2.6,8);
     const closing=messages.length;
     d.target=Math.PI/2;move(2.6);move(5);
     return {initial,early,first,reentry,returned,closed,closing,messages};
   }finally{
     audio.warnDoor=old;d.target=initial.target;setShopDoorAngle(d,initial.angle);
     p.copy(before);updateShopkeepers(.02);
   }
 },
 shopGuideView:()=>{
    const s=shops[0],p=playerObj.position;
    window.__shopQA.doorLocale(false);
    p.set(s.x,s.base+CFG.playerHeight,s.z+5);updateShopkeepers(.02);
    p.set(s.x,s.base+CFG.playerHeight,s.z+2.6);updateShopkeepers(.02);
    playerObj.rotation.y=0;camera.rotation.x=0;P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();sceneDirty=true;
  },
  shopGuideProbe:()=>{
    const s=shops[0],p=playerObj.position,before=p.clone(),lang=menu.prefs.language,reload=menu.prefs.keys.reload,paused=gamePaused;
    const read=()=>{updateShopInteraction();const el=document.getElementById("shop-guide");return {hidden:el.hidden,text:el.textContent,remaining:shopGuide.remaining};};
    const move=(z,elapsed=.02)=>{p.set(s.x,s.base+CFG.playerHeight,s.z+z);updateShopkeepers(.02,elapsed);return read();};
    try{
      window.__shopQA.doorLocale(false);const outside=move(5),entry=move(2.6),early=move(2.6,5.99);
      gamePaused=true;const pause=read();gamePaused=false;const resume=read();
      const expired=move(2.6,.01),stay=move(2.6,2),exit=move(5),again=move(2.6);
      window.__shopQA.doorLocale(true);const remap=read();menu.prefs.keys.reload="KeyR";const english=read();
      const left=move(5);return {outside,entry,early,pause,resume,expired,stay,exit,again,remap,english,left};
    }finally{gamePaused=paused;menu.prefs.keys.reload=reload;menu.prefs.language=lang;applyGameLanguage(lang);p.copy(before);updateShopkeepers(.02);updateShopInteraction();}
  },
  resetDoors:()=>{for(const s of shops){s.door.target=0;setShopDoorAngle(s.door,0);s.door.blocked=false;}},
 doorLocale:(en)=>{menu.prefs.keys.reload=en?'KeyE':'KeyR';menu.prefs.language=en?'en':'ru';applyGameLanguage(menu.prefs.language);updateShopInteraction();},
 reduced:value=>{menu.prefs.reduced=value;},
 safety:id=>{const s=shops[id-1],hp=P.hp;P.damageGrace=0;playerTakeDmg(10,new THREE.Vector3(s.x,s.base,s.z-5),true);return {hp:P.hp,originalHp:hp};},
 fireInputFixture:id=>{
    const s=shops[id-1],w=P.weapons[0];switchWeapon(0);
    setShopDoorAngle(s.door,0);s.door.target=0;
    playerObj.position.set(s.x,playerFloorHeight(s.x,s.z+2.35),s.z+2.35);P.vel.set(0,0,0);P.onGround=true;
    const b=new Boar(new THREE.Vector3(s.x,0,s.z-.15),1,false,'normal');boars.push(b);
    b.stunTimer=100;b.mesh.rotation.y=0;b.syncGroundSupport();b.mesh.updateMatrixWorld(true);
    camera.position.set(0,0,0);
    const target=b.mesh.children.find(o=>o.userData.hitZone==='body').getWorldPosition(new THREE.Vector3());
    const d=target.sub(playerObj.position);playerObj.rotation.y=Math.atan2(-d.x,-d.z);camera.rotation.x=Math.atan2(d.y,Math.hypot(d.x,d.z));
    playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
    w.curAmmo=w.baseMag;w.reloading=false;w.lastShot=-1e9;
    window.__shopQA.fireBoar=b;
    return window.__shopQA.fireInputState();
 },
 fireInputState:()=>{playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);const rc=new THREE.Raycaster();rc.setFromCamera(_screenCenter,camera);const trace=traceShot(rc,130);return {hp:window.__shopQA.fireBoar?.hp,ammo:P.weapons[0].curAmmo,shots:P.shotCount,shop:shopOpen,paused:gamePaused,locked:document.pointerLockElement===renderer.domElement,yaw:playerObj.rotation.y,pitch:camera.rotation.x,trace:trace.first.type};},
 fireInputCleanup:()=>{const b=window.__shopQA.fireBoar;if(b){b.removed=true;scene.remove(b.mesh);boars=boars.filter(o=>o!==b);_boarMeshes=_boarMeshes.filter(o=>o.userData.boar!==b);window.__shopQA.fireBoar=null;}},
 indoorFire:()=>{
    const out=[];P.xpToNext=1e9;
    const w=P.weapons[0];switchWeapon(0);setAimState(true);
    for(const s of shops){
      for(const mode of ['inside','closed','glass','open','trade']){
        const glass=mode==='glass',inside=mode==='inside'||mode==='trade',x=s.x+(glass?2.86:0);
        setShopDoorAngle(s.door,mode==='open'?Math.PI/2:0);s.door.target=s.door.angle;
        playerObj.position.set(x,playerFloorHeight(x,s.z+2.35),s.z+2.35);P.vel.set(0,0,0);P.onGround=true;
        const b=new Boar(new THREE.Vector3(x,0,s.z+(inside?-.15:5.2)),1,false,'normal');boars.push(b);
        b.mesh.rotation.y=inside?0:Math.PI;b.syncGroundSupport();b.mesh.updateMatrixWorld(true);
        const body=b.mesh.children.find(o=>o.userData.hitZone==='body');
        const target=body.getWorldPosition(new THREE.Vector3());
        const aim=()=>{const d=target.clone().sub(playerObj.position);playerObj.rotation.y=Math.atan2(-d.x,-d.z);camera.rotation.x=Math.atan2(d.y,Math.hypot(d.x,d.z));playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);};
        aim();const rc=new THREE.Raycaster();rc.setFromCamera(_screenCenter,camera);
        const trace=traceShot(rc,130),before={hp:b.hp,ammo:w.baseMag,kills:P.kills,cash:P.cash,trophies:P.trophies.normal||0,shots:P.shotCount};
        w.curAmmo=w.baseMag;w.reloading=false;w.lastShot=-1e9;
        if(mode==='trade'){gamePaused=true;shopOpen=true;}
        shootOnce=true;shoot();advancePellets(.1);
        if(mode==='trade'){gamePaused=false;shopOpen=false;}
        const after={hp:b.hp,ammo:w.curAmmo,shots:P.shotCount};
        if(mode==='inside'){
          for(let i=0;i<30&&!b.dead;i++){
            // Keep the fixture stationary and skip waiting for the real cooldown.
            if(w.curAmmo<=0){w.curAmmo=w.baseMag;w.reloading=false;}
            w.lastShot=-1e9;aim();shootOnce=true;shoot();advancePellets(.1);
          }
        }
        out.push({id:s.id,mode,insideFootprint:shopFootprint(playerObj.position.x,playerObj.position.z),trace:trace.first.type,obstacle:trace.obstacle?.shopSolid||false,before,after,dead:b.dead,kills:P.kills,cash:P.cash,trophies:P.trophies.normal||0});
        b.removed=true;scene.remove(b.mesh);boars=boars.filter(o=>o!==b);_boarMeshes=_boarMeshes.filter(o=>o.userData.boar!==b);
        setShopDoorAngle(s.door,0);s.door.target=0;
      }
    }
    setAimState(false);return out;
  },
 position:()=>({x:playerObj.position.x,y:playerObj.position.y,z:playerObj.position.z,yaw:playerObj.rotation.y,pitch:camera.rotation.x}),
 art:()=>shops.map(s=>{const stock=[],displays=[];let batches=0;s.mesh.traverse(o=>{if(o.name.startsWith('shop-stock-'))stock.push(o.name);if(o.name.startsWith('shop-display-'))displays.push(o.name);if(o.isMesh&&o.name.startsWith('arsenal-'))batches++;});return {stock,displays,batches};}),
 walls:()=>shops.map(s=>({door:solidSweepFraction(s.x,s.z+5,0,-3),back:solidSweepFraction(s.x,s.z-8.5,0,4),side:solidSweepFraction(s.x+9,s.z,-4,0),around:[solidSweepFraction(s.x,s.z-8.5,8.75,0),solidSweepFraction(s.x+8.75,s.z-8.5,0,15.3),solidSweepFraction(s.x+8.75,s.z+6.8,-8.75,0)],ray:firstObstacleHit(new THREE.Ray(new THREE.Vector3(s.x,s.base+2,s.z-8.5),new THREE.Vector3(0,0,1)),4)?.kind})),
 gps:()=>({visible:gpsVisual.visible,amount:gpsAmount,requested:gpsRequested,weapon:P.weapons[P.curWeapon].model.visible,ammo:P.weapons[P.curWeapon].curAmmo,reloading:P.weapons[P.curWeapon].reloading,screen:gpsVisual.userData.navigation,revision:gpsVisual.userData.screenRevision,quality:SETTINGS.quality,hand:!!gpsVisual.getObjectByName('hand-left'),sleeve:!!gpsVisual.getObjectByName('sleeve-left')}),
 turn:angle=>{playerObj.rotation.y=angle;updateNavigator();},
 gpsExtra:()=>{P.hp=100;addWeapon('smg');menu.prefs.reduced=true;menu.prefs.language='en';applyGameLanguage('en');setQuality('medium');},
 gpsLow:()=>{setQuality('low');menu.prefs.reduced=false;menu.prefs.language='ru';applyGameLanguage('ru');},
 nav:()=>{updateNavigator();return {target:Number(document.getElementById('navigator').dataset.target),distance:document.getElementById('nav-distance').textContent,arrow:document.getElementById('nav-arrow').style.transform};},
 navFallback:()=>{const previous=navigatorTarget;try{navigatorTarget=999;updateNavigator();return Number(document.getElementById('navigator').dataset.target);}finally{navigatorTarget=previous;updateNavigator();}},
 kill:()=>{const b=new Boar(new THREE.Vector3(30,0,30),1,false,'normal');boars.push(b);b.takeDmg(b.hp,null);b.takeDmg(999999,null);},
 credit:()=>{for(let i=0;i<3;i++)registerKill({variant:ForestHunter.ai.BOAR_VARIANTS.normal,variantKey:'normal'});},
 snapshot:()=>({cash:P.cash,hp:P.hp,kills:P.kills,pickups:pickups.length,weapons:P.weapons.map(w=>w.type),reserve:P.weapons[0].totalAmmo,paused:gamePaused,shop:shopOpen,active:activeShop?.id||0,x:playerObj.position.x,z:playerObj.position.z,blocked:isBlocked(playerObj.position)}),
 keeperView:(id,offset=0,depth=-3.43)=>{const s=shops[id-1],m=s.keeper,x=s.x+offset,z=s.z+depth;playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);const target=new THREE.Vector3(s.x,s.base+m.root.position.y+1.55,s.z+m.root.position.z),d=target.sub(playerObj.position);playerObj.rotation.y=Math.atan2(-d.x,-d.z);camera.rotation.x=Math.atan2(d.y,Math.hypot(d.x,d.z));P.onGround=true;P.vel.set(0,0,0);updateShopInteraction();},
 keeperClearance:(id)=>{const s=shops[id-1],m=s.keeper;let counterVertices=0,wallVertices=0,support=0,vertices=0;const v=new THREE.Vector3();m.root.updateWorldMatrix(true,true);
  m.root.traverse(o=>{if(!o.isMesh)return;const attr=o.geometry.attributes.position;for(let i=0;i<attr.count;i++){v.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld);vertices++;const x=v.x-s.x,y=v.y-s.base,z=v.z-s.z;
   if(z< -6.17)wallVertices++;
   if(Math.abs(x)<2.793&&z> -5.286+1e-4&&z< -4.274&&y<s.counterTop-1e-4&&y>s.counterTop-.14)counterVertices++;
   if(Math.abs(x)<2.67&&z> -5.189+1e-4&&z< -4.371&&y<s.counterTop-.14&&y>.05)counterVertices++;
   if(o.name==='keeper-legs'&&attr.getY(i)<1e-5)support=Math.max(support,Math.abs(v.y-(environment.groundHeight(v.x,v.z)+.025)));
  }});return {counterVertices,wallVertices,support,vertices};},
 keeperQualityState:()=>({quality:SETTINGS.quality,ratio:renderer.getPixelRatio(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,count:shops.length}),
 keeperCount:()=>{let roots=0;scene.traverse(o=>{if(/^shopkeeper-(armorer|supplier|ranger)$/.test(o.name))roots++;});return {roots,shops:shops.length,unique:new Set(shops.map(s=>s.keeper.root)).size};},
 keeperQuality:value=>setQuality(value),
 keeperTick:(n,dt=.02)=>{for(let i=0;i<n;i++)if(gameStarted&&!gamePaused&&!gameOver)updateShopkeepers(dt);},
 keepers:()=>shops.map(s=>{const m=s.keeper;m.root.updateWorldMatrix(true,true);const tip=new THREE.Vector3(0,.15,.09).applyMatrix4(m.head.matrixWorld),hand=new THREE.Vector3(0,-.32,.01).applyMatrix4(m.arms[1].lower.matrixWorld),box=new THREE.Box3().setFromObject(m.root);
   let triangles=0,meshes=0;m.root.traverse(o=>{if(o.isMesh){meshes++;triangles+=o.geometry.index.count/3;}});
   const joints=[m.torso,m.head,...m.arms.flatMap(a=>[a.upper,a.lower])];const localCorrect=joints.every(o=>{const e=new THREE.Matrix4().compose(o.position,o.quaternion,o.scale);return o.matrix.elements.every((v,i)=>Math.abs(v-e.elements[i])<1e-8);});
   return {id:s.id,name:m.root.name,mode:m.mode,time:m.time,updates:m.updates,attention:m.attention,look:m.look,tip:tip.toArray(),hand:hand.toArray(),localCorrect,meshes,triangles,feet:box.min.y-(environment.groundHeight(s.x,s.z+m.root.position.z)+.025),bounds:[box.min.x-s.x,box.max.x-s.x,box.min.z-s.z,box.max.z-s.z],counterHeight:s.counterTop-m.root.position.y,bodyCollision:solidSweepFraction(s.x+.9,s.z+m.root.position.z,-1.8,0),hint:document.getElementById('shop-interact').textContent};
 }),
 architecture:(sample=false)=>shops.map(s=>{
   const g=s.mesh;g.updateWorldMatrix(true,true);
   const roof=g.children.find(o=>o.name.startsWith('shop-roof-'));
   const rb=new THREE.Box3().setFromObject(roof),kb=new THREE.Box3().setFromObject(s.keeper.root);
   const display=g.children.filter(o=>o.name.startsWith('shop-display-')).map(o=>{
     const b=new THREE.Box3().setFromObject(o);
     return {name:o.name,key:o.userData.catalogKey||null,known:!o.userData.catalogKey||Object.hasOwn(s.inventory.stock,o.userData.catalogKey),intersectsKeeper:b.intersectsBox(kb),bounds:[b.min.x-s.x,b.max.x-s.x,b.min.y-s.base,b.max.y-s.base,b.min.z-s.z,b.max.z-s.z]};
   });
   const signs=g.userData.shopSigns.map(a=>{let hash=2166136261;const pixels=a.canvas.getContext('2d').getImageData(20,25,728,65).data;for(let i=0;i<pixels.length;i+=4)hash=Math.imul(hash^pixels[i],16777619);return {name:a.mesh.name,mesh:a.mesh.uuid,texture:a.texture.uuid,revision:a.revision,language:a.language,heading:a.heading,hash:hash>>>0,...(sample?{pixels:Array.from(pixels.filter((v,i)=>i%4===0))}:{})};});
   return {id:s.id,profile:g.userData.shopProfile,roof:roof.name,roofSize:rb.getSize(new THREE.Vector3()).toArray(),roofParts:roof.children.length,display,signs,detail:g.userData.detailBatches.length,detailVisible:g.userData.detailBatches.every(b=>b.visible),detailHidden:g.userData.detailBatches.every(b=>!b.visible),aisle:[solidSweepFraction(s.x,s.z+2.5,0,-3.8),solidSweepFraction(s.x,s.z,2.1,0),solidSweepFraction(s.x,s.z,-2.1,0)],shelfBlocked:solidSweepFraction(s.x,s.z,4,0)<1,stock:s.inventory.stock};
 }),
 renderIntegrity:()=>({
   msaa:renderer.getContext().getContextAttributes().antialias,
   glSamples:renderer.getContext().getParameter(renderer.getContext().SAMPLES),
   gpu:(()=>{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);})(),
   post:environment.volumetric().snapshot(),
   shops:shops.map(s=>{
     const boards=s.sightBlockers.filter(b=>{const v=b.getSize(new THREE.Vector3());return Math.abs(v.x-.82)<.001&&Math.abs(v.y-1.66)<.001&&Math.abs(v.z-.055)<.001;});
     const textures=[...s.mesh.userData.shopStockLabels.values()].map(e=>[e.texture.image.width,e.texture.image.height,e.texture.minFilter===THREE.LinearMipmapLinearFilter,e.texture.anisotropy]);
     const packages=s.mesh.children.filter(m=>m.userData.shopPackage);
     return {id:s.id,boards:boards.map(b=>b.getSize(new THREE.Vector3()).toArray()),textures,packageCount:packages.length,packageSolids:packages.every(m=>m.children.some(o=>o.name==='arsenal-'+m.userData.catalogKey&&o.children.some(p=>p.isMesh&&p.geometry.index.count>30))),aisle:solidSweepFraction(s.x,s.z+2.5,0,-3.8),shelfBlocked:solidSweepFraction(s.x,s.z,4,0)<1};
   })
 }),
 renderView:(id,offset,side)=>{
   const s=shops[id-1],x=s.x+offset,z=s.z+.3;
   playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
   const target=new THREE.Vector3(s.x+side*2.35,s.base+1.65,s.z-1.6),d=target.sub(playerObj.position);
   playerObj.rotation.y=Math.atan2(-d.x,-d.z);camera.rotation.x=Math.atan2(d.y,Math.hypot(d.x,d.z));P.onGround=true;P.vel.set(0,0,0);updateShopVisuals();sceneDirty=true;
 },
 archView:(id,mode)=>{
   const s=shops[id-1],inside=mode==='interior',x=s.x+(inside?0:5.7),z=s.z+(inside?2.45:9.6);
   playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
   const target=new THREE.Vector3(s.x,s.base+(inside?1.95:3.0),s.z+(inside?-1.45:0)),d=target.sub(playerObj.position);
   playerObj.rotation.y=Math.atan2(-d.x,-d.z);camera.rotation.x=Math.atan2(d.y,Math.hypot(d.x,d.z));P.onGround=true;P.vel.set(0,0,0);
   updateShopVisuals();updateShopInteraction();sceneDirty=true;
 },
 archFar:id=>{const s=shops[id-1];playerObj.position.set(s.x+110,s.base+CFG.playerHeight,s.z);updateShopVisuals();},
 archQuality:q=>{setQuality(q,true);updateShopVisuals();},
 archLight:()=>({visible:shopInteriorLight.visible,site:shopLightSite?.id||0,pos:shopInteriorLight.position.toArray(),actual:new THREE.Vector3().setFromMatrixPosition(shopInteriorLight.matrix).toArray()}),
 restartFixture:()=>{const s=shops[0];s.door.target=0;setShopDoorAngle(s.door,0);ForestHunter.assets.shopkeeperTrade(s.keeper,true,false);P.cash=321;P.trophies.normal=2;P.shopReputation=12;s.inventory.stock['ammo:pistol']=0;updateShopStockLabels(s);},
 restartState:()=>({started:gameStarted,over:gameOver,shopOpen,active:activeShop?.id||0,cash:P.cash,hp:P.hp,doors:shops.map(s=>({angle:s.door.angle,target:s.door.target,blocked:s.door.blocked})),keepers:shops.map(s=>({mode:s.keeper.mode,name:s.keeper.root.name}))}),
 restartDeath:()=>{P.damageGrace=0;playerTakeDmg(P.hp+1,playerObj.position.clone());const over=gameOver,hp=P.hp;for(let i=0;i<130&&deathCinematic;i++)updateDeathCinematic(.02);return {over,hp,cinematic:!!deathCinematic};},
 collisionProbe:()=>{
  const results=[];
  for(const s of shops){
    const place=(x,z)=>{playerObj.position.set(s.x+x,playerFloorHeight(s.x+x,s.z+z),s.z+z);P.onGround=true;P.vel.set(0,0,0);};
    const walls=[];
    for(const angle of [0,Math.PI/2,-Math.PI/2]){
      setShopDoorAngle(s.door,angle);s.door.target=angle;
      for(const type of ['normal','runner','armored','rabid','boss']){
        const b=new Boar(new THREE.Vector3(s.x,0,s.z+11),1,type==='boss',type==='boss'?null:type);
        boars.push(b);
        const pad=shopAnimalPad(boarSolidExtra(b)),mesh=b.mesh;
        for(const [x,z] of [[0,13],[0,-13],[13,0],[-13,0],[13,13]]){
          mesh.position.set(s.x+x,0,s.z+z);b.syncGroundSupport();place(0,1.2);
          if(shopWalls.some(w=>w.walk&&insideWall(mesh.position.x,mesh.position.z,w.box,pad)))throw Error('Invalid wall sample');
          for(let i=0;i<80;i++){
            const d=new THREE.Vector3(s.x-mesh.position.x,0,s.z-mesh.position.z);
            moveBoarSafely(b,d,.23,null,playerObj.position);
            if(shopWalls.some(w=>w.walk&&insideWall(mesh.position.x,mesh.position.z,w.box,pad-1e-5)))throw Error('Animal entered a wall: '+type);
            for(const side of [-1,1])if(insideWall(...doorLocal(s,mesh.position.x,mesh.position.z,angle,side),_doorLocalBox,pad-1e-5))throw Error('Animal crossed a door: '+type);
             if(angle===0&&withinShop(s,mesh.position))throw Error('Animal penetrated closed shop: '+s.id+' '+type+' '+angle);
          }
          walls.push({angle,type,x,z});
        }
        b.removed=true;scene.remove(mesh);boars=boars.filter(o=>o!==b);_boarMeshes=_boarMeshes.filter(o=>o.userData.boar!==b);
      }
    }
    const sweep=(x,z,dx,dz)=>solidSweepFraction(s.x+x,s.z+z,dx,dz);
    setShopDoorAngle(s.door,0);s.door.target=0;
    const blocks=[sweep(0,1,0,6),sweep(0,1,0,-6),sweep(0,0,6,0),sweep(0,0,-6,0)];
    setShopDoorAngle(s.door,Math.PI/2);s.door.target=Math.PI/2;
    const entrance=sweep(0,5,0,-4),exit=sweep(0,1,0,4);
    place(0,0);const floor=playerFloorHeight(playerObj.position.x,playerObj.position.z);
    const roof=playerShopCeiling(playerObj.position);P.vel.y=17;P.onGround=false;let maxY=-Infinity;
    for(let i=0;i<100;i++){updatePlayer(.02);maxY=Math.max(maxY,playerObj.position.y);}
    const landed=playerObj.position.y,grounded=P.onGround;
    const knockStart=playerObj.position.clone();playerKnockback(new THREE.Vector3(s.x-2,knockStart.y,s.z),12,10);
    for(let i=0;i<24;i++)updatePlayer(1/60);
    const knockX=playerObj.position.x-s.x;
    results.push({id:s.id,animalCases:walls.length,blocks,entrance,exit,floor,roof,maxY,landed,grounded,knockX});
    place(0,1);
  }
  return results;
 },
 viewClearanceProbe:()=>{
  const results=[];
  for(const type of Object.keys(WDEFS))if(!P.weapons.some(w=>w.type===type))addWeapon(type);
  const cases=[
    ['register',1.54,-3.99,0,-.55],['counter',0,-3.99,0,-.35],
    ['right-shelf',5.65,-1.05,-Math.PI/2,.60],['left-shelf',-5.65,-1.05,Math.PI/2,-.20],
    ['wall',4.4,3.01,Math.PI,.2],['ceiling',0,0,0,1.2],['center',0,1.0,0,0],
    ['door',0,2.95,Math.PI,0]
  ];
  for(const s of shops){
    setShopDoorAngle(s.door,0);s.door.target=0;
    for(const [name,x,z,yaw,pitch] of cases){
      playerObj.position.set(s.x+x,playerFloorHeight(s.x+x,s.z+z),s.z+z);
      if(name==='ceiling')playerObj.position.y=playerShopCeiling(playerObj.position)-.015;
      playerObj.rotation.y=yaw;camera.rotation.x=pitch;camera.position.set(0,0,0);
      for(let i=0;i<P.weapons.length;i++){
        switchWeapon(i);const w=P.weapons[i];
        for(const aim of [false,true]){
          setAimState(aim);updateViewMotion(.1);updateViewMotion(.1);
          const root=w.model,obstacles=shopViewObstacles(nearbyViewShops()),before=shopViewPoseClear(root,obstacles);
          const pos=root.position.clone(),q=root.quaternion.clone(),vis=root.visible;
          const state=withShopViewClearance(()=>({visible:root.visible,clear:!root.visible||shopViewPoseClear(root,obstacles),
            shifted:root.position.distanceTo(pos)>1e-8||root.quaternion.angleTo(q)>1e-6}));
          const restored=pos.equals(root.position)&&q.equals(root.quaternion)&&vis===root.visible;
          results.push({id:s.id,name,type:w.type,aim,before,restored,...state});
        }
      }
      setAimState(false);menu.prefs.reduced=true;gpsRequested=true;updateGpsPose(0);
      const root=gpsVisual,obstacles=shopViewObstacles(nearbyViewShops()),before=shopViewPoseClear(root,obstacles);
      const pos=root.position.clone(),q=root.quaternion.clone(),vis=root.visible;
      const state=withShopViewClearance(()=>({visible:root.visible,clear:!root.visible||shopViewPoseClear(root,obstacles),
        shifted:root.position.distanceTo(pos)>1e-8||root.quaternion.angleTo(q)>1e-6}));
      results.push({id:s.id,name,type:'gps',aim:false,before,restored:pos.equals(root.position)&&q.equals(root.quaternion)&&vis===root.visible,...state});
      stowGps(true);menu.prefs.reduced=false;
    }
  }
  switchWeapon(0);setAimState(false);return results;
 },
 viewClearanceShot:(name,id=1)=>{
  const s=shops[id-1];switchWeapon(0);setAimState(false);setQuality('low');
  const [x,z,yaw,pitch]=name==='register'?[1.54,-3.99,0,-.55]:name==='shelf'?[5.65,-1.05,-Math.PI/2,.60]:[0,1,0,0];
  playerObj.position.set(s.x+x,playerFloorHeight(s.x+x,s.z+z),s.z+z);playerObj.rotation.y=yaw;camera.rotation.x=pitch;
  P.onGround=true;P.vel.set(0,0,0);updateViewMotion(.1);sceneDirty=true;
 },
 products:()=>shops.map(s=>({id:s.id,keys:[...new Set(s.productSight.map(p=>p.key))].sort(),catalog:Object.keys(s.inventory.stock).filter(key=>!key.startsWith('gear:')).sort(),labels:[...s.mesh.userData.shopStockLabels.values()].map(l=>({key:l.key,count:l.count,price:l.price,language:l.language,revision:l.revision,texture:l.texture.uuid})).sort((a,b)=>a.key.localeCompare(b.key)),stock:{...s.inventory.stock},capacity:{...s.inventory.capacity},batches:s.mesh.children.find(o=>o.name==='arsenal-joinery').children.length})),
 tour:()=>{
   const s=shops[0],p=playerObj.position,visited=[],origin=[p.x,p.z];
   const input=type=>document.dispatchEvent(new KeyboardEvent(type,{code:'KeyW',bubbles:true,cancelable:true}));
   function face(x,y,z){
     const dx=s.x+x-p.x,dz=s.z+z-p.z;
     playerObj.rotation.y=Math.atan2(-dx,-dz);camera.position.set(0,0,0);
     camera.rotation.x=Math.atan2(y-p.y,Math.hypot(dx,dz));playerObj.updateMatrixWorld(true);
   }
   function walk(x,z){
     face(x,p.y,z);input('keydown');
     try{
       for(let i=0;i<500;i++){
         const left=Math.hypot(p.x-s.x-x,p.z-s.z-z);
         if(left<.01)return;
         updatePlayer(Math.min(.02,left/playerMoveSpeed(P,CFG,false)));
         if(isBlocked(p))throw Error('Blocked at '+[p.x,p.z-s.z]);
       }
       throw Error('Unreachable waypoint '+[x,z]+' from '+[p.x,p.z-s.z]);
     }finally{input('keyup');}
   }
   const center=new THREE.Vector3();
   function row(side,wall){
     const x=side*(wall?4.75:1.50);
     walk(x,1.14);
     const items=[...s.mesh.userData.shopStockLabels].filter(([,l])=>Math.sign(l.root.position.x)===side&&(Math.abs(l.root.position.x)>5)===wall);
     for(const [key,l] of items){
       walk(x,l.root.position.z);
       for(const object of [l.root,l.tag]){
         new THREE.Box3().setFromObject(object).getCenter(center);
         face(center.x-s.x,center.y,center.z-s.z);
         const hit=shopInteraction();
         if(hit?.key!==key)throw Error('Walked to '+object.name+', got '+(hit?.key||hit?.kind));
       }
       visited.push(key);
     }
     walk(x,1.14);walk(0,1.14);
   }
   walk(0,1.14);row(-1,true);row(-1,false);row(1,false);row(1,true);
   walk(0,-3.36);face(0,s.base+1.6,-5.58);
   const atCounter=shopInteraction()?.kind==='counter';
   walk(0,6.35);updateShopInteraction();
   return {origin,visited,atCounter,outside:!insideShop()};
 },
 reachable:()=>{
   const s=shops[0],grid=.25,p=new THREE.Vector3(),queue=[[0,24]],seen=new Set(['0:24']);
   setShopDoorAngle(s.door,Math.PI/2);s.door.target=Math.PI/2;
   for(let i=0;i<queue.length;i++){
     const [a,b]=queue[i];
     for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]){
       const x=a+u,z=b+v,k=x+':'+z;
       if(seen.has(k)||Math.abs(x)>32||z< -29||z>25)continue;
       p.set(s.x+x*grid,s.base+CFG.playerHeight,s.z+z*grid);
       if(isBlocked(p)||solidSweepFraction(s.x+a*grid,s.z+b*grid,u*grid,v*grid)<1)continue;
       seen.add(k);queue.push([x,z]);
     }
   }
   return [...s.mesh.userData.shopStockLabels].filter(([,l])=>{
     const {x,z}=l.root.position,stand=Math.sign(x)*(Math.abs(x)>5?4.75:1.5);
     return seen.has(Math.round(stand/grid)+':'+Math.round(z/grid));
   }).map(([key])=>key);
 },
 islandLabelClearance:()=>{
    const s=shops[0];s.mesh.updateMatrixWorld(true);
    return [...s.mesh.userData.shopStockLabels].filter(([,l])=>Math.abs(l.root.position.x)<5).map(([key,l])=>{
      const b=new THREE.Box3().setFromObject(l.tag),clearance=b.min.y-s.base-1.0225;
      const c=b.getCenter(new THREE.Vector3()),ray=new THREE.Ray(),hits=[];
      for(const offset of [-.35,0,.35])for(const fraction of [.08,.5,.92]){
        const target=new THREE.Vector3(c.x,b.min.y+(b.max.y-b.min.y)*fraction,c.z+offset);
        const x=s.x+Math.sign(l.root.position.x)*1.5,z=c.z+offset;
        ray.origin.set(x,playerFloorHeight(x,z),z);ray.direction.copy(target).sub(ray.origin).normalize();
        hits.push(s.sightBlockers.every(box=>productRayDistance(ray,box)>=ray.origin.distanceTo(target)-.001));
      }
      return {key,clearance,hits};
    });
  },
  litProducts:()=>[...shops[0].mesh.userData.shopStockLabels].filter(([,l])=>l.outline.visible&&l.border.visible).map(([k])=>k),
 atCounter:id=>{
   window.__shopQA.keeperView(id);
   return shopInteraction()?.kind==='counter'&&!isBlocked(playerObj.position);
 },
 aimProduct:(id,key,occluded=false)=>{
   const s=shops[id-1],items=occluded?s.productSight:s.productSight.filter(p=>p.key===key),c=new THREE.Vector3(),delta=new THREE.Vector3();
   const rawRay=new THREE.Ray();
   const pose=(x,z,target)=>{
     playerObj.position.set(s.x+x,playerFloorHeight(s.x+x,s.z+z),s.z+z);
     if(isBlocked(playerObj.position)||insideShop()!==s)return false;
     camera.position.set(0,0,0);delta.copy(target).sub(playerObj.position);
     playerObj.rotation.y=Math.atan2(-delta.x,-delta.z);camera.rotation.x=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
     P.onGround=true;P.vel.set(0,0,0);return true;
   };
   for(const item of items){
     item.bounds.getCenter(c);
     const stand=Math.sign(c.x-s.x)*(Math.abs(c.x-s.x)>5?4.75:1.5);
     // Oblique views through an adjacent divider, from within interaction range.
     const rows=occluded?Array.from({length:39},(_,i)=>c.z-s.z+(i-19)*.12):[c.z-s.z];
     const columns=occluded?[5.64,5.45,5.20,4.75].map(x=>x*Math.sign(stand)):[stand];
     for(const x of columns)for(const z of rows){
       if(!pose(x,z,c))continue;
       const hit=shopInteraction();
       if(!occluded&&hit?.kind==='product'&&hit.key===key){
         updateShopInteraction();sceneDirty=true;
         return {key:hit.key,id:hit.shop.id,distance:hit.distance,position:[x,z],hint:document.getElementById('shop-interact').textContent};
       }
       if(occluded){
         camera.getWorldPosition(rawRay.origin);camera.getWorldDirection(rawRay.direction);
         let nearest=SHOP_PRODUCT_RANGE;
         for(const p of s.productSight)nearest=Math.min(nearest,productRayDistance(rawRay,p.bounds));
         if(nearest<SHOP_PRODUCT_RANGE){
           let obstruction=Infinity;
           for(const b of s.sightBlockers)obstruction=Math.min(obstruction,productRayDistance(rawRay,b));
           // Choose the fixture by the geometry alone, not the runtime result.
           if(obstruction<nearest-.001)return {blocked:hit?.kind!=='product',position:[x,z],distance:nearest,obstruction};
         }
       }
     }
   }
   return null;
 },
 productOutside:id=>{
   const s=shops[id-1];playerObj.position.set(s.x,playerFloorHeight(s.x,s.z+4.8),s.z+4.8);playerObj.rotation.y=0;camera.rotation.x=0;P.onGround=true;P.vel.set(0,0,0);
   setShopDoorAngle(s.door,0);s.door.target=0;updateShopInteraction();return {kind:shopInteraction()?.kind||null,open:shopOpen};
 },
 productState:()=>({cash:P.cash,hp:P.hp,maxHp:P.maxHp,weapons:P.weapons.map(w=>({type:w.type,assistanceOnly:w.assistanceOnly,reserve:w.totalAmmo})),selected:highlightedProduct?.key||null,active:activeShop?.id||0,open:shopOpen,paused:gamePaused,locked:!!document.pointerLockElement,stock:{...shops[0].inventory.stock}}),
 productFixture:(id,key,{cash,hp,stock,assistance}={})=>{
   const s=shops[id-1];
   if(cash!==undefined)P.cash=cash;if(hp!==undefined)P.hp=hp;if(stock!==undefined)s.inventory.stock[key]=stock;
   if(assistance&&!P.weapons.some(w=>w.type===assistance))addWeapon(assistance,true);
   updateShopStockLabels(s);updateShopInteraction();
 },
 productBuy:(key,qty)=>buyShopItem(...key.split(':'),qty),
 productQuote:(id,key,qty=1)=>stockOffer(P,shops[id-1].inventory,...key.split(':'),qty),
 economySale:(key,qty)=>sellShopItem(...key.split(':'),qty),
 economyTime:()=>runSeconds,
 historyState:()=>shopHistory.map(t=>({...t,lines:t.lines.map(l=>({...l}))})),
 previewState:()=>Array.from(document.querySelectorAll("#shop-grid [data-item]"),el=>Array.from(el.querySelectorAll(".shop-preview"),img=>img.src).join("|")),
 historyStress:()=>{for(let i=0;i<105;i++){P.cash=10000;activeShop.inventory.stock['ammo:pistol']=12;if(!buyShopItem('ammo','pistol',1))return false;}return true;},
 modelIdentity:type=>P.weapons.find(w=>w.type===type)?.model.uuid,
 cartState:()=>({history:shopHistory.map(t=>({...t,lines:t.lines.map(l=>({...l}))})),version:shopCart.version,entries:[...shopCart.values()].map(e=>({...e})),cash:P.cash,hp:P.hp,rep:P.shopReputation,weapons:P.weapons.map(w=>({type:w.type,reserve:w.totalAmmo,loaded:w.curAmmo,assistanceOnly:w.assistanceOnly})),stocks:shops.map(s=>({...s.inventory.stock}))}),
 cartCheckout:(v,id)=>checkoutShopCart(v,id),
 cartQuote:(entries,id,seconds)=>{const prev=runSeconds;try{if(seconds!==undefined)runSeconds=seconds;return purchaseQuote(entries,id);}finally{runSeconds=prev;}},
 cartRestockAt:()=>activeShop?.inventory.nextRestock,
 cartAdd:(...args)=>addShopCart(...args),
 cartClear:()=>clearShopCart(),
 cartDirect:(entries,id)=>completeShopPurchase(entries,id),
 cartReputation:points=>{P.shopReputation=points;renderShop();},
 cartRender:()=>renderShop(),
 economyState:()=>({cash:P.cash,trophies:{...P.trophies},reputation:P.shopReputation,discount:shopReputationDiscount(P),weapons:P.weapons.map(w=>({type:w.type,reserve:w.totalAmmo,loaded:w.curAmmo,assistanceOnly:w.assistanceOnly,reloading:w.reloading,attached:w.model.parent===camera})),selected:P.weapons[P.curWeapon]?.type,stocks:shops.map(s=>({...s.inventory.stock}))}),
 economyKills:()=>{P.xpToNext=1e9;for(let i=0;i<5;i++){const b=new Boar(new THREE.Vector3(30,0,30),1,false,'normal');boars.push(b);b.takeDmg(b.hp,null);b.takeDmg(999999,null);}},
 economyVirtual:()=>{const w=addWeapon('smg',true);w.totalAmmo=999999;},
 economyArsenal:enabled=>{menu.prefs.unlimitedArsenal=enabled;applyArsenalPreference();},
 economySelect:type=>switchWeapon(P.weapons.findIndex(w=>w.type===type)),
 economyReload:value=>{const w=P.weapons.find(w=>w.type==='smg');w.reloading=value;w.reloadLeft=value?1:0;},
 productRestock:id=>{const s=shops[id-1];runSeconds=s.inventory.nextRestock;updateShopVisuals();},
 blocked:()=>buyShopItem('weapon','smg')
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 if(process.env.SHOP_HARDWARE){const proof=await page.evaluate(()=>window.__shopQA.rendererProof());console.log('Shop WebGL renderer',JSON.stringify(proof));assert.ok(proof.unmasked&&/ANGLE.*D3D11|ANGLE.*Direct3D11/i.test(proof.renderer)&&!/swiftshader|software|basic render|llvmpipe/i.test(proof.renderer),JSON.stringify(proof));}
 const initialDoors=await page.evaluate(()=>window.__shopQA.restartState().doors);
 const startSites=await page.evaluate(()=>window.__shopQA.sites());
 assert.deepEqual(startSites.map(s=>s.id),[1]);
 assert.deepEqual(startSites,[{id:1,x:0,z:-25}]);
 assert.deepEqual(await page.evaluate(()=>window.__shopQA.keeperCount()),{roots:1,shops:1,unique:1});
 assert.equal(initialDoors.length,1);
 assert.ok(initialDoors.every(d=>d.angle===Math.PI/2&&d.target===Math.PI/2&&!d.blocked));
 if(!process.env.SHOP_RESTART_ONLY){
  for(const {id} of startSites){
   const check=await page.evaluate(i=>window.__shopQA.doorReminder(i),id);
   assert.equal(check.initial.player,1);assert.equal(check.initial.animal,1);
   assert.equal(check.early,0);assert.equal(check.reentry,1);
   assert.equal(check.first,1);assert.equal(check.returned,2);
   assert.equal(check.closed,2);assert.equal(check.closing,2);assert.equal(check.messages.length,3);
   assert.match(check.messages[0],/Дверь за собой закрывай!/);
  }
 }
 const approach=await page.evaluate(()=>window.__shopQA.approachClearance());
  assert.ok(approach.treeCount>0&&approach.crownRadius>0&&approach.crownRadius<=5.5,JSON.stringify(approach));
  assert.equal(approach.shops.length,1);
  for(const s of approach.shops)assert.ok(s.minTreeDistance>=5.5,JSON.stringify(s));
  console.log('Shop front crown clearance PASS',JSON.stringify(approach));
  const itemsOnly=!!process.env.SHOP_ITEMS_ONLY;
 const economyOnly=!!process.env.SHOP_ECONOMY_ONLY;
 const cartOnly=!!process.env.SHOP_CART_ONLY;
 const fullShop=!Object.keys(process.env).some(k=>/^SHOP_.*_ONLY$/.test(k)&&process.env[k]);
 // The normal suite must reject old, overlapping boards too.
 const verifyShelfRender=state=>{
  for(const s of state.shops){
   assert.equal(s.boards.length,17,JSON.stringify(s));
   assert.ok(s.boards.every(v=>Math.abs(v[0]-.82)<1e-5&&Math.abs(v[1]-1.66)<1e-5),JSON.stringify(s));
   assert.ok(s.textures.length>0&&s.textures.every(([w,h,m,a])=>w===512&&h===128&&m&&a>=4));
   assert.equal(s.aisle,1);assert.equal(s.shelfBlocked,true);
   assert.equal(s.packageCount,10);assert.equal(s.packageSolids,true);
  }
 };
 if(fullShop)verifyShelfRender(await page.evaluate(()=>window.__shopQA.renderIntegrity()));
 if(fullShop||process.env.SHOP_ACCESS_ONLY){
  await page.evaluate(()=>window.__shopQA.setup());
  const windows=await page.evaluate(()=>window.__shopQA.windowProbe());
  console.log('Shop window evidence',JSON.stringify(windows));
  for(const s of windows){assert.equal(s.views.length,2);for(const v of s.views){assert.ok(v.transparent&&v.opacity>0&&v.opacity<.3&&!v.depthWrite&&v.glass!==null&&v.opaque!==null&&v.opaque>v.glass+.18&&v.blocked==='structure'&&v.walk<1&&v.animal<1,JSON.stringify(v));}}
  const access=await page.evaluate(()=>window.__shopQA.accessProbe());
  console.log('Shop animal access evidence',JSON.stringify(access));
  assert.equal(access.length,22);
  for(const r of access){if(r.doorSafety){assert.equal(r.overlap,false,JSON.stringify(r));assert.ok(Math.abs(r.angle-Math.PI/2)<1e-6&&r.target===Math.PI/2,JSON.stringify(r));continue;}assert.equal(r.initialBlocked,false,JSON.stringify(r));assert.equal(r.wallOverlap,false,JSON.stringify(r));assert.equal(r.doorOverlap,false,JSON.stringify(r));const open=r.angle!==0;if(open)assert.equal(r.doorHp,100);else assert.ok(r.doorHp>0&&r.doorHp<100,JSON.stringify(r));assert.equal(r.entered,open,JSON.stringify(r));assert.equal(r.hit,open,JSON.stringify(r));}
  if(!process.env.SHOP_SKIP_SCREENSHOTS)for(const {id} of windows)for(const quality of ['low','medium','high','ultra']){await page.evaluate(({id,quality})=>window.__shopQA.windowView(id,0,quality),{id,quality});await page.screenshot({path:join(out,'window-'+id+'-'+quality+'.png'),timeout:60000,animations:'disabled'});}
  assert.deepEqual(errors,[]);console.log('Shop access and transparent windows PASS');
 }

 if(fullShop||process.env.SHOP_SHOOT_ONLY){
  await page.evaluate(()=>window.__shopQA.setup());
  const fire=await page.evaluate(()=>window.__shopQA.indoorFire());
  console.log('Shop indoor fire evidence',JSON.stringify(fire));
  assert.equal(fire.length,5);
  for(const f of fire){
    const detail=JSON.stringify(f);assert.equal(f.insideFootprint,true,detail);
    if(f.mode==='trade'){assert.equal(f.after.shots,f.before.shots,detail);assert.equal(f.after.ammo,f.before.ammo,detail);assert.equal(f.after.hp,f.before.hp,detail);}
    else{assert.equal(f.after.shots,f.before.shots+1,detail);assert.equal(f.after.ammo,f.before.ammo-1,detail);
      if(f.mode==='closed'||f.mode==='glass'){assert.equal(f.trace,'obstacle',detail);assert.equal(f.obstacle,true,detail);assert.equal(f.after.hp,f.before.hp,detail);}
      else{assert.equal(f.trace,'boar',detail);assert.ok(f.after.hp<f.before.hp,detail);}
    }
    if(f.mode==='inside'){assert.equal(f.dead,true,detail);assert.equal(f.kills,f.before.kills+1,detail);assert.ok(f.cash>f.before.cash,detail);assert.equal(f.trophies,f.before.trophies+1,detail);}
  }
  await page.mouse.move(640,360);
  for(const {id} of startSites){
    const before=await page.evaluate(id=>window.__shopQA.fireInputFixture(id),id);
    assert.ok(before.locked&&!before.paused&&!before.shop);
    await page.mouse.down({button:'right'});await page.mouse.down();await page.mouse.up();await page.mouse.up({button:'right'});
    await page.waitForFunction(hp=>window.__shopQA.fireInputState().hp<hp,before.hp);
    const after=await page.evaluate(()=>window.__shopQA.fireInputState());
    assert.equal(after.shots,before.shots+1,JSON.stringify({id,before,after}));
    assert.equal(after.ammo,before.ammo-1);assert.ok(after.hp<before.hp,JSON.stringify({id,before,after}));
    console.log('Shop real mouse fire PASS',JSON.stringify({id,before,after}));
    await page.evaluate(()=>window.__shopQA.fireInputCleanup());
  }
  await page.evaluate(()=>window.__shopQA.doorLocale(false));
  assert.ok(await page.evaluate(()=>window.__shopQA.atCounter(1)));
  await page.keyboard.press('KeyE');await page.locator('#shop-screen').waitFor({state:'visible'});
  const beforeTrade=await page.evaluate(()=>window.__shopQA.fireInputState());assert.ok(beforeTrade.shop&&beforeTrade.paused);
  await page.mouse.click(10,10);
  const afterTrade=await page.evaluate(()=>window.__shopQA.fireInputState());
  assert.equal(afterTrade.shots,beforeTrade.shots);assert.equal(afterTrade.ammo,beforeTrade.ammo);
  await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);
  console.log('Shop trade mouse guard PASS');
  assert.deepEqual(errors,[]);console.log('Shop indoor fire PASS (1 shop, 5 cases + real input)');
  if(fullShop){await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);}
 }
 if(economyOnly||fullShop){
  const qa=(name,...args)=>page.evaluate(([name,args])=>window.__shopQA[name](...args),[name,args]);
  const state=()=>qa('economyState');
  await qa('setup');await qa('doorLocale',false);await qa('economyKills');
  assert.equal((await state()).trophies.normal,5,'one trophy per real boar death');
  await qa('credit');assert.equal((await state()).trophies.normal,5,'synthetic score does not award trophies');
  await qa('productFixture',1,'weapon:smg',{cash:2000});
  await qa('economyVirtual');
  assert.equal(await qa('economySale','trophy:normal',1),false,'outside trade');
  const open=async(id,key,en=false)=>{
   await qa('doorLocale',en);assert.ok(await qa('aimProduct',id,key));
   const quote=await qa('productQuote',id,key);
   assert.ok((await page.locator('#shop-interact').textContent()).includes(en?'$'+quote.price:quote.price+' $'));
   assert.ok(await qa('atCounter',id));await page.keyboard.press(en?'F4':'KeyE');await page.locator('#shop-screen').waitFor({state:'visible'});
   await page.locator('[data-item="'+key+'"]').click();
   return page.locator('#shop-detail [data-kind]');
  };
  const close=async()=>{await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);};
  const saleTab=async()=>{
   await page.locator('[data-category=sell]').click();
   const layout=await page.locator('.shop-sale-item').evaluateAll(rows=>rows.map(row=>{
    const box=row.getBoundingClientRect();
    return ['.tile-name','.photo img','.tile-base'].every(k=>{const r=row.querySelector(k).getBoundingClientRect();return r.width>0&&r.left>=box.left-1&&r.top>=box.top-1&&r.right<=box.right+1&&r.bottom<=box.bottom+1;});
   }));
   assert.ok(layout.length&&layout.every(Boolean),'owned sale cards contain their content');
   assert.ok(await page.locator('#shop-detail .buy button').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  };
  let b=await open(1,'weapon:smg');assert.equal(await qa('economySale','weapon:smg',1),false);
  assert.equal(await qa('economySale','ammo:smg',1),false);
  let before=await state(),price=(await qa('productQuote',1,'weapon:smg')).price;
  assert.equal(price,270);assert.match(await b.textContent(),/270/);await b.click();
  let after=await state();assert.equal(after.cash,before.cash-price);
  assert.equal(after.weapons.filter(w=>w.type==='smg').length,1);
  assert.equal(after.weapons.find(w=>w.type==='smg').reserve,180);
  assert.equal(after.weapons.find(w=>w.type==='smg').assistanceOnly,false);
  assert.equal(after.stocks[0]['weapon:smg'],before.stocks[0]['weapon:smg']-1);
  assert.deepEqual(after.stocks,[{...before.stocks[0],'weapon:smg':before.stocks[0]['weapon:smg']-1}]);await close();
  await qa('economyArsenal',true);
  await open(1,'ammo:smg');await saleTab();
  assert.equal(await page.locator('[data-item="sell:ammo:smg"]').getAttribute('data-unavailable'),'shopSaleAssistance');
  assert.equal(await qa('economySale','weapon:smg',1),false);
  assert.equal(await qa('economySale','ammo:smg',1),false);await close();
  await qa('economyArsenal',false);assert.equal((await state()).weapons.length,2);
  assert.equal((await state()).weapons.find(w=>w.type==='smg').reserve,180);
  await open(1,'ammo:smg');await saleTab();
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'economy-owned-ru.png'),timeout:60000,animations:'disabled'});
  const frozen=await qa('economyTime');await page.waitForTimeout(1000);assert.equal(await qa('economyTime'),frozen);
  for(const qty of [0,-1,1.5,NaN,Infinity,4])assert.equal(await qa('economySale','ammo:smg',qty),false);
  await qa('economyReload',true);assert.equal(await qa('economySale','ammo:smg',1),false);
  assert.equal(await qa('economySale','weapon:smg',1),false);await qa('economyReload',false);
  await page.locator('[data-item="sell:ammo:smg"]').click();before=await state();await page.locator('[data-sale-kind=ammo][data-sale-type=smg]').click();
  after=await state();assert.equal(after.cash,before.cash+21);
  assert.equal(after.weapons.find(w=>w.type==='smg').reserve,120);
  assert.equal(after.stocks[0]['ammo:smg'],12);
  const ammoRow=page.locator('#shop-detail');await ammoRow.locator('.shop-quantity button').last().click();before=await state();await ammoRow.locator('[data-sale-kind]').click();after=await state();assert.equal(after.cash,before.cash+42);assert.equal(after.weapons.find(w=>w.type==='smg').reserve,0);assert.equal(await qa('economySale','ammo:smg',1),false);
  await qa('economySelect','smg');before=await state();
  await page.locator('[data-item="sell:weapon:smg"]').click();
  await page.locator('[data-sale-kind=weapon][data-sale-type=smg]').click();
  const soldWeapon=await state();await page.keyboard.press('Enter');assert.deepEqual(await state(),soldWeapon,'Enter must not sell another item');
  after=await state();assert.equal(after.cash,before.cash+120);assert.equal(after.selected,'pistol');
  assert.equal(after.weapons.length,1);assert.ok(after.weapons.every(w=>w.attached));
  assert.equal(after.stocks[0]['weapon:smg'],3);assert.equal(await qa('economySale','weapon:smg',1),false);
  assert.equal(await qa('economySale','weapon:pistol',1),false);
  assert.equal(await qa('economySale','ammo:smg',1),false);
  await page.locator('[data-item="sell:trophy:normal"]').click();const trophyRow=page.locator('#shop-detail');
  for(let i=0;i<4;i++)await trophyRow.locator('.shop-quantity button').last().click();
  before=await state();await trophyRow.locator('[data-sale-kind]').click();
  after=await state();assert.equal(after.cash,before.cash+50);
  assert.equal(after.trophies.normal,0);assert.equal(after.reputation,5);assert.equal(after.discount,1);
  assert.equal(await qa('economySale','trophy:normal',1),false);
  assert.equal((await qa('productQuote',1,'weapon:smg')).price,267);
  assert.deepEqual((await qa('historyState')).map(t=>[t.operation,t.lines[0].kind,t.total]),[['buy','weapon',270],['sell','ammo',21],['sell','ammo',42],['sell','weapon',120],['sell','trophy',50]]);
  await page.locator('[data-category=history]').click();assert.match(await page.locator('#shop-ledger').textContent(),/Продажа/);if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'history-sale-ru.png'),timeout:60000,animations:'disabled'});await saleTab();
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'economy-sale-ru.png'),timeout:60000,animations:'disabled'});
  await close();b=await open(1,'ammo:pistol',true);
  assert.equal((await qa('productQuote',1,'ammo:pistol')).price,34);
  assert.match(await b.textContent(),/34/);before=await state();await b.click();after=await state();assert.equal(after.cash,before.cash-34);assert.equal(after.weapons.find(w=>w.type==='pistol').reserve,before.weapons.find(w=>w.type==='pistol').reserve+24);assert.equal(after.stocks[0]['ammo:pistol'],before.stocks[0]['ammo:pistol']-1);await saleTab();
  assert.match(await page.locator('#shop-subtitle').textContent(),/Reputation: 5\/25/);
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'economy-sale-en.png'),timeout:60000,animations:'disabled'});
  await close();await qa('doorLocale',false);
  await qa('deployFixture');await qa('move',1,'outside');await qa('turn',Math.PI);await qa('economySelect','trap');
  const deployBefore=await qa('deployState');await page.mouse.click(640,360);const deployAfter=await qa('deployState');assert.equal(deployAfter.trap,deployBefore.trap+1);
  await open(1,'weapon:trap');await saleTab();assert.equal(await qa('economySale','weapon:trap',1),false);assert.equal(await qa('economySale','ammo:trap',1),false);await close();
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  const reset=await state();assert.deepEqual(reset.trophies,{});assert.equal(reset.reputation,0);assert.equal(reset.cash,0);
  assert.deepEqual(errors,[]);console.log('Shop economy browser PASS (prices, real trophies, reputation, resale, assistance, quantities, stock, reload, RU/EN)');
  if(fullShop){await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);}
 }
 if(cartOnly||fullShop){
  const qa=(name,...args)=>page.evaluate(([name,args])=>window.__shopQA[name](...args),[name,args]);
  const state=()=>qa("cartState");
  const economy=async()=>{const {version,entries,...data}=await state();return data;};
  const open=async(id,key,en=false)=>{await qa("doorLocale",en);assert.ok(await qa("atCounter",id));await page.keyboard.press(en?"F4":"KeyE");await page.locator("#shop-screen").waitFor({state:"visible"});};
  const close=async()=>{await page.locator("#shop-close").click();await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);};
  const tab=()=>page.locator("[data-category=cart]").click();
  const add=async key=>{await page.locator('[data-item="'+key+'"]').click();await page.locator('[data-cart-add="'+key+'"]').click()};
  const confirm=()=>page.locator("[data-cart-confirm]");
  const header=()=>page.locator(".shop-panel header").evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,viewport:innerHeight}));
  await qa("setup");await qa("productFixture",1,"ammo:pistol",{cash:1000,hp:50});
  assert.equal(await qa("cartDirect",[{kind:"ammo",type:"pistol",quantity:1,price:35}],1),false);
  await open(1,"ammo:pistol");
  // Characterize the existing runtime quote and add boundary before extraction.
  const ammoLine={kind:'ammo',type:'pistol',quantity:2,price:35},medLine={kind:'health',type:'medkit',quantity:1,price:60};
  const due=await qa('cartRestockAt'),quoteBefore=await state();
  const validQuote=await qa('cartQuote',[ammoLine,medLine],1,due-1);
  assert.equal(validQuote.ok,true);assert.equal(validQuote.total,130);assert.equal(validQuote.cash,870);assert.equal(validQuote.hp,80);assert.equal(validQuote.nextRestock,due);
  for(const [entries,id,reason] of [[[ammoLine],2,'shopCartInvalid'],[[ammoLine,ammoLine],1,'shopCartInvalid'],[[{...ammoLine,quantity:0}],1,'shopCartInvalid'],[[{...ammoLine,price:34}],1,'shopCartPriceChanged']]){
   const result=await qa('cartQuote',entries,id,due-1);assert.equal(result.ok,false);assert.equal(result.reason,reason);
  }
  assert.deepEqual(await state(),quoteBefore);assert.equal(await qa('cartRestockAt'),due);
  await qa('productFixture',1,'ammo:pistol',{stock:0});
  const emptyQuoteBefore=await state(),emptyQuote=await qa('cartQuote',[ammoLine],1,due-1),restockQuote=await qa('cartQuote',[ammoLine],1,due);
  assert.equal(emptyQuote.ok,false);assert.equal(emptyQuote.reason,'shopUnavailable');
  assert.equal(restockQuote.ok,true);assert.equal(restockQuote.total,70);assert.equal(restockQuote.nextRestock,due+180);assert.equal(restockQuote.stock['ammo:pistol'],10);
  assert.deepEqual(await state(),emptyQuoteBefore);assert.equal(await qa('cartRestockAt'),due);
  await qa('productFixture',1,'ammo:pistol',{stock:quoteBefore.stocks[0]['ammo:pistol'],cash:100});
  const poorQuoteBefore=await state(),poorQuote=await qa('cartQuote',[ammoLine,medLine],1,due-1);
  assert.equal(poorQuote.ok,false);assert.equal(poorQuote.reason,'shopNoMoney');assert.deepEqual(await state(),poorQuoteBefore);
  await qa('productFixture',1,'ammo:pistol',{cash:1000});
  const addBefore=await state(),addEconomy=await economy();
  for(const args of [['ammo','pistol',0,35],['ammo','pistol',1.5,35],['ammo','pistol',1,34],['ammo','pistol',13,35],['weapon','pistol',1,35]]){
   assert.equal(await qa('cartAdd',...args),false);assert.deepEqual(await state(),addBefore);
  }
  assert.equal(await qa('cartAdd','ammo','pistol',1,35),true);
  assert.equal(await qa('cartAdd','ammo','pistol',1,35),true);
  assert.deepEqual((await state()).entries,[ammoLine]);assert.equal((await state()).version,addBefore.version+2);
  assert.deepEqual(await economy(),addEconomy);const clearVersion=(await state()).version;await qa('cartClear');assert.equal((await state()).entries.length,0);assert.equal((await state()).version,clearVersion+1);await qa('cartClear');assert.equal((await state()).version,clearVersion+2);assert.deepEqual(await economy(),addEconomy);
  console.log('Shop quote/add boundary characterization PASS');
  const previews=await qa("previewState");assert.equal(previews.length,18);assert.equal(new Set(previews).size,18,"each product has distinct artwork");
  await page.locator("[data-category=history]").click();assert.match(await page.locator("#shop-ledger").textContent(),/Пока нет сделок/);assert.equal(await page.locator("#shop-search").isEnabled(),false);await page.locator("[data-category=all]").click();
  assert.match(await page.locator("[data-item=\"ammo:pistol\"] .tile-base b").textContent(),/35/);
  assert.ok(await page.locator(".shop-preview").evaluateAll(async imgs=>{
   await Promise.all(imgs.map(img=>img.decode()));return imgs.length>=18&&imgs.every(img=>img.complete&&img.naturalWidth>0);
  }));
  const items=page.locator('#shop-items'),tools=page.locator('#shop-tools'),details=page.locator('#shop-detail');
  const topTools=await tools.boundingBox(),fixedDetails=await details.boundingBox(),beforeScroll=await state();
  assert.ok(await items.evaluate(el=>el.scrollHeight>el.clientHeight&&getComputedStyle(el).overflowY==='auto'));
  await items.hover();await page.mouse.wheel(0,320);
  await page.waitForFunction(()=>document.getElementById('shop-items').scrollTop>0);
  assert.deepEqual(await tools.boundingBox(),topTools);assert.deepEqual(await details.boundingBox(),fixedDetails);
  await page.keyboard.press('End');
  await page.waitForFunction(()=>document.getElementById('shop-range').textContent.includes('–18 '));
  assert.deepEqual(await state(),beforeScroll);
  await page.keyboard.press('Home');assert.equal(await items.evaluate(el=>el.scrollTop),0);
  await page.locator('#shop-search').fill('АКМ');assert.equal(await page.locator('#shop-grid [data-item]').count(),2);
  await page.locator('#shop-clear').click();assert.equal(await page.locator('#shop-grid [data-item]').count(),18);
  const checkCatalogLayout=()=>page.locator(".shop-item").evaluateAll(rows=>rows.every(row=>{const box=row.getBoundingClientRect();return [...row.children].every(child=>{const r=child.getBoundingClientRect();return r.top>=box.top-1&&r.bottom<=box.bottom+1&&r.left>=box.left-1&&r.right<=box.right+1;});}));assert.equal(await checkCatalogLayout(),true,"catalog rows contain their content");
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,"catalog-preview-ru.png"),timeout:60000,animations:"disabled"});
  const catalogViewport=page.viewportSize();await page.setViewportSize({width:480,height:480});assert.equal(await checkCatalogLayout(),true,"narrow catalog rows contain their content");await page.locator('[data-item="weapon:smg"]').click();assert.ok(await page.locator('#shop-drawer').isVisible());await page.keyboard.press('Escape');assert.ok(await page.locator('#shop-screen').isVisible());assert.ok(await page.locator('#shop-drawer').isHidden());if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,"catalog-preview-narrow.png"),timeout:60000,animations:"disabled"});await page.setViewportSize(catalogViewport);
  await page.locator('[data-item="health:medkit"]').click();const medkit=page.locator('#shop-detail');await medkit.locator(".shop-quantity button").last().click();assert.equal(await medkit.locator(".shop-quantity button").first().evaluate(el=>el===document.activeElement),true);await medkit.locator(".shop-quantity button").first().click();assert.equal(await medkit.locator(".shop-quantity button").last().evaluate(el=>el===document.activeElement),true);
  const before=await economy();await add("ammo:pistol");await add("health:medkit");
  assert.deepEqual(await economy(),before,"adding to cart is not a transaction");
  const h=await header();assert.ok(h.top>=0&&h.bottom<=h.viewport,"header stays visible after scrolling");
  await tab();assert.match(await page.locator(".shop-cart-summary").textContent(),/95/);
  const v=(await state()).version;
  await qa("productFixture",1,"ammo:pistol",{cash:80});await qa("cartRender");
  const poor=await economy();assert.equal(await confirm().isEnabled(),false);assert.equal(await qa("cartCheckout",v,1),false);assert.deepEqual(await economy(),poor);
  await qa("productFixture",1,"ammo:pistol",{cash:1000,stock:0});await qa("cartRender");
  const empty=await economy();assert.equal(await confirm().isEnabled(),false);assert.equal(await qa("cartCheckout",v,1),false);assert.deepEqual(await economy(),empty);
  await qa("productFixture",1,"ammo:pistol",{stock:12});await qa("cartRender");
  const invalid=await economy(),entries=(await state()).entries;
  for(const [items,id] of [[entries,2],[[entries[0],entries[0]],1],[[{...entries[0],quantity:0}],1],[[{...entries[0],quantity:1.5}],1],[[{...entries[0],price:34}],1],[[{kind:"ammo",type:"smg",quantity:1,price:70}],1],[[{kind:"health",type:"medkit",quantity:3,price:60}],1]]){assert.equal(await qa("cartDirect",items,id),false);assert.deepEqual(await economy(),invalid);}
  const plus=page.locator('[data-cart-item="ammo:pistol"] [data-cart-delta="1"]'),minus=page.locator('[data-cart-item="ammo:pistol"] [data-cart-delta="-1"]');
  const beforeDelta=await state();await plus.click();assert.equal((await state()).version,beforeDelta.version+1);assert.equal((await state()).entries[0].quantity,2);assert.equal(await plus.evaluate(el=>el===document.activeElement),true);
  await minus.click();assert.equal((await state()).version,beforeDelta.version+2);assert.deepEqual((await state()).entries,beforeDelta.entries);assert.equal(await minus.isEnabled(),false);assert.equal(await plus.evaluate(el=>el===document.activeElement),true);
  await plus.click();assert.equal((await state()).version,beforeDelta.version+3);assert.deepEqual(await economy(),invalid);
  const staleVersion=await state();assert.equal(await qa('cartCheckout',beforeDelta.version,1),false);assert.deepEqual(await state(),staleVersion);
  assert.match(await page.locator(".shop-cart-summary").textContent(),/130/);
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,"cart-ru.png"),timeout:60000,animations:"disabled"});
  const pre=await economy(),version=(await state()).version;await confirm().click();
  const after=await economy();assert.equal(after.cash,pre.cash-130);assert.equal(after.hp,80);
  assert.deepEqual(after.history,[{sequence:1,shopId:1,operation:"buy",total:130,lines:[{kind:"ammo",type:"pistol",quantity:2,price:35},{kind:"health",type:"medkit",quantity:1,price:60}]}]);
  assert.equal(after.weapons.find(w=>w.type==="pistol").reserve,pre.weapons.find(w=>w.type==="pistol").reserve+48);
  assert.equal(after.stocks[0]["ammo:pistol"],pre.stocks[0]["ammo:pistol"]-2);assert.equal(after.stocks[0]["health:medkit"],pre.stocks[0]["health:medkit"]-1);assert.equal(after.stocks.length,1);
  assert.equal((await state()).entries.length,0);assert.equal((await state()).version,version+1);const afterCheckout=await state();assert.equal(await qa("cartCheckout",version,1),false);assert.deepEqual(await state(),afterCheckout);assert.deepEqual(await economy(),after);
  await page.locator("[data-category=ammo]").click();await add("ammo:pistol");await tab();
  await qa("cartReputation",5);const stale=await economy();assert.equal(await confirm().isEnabled(),false);assert.match(await page.locator(".shop-cart-summary").textContent(),/Цена изменилась/);
  assert.equal(await qa("cartCheckout",(await state()).version,1),false);assert.deepEqual(await economy(),stale);
  const beforeReprice=await state();await page.locator("[data-cart-reprice]").click();assert.equal((await state()).version,beforeReprice.version+1);assert.equal((await state()).entries[0].price,34);assert.deepEqual(await economy(),stale);assert.equal(await confirm().isEnabled(),true);assert.equal(await confirm().evaluate(el=>el===document.activeElement),true);assert.match(await page.locator(".shop-cart-summary").textContent(),/34/);
  const beforeRemove=await state();await page.locator("[data-cart-remove=\"ammo:pistol\"]").click();assert.equal((await state()).entries.length,0);assert.equal((await state()).version,beforeRemove.version+1);assert.deepEqual(await economy(),stale);assert.equal(await page.locator('[data-category=cart]').evaluate(el=>el===document.activeElement),true);
  await page.locator("[data-category=ammo]").click();await add("ammo:pistol");await tab();const beforeClear=await state();await page.locator("[data-cart-clear]").click();assert.equal((await state()).entries.length,0);assert.equal((await state()).version,beforeClear.version+1);assert.deepEqual(await economy(),stale);
  await page.locator("[data-category=ammo]").click();await add("ammo:pistol");const beforeClose=await state();await close();assert.equal((await state()).entries.length,0);assert.equal((await state()).version,beforeClose.version+1);const closedCart=await state();assert.equal(await qa('cartCheckout',beforeClose.version,1),false);assert.deepEqual(await state(),closedCart);
  await open(1,"ammo:pistol",true);assert.equal((await state()).version,closedCart.version+1);assert.equal((await state()).entries.length,0);await add("ammo:pistol");await tab();assert.match(await page.locator("[data-category=cart]").getAttribute("aria-label"),/Cart \(1\)/);assert.equal(await confirm().isEnabled(),true);
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,"cart-en.png"),timeout:60000,animations:"disabled"});
  await page.locator("[data-category=history]").click();assert.equal(await page.locator("#shop-search").isEnabled(),false);assert.match(await page.locator("[data-trade=\"1\"]").textContent(),/Purchase.*130/);assert.match(await page.locator("[data-trade=\"1\"]").textContent(),/35/);
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,"history-en.png"),timeout:60000,animations:"disabled"});
  await tab();assert.match(await page.locator(".shop-cart-summary").textContent(),/\$34/);await confirm().click();assert.equal((await state()).history.at(-1).shopId,1);
  await close();await qa("doorLocale",false);await open(1,"weapon:smg");
  await qa("productFixture",1,"weapon:smg",{cash:3000,assistance:"smg"});await qa("cartRender");
  const virtualModel=await qa("modelIdentity","smg");const quote=async key=>({kind:key.split(":")[0],type:key.split(":")[1],quantity:1,price:(await qa("productQuote",1,key)).price});
  const weapon=await quote("weapon:smg"),firstAmmo=await quote("ammo:smg"),pistolAmmo=await quote("ammo:pistol");
  const prior=await economy();assert.equal(await qa("cartDirect",[weapon,firstAmmo],1),false);assert.deepEqual(await economy(),prior);
  await page.locator('[data-item="weapon:smg"]').click();
  await page.locator('[data-cart-add="weapon:smg"]').focus();
  await page.keyboard.press('Enter');const queued=await state();
  assert.equal(queued.entries.length,1);assert.deepEqual(await economy(),prior);
  await page.keyboard.press('Enter');assert.deepEqual(await state(),queued,'Adding cannot focus a direct purchase');
  await page.locator('[data-category=all]').click();await add("ammo:pistol");await tab();await confirm().click();
  const combined=await economy();assert.equal(combined.history.length,prior.history.length+1);assert.deepEqual(combined.history.at(-1).lines,[weapon,pistolAmmo]);assert.equal(combined.history.at(-1).total,weapon.price+pistolAmmo.price);assert.equal(await qa("modelIdentity","smg"),virtualModel);assert.equal(combined.weapons.filter(w=>w.type==="smg").length,1);assert.equal(combined.weapons.find(w=>w.type==="smg").assistanceOnly,false);
  await page.locator("[data-category=all]").click();const rifle=await quote("weapon:rifle");const beforeNew=await economy();await add("weapon:rifle");await add("ammo:pistol");await tab();await confirm().click();const newGun=await economy();assert.equal(newGun.history.length,beforeNew.history.length+1);assert.equal(newGun.history.at(-1).total,rifle.price+pistolAmmo.price);assert.equal(newGun.weapons.filter(w=>w.type==="rifle").length,1);assert.ok(await qa("modelIdentity","rifle"));
  await page.locator("[data-category=history]").click();assert.match(await page.locator("#shop-ledger").textContent(),/Покупка/);
  const originalViewport=page.viewportSize();await page.setViewportSize({width:480,height:480});const narrow=await header();assert.ok(narrow.top>=0&&narrow.bottom<=narrow.viewport);assert.ok(await page.locator("#shop-ledger").evaluate(el=>el.clientHeight>0&&el.scrollWidth<=el.clientWidth+1));
  await page.locator('#shop-bag').focus();await page.keyboard.press('Shift+Tab');assert.equal(await page.locator('#shop-ledger [data-go=home]').evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Tab');assert.equal(await page.locator('#shop-bag').evaluate(el=>el===document.activeElement),true);
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,"history-ru-narrow.png"),timeout:60000,animations:"disabled"});await page.setViewportSize(originalViewport);
  assert.equal(await qa("historyStress"),true);const bounded=(await state()).history;assert.equal(bounded.length,100);assert.equal(bounded.at(-1).sequence-bounded[0].sequence,99);await qa("cartRender");assert.equal(await page.locator("[data-trade]").count(),100);
  await close();await qa("doorLocale",false);
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==="ready");assert.equal((await state()).entries.length,0);assert.deepEqual((await state()).history,[]);
  assert.deepEqual(errors,[]);console.log("Shop cart browser PASS (atomic, stale quotes, cash, stock, quantity, ownership, replay, repeat visit, RU/EN, stable header)");
  if(fullShop){await page.locator("#hunt-btn").click();await page.getByRole("button",{name:"Выйти на охоту"}).click();await page.waitForFunction(()=>!!document.pointerLockElement);}
 }
 if(itemsOnly||fullShop){
  const qa=(name,...args)=>page.evaluate(([name,args])=>window.__shopQA[name](...args),[name,args]);
  await qa('setup');await qa('doorLocale',false);
  const initial=await qa('products');assert.equal(initial.length,1);assert.equal(initial[0].catalog.length,18);
  // The workshop shares stock and has no physical shelf labels.
  const workshop=await page.evaluate(()=>Object.keys(ForestHunter.game.GEAR).map(t=>'gear:'+t));
  assert.equal(workshop.length,12);assert.deepEqual(Object.keys(initial[0].stock).sort(),[...initial[0].catalog,...workshop].sort());
   const labels=await qa('islandLabelClearance');assert.equal(labels.length,3);
   for(const l of labels){assert.ok(l.clearance>.04,JSON.stringify(l));assert.ok(l.hits.every(Boolean),JSON.stringify(l));}
   console.log('Island label clearance PASS',JSON.stringify(labels));
  const tour=await qa('tour');
  assert.deepEqual(tour.origin,[0,0]);assert.deepEqual(tour.visited.sort(),initial[0].catalog);
  assert.ok(tour.atCounter&&tour.outside);
  console.log('Shop continuous walk PASS from spawn through all 18 models and price tags, counter, exit');
  for(const s of initial){
   assert.deepEqual(s.keys,s.catalog);assert.deepEqual(s.labels.map(l=>l.key).sort(),s.catalog);assert.ok(s.batches>0);
   assert.ok(s.labels.every(l=>l.language==='ru'&&l.count===s.stock[l.key]&&l.revision===1));
   const hits=await page.evaluate(({id,keys})=>keys.map(key=>({key,hit:window.__shopQA.aimProduct(id,key)})),{id:s.id,keys:s.catalog});
   for(const {key,hit} of hits){
    assert.ok(hit,'No reachable physical SKU '+s.id+' '+key);assert.equal(hit.key,key);assert.equal(hit.id,s.id);assert.ok(hit.distance>0&&hit.distance<2.55);assert.match(hit.hint,/В наличии:/);
   }
   console.log('Shop product reachable',s.id,hits.length);
   const blocked=await qa('aimProduct',s.id,'ammo:pistol',true);
   assert.ok(blocked,'No geometric blocked product fixture at '+s.id);
   assert.ok(blocked.blocked,'Product selected through a nearer obstacle at '+s.id+' '+JSON.stringify(blocked));
   assert.ok(blocked.obstruction<blocked.distance-.001);
   assert.deepEqual(await qa('productOutside',s.id),{kind:'door',open:false});
   console.log('Shop product coverage PASS',s.id,JSON.stringify({count:hits.length,occluded:blocked,batches:s.batches}));
  }
  await qa('doorLocale',true);
  const en=await qa('products');
  assert.equal(en.length,initial.length);
  for(let i=0;i<initial.length;i++)for(let j=0;j<en[i].labels.length;j++){
    const a=initial[i].labels[j],b=en[i].labels[j];assert.equal(a.texture,b.texture);assert.equal(b.revision,a.revision+1);assert.equal(b.language,'en');
  }
  await qa('doorLocale',true);assert.deepEqual((await qa('products')).map(s=>s.labels),en.map(s=>s.labels));
  await qa('doorLocale',false);
// Walk the actual collision graph from the threshold to every display.
  assert.deepEqual((await qa('reachable')).sort(),initial[0].catalog);
  const aim=async(key,english=false)=>{
    await qa('doorLocale',english);
    const target=await qa('aimProduct',1,key);
    assert.ok(target,'Cannot inspect '+key);assert.equal(target.key,key);
    const quote=await qa('productQuote',1,key);
    assert.ok(target.hint.includes(english?'$'+quote.price:quote.price+' $'),target.hint);
    assert.deepEqual(await qa('litProducts'),[key]);
    return target.hint;
  };
  const reject=async(key,reason,en=false)=>{
    const hint=await aim(key,en);assert.match(hint,reason);
     assert.match(hint,en?/F4Buy/:/EКупить/);
    const before=await qa('productState');await page.keyboard.press(en?'F4':'KeyE');
    assert.deepEqual(await qa('productState'),before);
    assert.equal(await qa('productBuy',key,1),false);
  };
  await qa('productFixture',1,'ammo:smg',{cash:500});
  await reject('ammo:smg',/Сначала купите/);
  await qa('productFixture',1,'ammo:smg',{assistance:'smg'});
  await reject('ammo:smg',/Сначала купите/);
  await qa('productFixture',1,'ammo:pistol',{cash:0});
  await reject('ammo:pistol',/Not enough cash/,true);
  await qa('productFixture',1,'health:medkit',{hp:100,cash:25000});
  await reject('health:medkit',/Здоровье полное/);
  await qa('productFixture',1,'health:medkit',{hp:50});
  await qa('productFixture',1,'ammo:pistol',{stock:1});
  for(const quantity of [0,-1,1.5,2,NaN])assert.equal(await qa('productBuy','ammo:pistol',quantity),false);
  const all=initial[0].catalog.slice().sort((a,b)=>Number(b.startsWith('weapon:'))-Number(a.startsWith('weapon:')));
  for(const key of all){
    const [kind,type]=key.split(':'),english=key==='ammo:pistol';
    if(kind==='health')await qa('reduced',true);
    const hint=await aim(key,english);assert.match(hint,english?/F4Buy/:/EКупить/);
    const quote=await qa('productQuote',1,key),before=await qa('productState');
    assert.equal(quote.available,true,key);
    const code=english?'F4':'KeyE';
    if(key==="weapon:mine"||key==="weapon:trap"){
       const layoutKey=key==="weapon:mine"?"e":"у";
       await page.evaluate(key=>{for(const [type,repeat] of [["keydown",false],["keydown",true],["keyup",false]])document.dispatchEvent(new KeyboardEvent(type,{code:"KeyE",key,repeat,bubbles:true,cancelable:true}));},layoutKey);
       console.log("Physical KeyE layout fixture",layoutKey);
     }else{await page.keyboard.down(code);await page.keyboard.down(code);await page.keyboard.up(code);}
    const after=await qa('productState');assert.equal(after.cash,before.cash-quote.price,key);
    assert.equal(after.active,0);assert.ok(!after.open&&!after.paused&&after.locked);
    assert.deepEqual(after.stock,{...before.stock,[key]:before.stock[key]-1});
    const label=(await qa('products'))[0].labels.find(l=>l.key===key);
    assert.equal(label.count,after.stock[key]);assert.equal(label.price,quote.price);
    if(kind==='health')assert.equal(after.hp,80);
    if(kind==='weapon')assert.equal(after.weapons.filter(w=>w.type===type&&!w.assistanceOnly).length,1);
    if(kind==='ammo')assert.equal(after.weapons.find(w=>w.type===type).reserve,before.weapons.find(w=>w.type===type).reserve+quote.amount);
    console.log('Direct purchase PASS',key,quote.price);
  }
  assert.equal((await qa('historyState')).length,18);
  await reject('weapon:smg',/уже|куплено|куплен|имеется|есть/i);
  await reject('ammo:pistol',/Sold out/,true);
  await qa('productRestock',1);
  const refreshed=(await qa('products'))[0];
  assert.deepEqual(refreshed.stock,refreshed.capacity);assert.ok(refreshed.labels.every(l=>l.count===refreshed.stock[l.key]));
  await qa('reduced',false);await qa('doorLocale',false);
  for(const quality of ['low','medium','high']){
   await qa('keeperQuality',quality);await qa('aimProduct',1,'ammo:pistol');
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const stats=await qa('keeperQualityState');assert.equal(stats.quality,quality);assert.ok(stats.calls>0&&stats.triangles>0);
   console.log('Shop products quality',JSON.stringify(stats));
  }
  if(!process.env.SHOP_SKIP_SCREENSHOTS){
   await qa('keeperQuality','low');await qa('aimProduct',1,'ammo:pistol');
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   await page.screenshot({path:join(out,'physical-product.png'),timeout:60000,animations:'disabled'});
   await qa('atCounter',1);await page.keyboard.press('KeyE');await page.locator('#shop-screen').waitFor({state:'visible'});
   await page.screenshot({path:join(out,'physical-product-catalog.png'),timeout:60000,animations:'disabled'});
   await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement);
  }
  assert.deepEqual(errors,[]);
  console.log('Shop physical products PASS (18 SKU placements, localized stable labels, occlusion, E/F4, purchase guards, restock, repeat visit)');
   const guide=await qa('shopGuideProbe');
   assert.ok(guide.outside.hidden&&!guide.entry.hidden&&guide.entry.remaining===6);
   assert.match(guide.entry.text,/E .*У/);assert.ok(guide.entry.text.includes("У торговца: подойдите к стойке и нажмите E / У."));assert.ok(!guide.early.hidden&&guide.pause.hidden&&!guide.resume.hidden);
   assert.ok(guide.expired.hidden&&guide.stay.hidden&&guide.exit.hidden&&!guide.again.hidden&&guide.again.remaining===6&&guide.left.hidden);
   assert.match(guide.remap.text,/Press F4 to buy/);assert.ok(guide.remap.text.includes("At the counter: approach the merchant and press F4."));assert.match(guide.english.text,/Press E .*У/);assert.ok(guide.english.text.includes("At the counter: approach the merchant and press E / У."));
   console.log('Shop entry guide PASS (6 seconds, pause, reentry, RU/EN, F4)',JSON.stringify(guide));
   const viewport=page.viewportSize();
   for(const size of [viewport,{width:1280,height:720},{width:960,height:540}]){
     await page.setViewportSize(size);await qa('shopGuideView');
     const bounds=()=>page.evaluate(()=>{const g=document.getElementById('shop-guide'),i=document.getElementById('shop-interact'),r=g.getBoundingClientRect(),q=i.getBoundingClientRect();return {hidden:g.hidden,top:r.top,bottom:r.bottom,center:(r.top+r.bottom)/2,x:(r.left+r.right)/2,guideHeight:r.height,lineCounts:[...g.children].map(e=>{const range=document.createRange();range.selectNodeContents(e);return range.getClientRects().length;}),overflow:g.scrollWidth>g.clientWidth,interactionHidden:i.hidden,interactionTop:q.top,interactionBottom:q.bottom,h:innerHeight,w:innerWidth};});
     const entry=await bounds();assert.ok(!entry.hidden&&entry.top>=entry.h*.49&&entry.center>=entry.h*.53&&entry.center<=entry.h*.62&&Math.abs(entry.x-entry.w/2)<1&&entry.lineCounts.every(n=>n===1)&&!entry.overflow,JSON.stringify(entry));
     if(size===viewport&&!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'shop-guide-entry.png'),timeout:60000});
     assert.ok(await qa('aimProduct',1,'weapon:mine'));
     const focus=await bounds();assert.ok(!focus.hidden&&!focus.interactionHidden&&focus.bottom<focus.interactionTop,JSON.stringify(focus));
     if(size===viewport&&!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'shop-guide-product.png'),timeout:60000});
     console.log('Shop guide position PASS',JSON.stringify({entry,focus}));
   }
   await page.setViewportSize(viewport);
  await qa('keeperQuality','low');await qa('doorLocale',false);
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  const reset=await qa('products');assert.ok(reset.every(s=>s.labels.every(l=>l.count===s.capacity[l.key]&&l.revision===1)));
  assert.equal((await qa('productState')).selected,null);console.log('Shop physical products reload PASS');
  if(fullShop){
   await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
  }
 }
 if(itemsOnly||economyOnly||cartOnly||process.env.SHOP_ACCESS_ONLY||process.env.SHOP_SHOOT_ONLY){assert.deepEqual(errors,[]);}
 else if(process.env.SHOP_VIEW_ONLY){
  const results=await page.evaluate(()=>{window.__shopQA.setup();return window.__shopQA.viewClearanceProbe();});
  const counts={cases:results.length,initialCollision:results.filter(r=>!r.before).length,visible:results.filter(r=>r.visible).length,retracted:results.filter(r=>r.visible&&r.shifted).length,stowed:results.filter(r=>!r.visible).length};
  console.log('Shop first-person clearance',JSON.stringify(counts));
  assert.equal(results.length,152);assert.ok(counts.initialCollision>0&&counts.visible>0&&counts.retracted>0);
  assert.ok(results.every(r=>r.clear&&r.restored),JSON.stringify(results.filter(r=>!r.clear||!r.restored)));
  assert.ok(results.filter(r=>r.name==='center'&&r.type==='pistol'&&!r.aim).every(r=>r.visible));
  for(const name of ['register','shelf','center']){
    await page.evaluate(name=>window.__shopQA.viewClearanceShot(name),name);
    await page.waitForTimeout(300);
    await page.screenshot({path:join(out,'shop-view-'+name+'.png')});
  }
  assert.deepEqual(errors,[]);console.log('Shop first-person clearance PASS');
 }else if(process.env.SHOP_COLLISION_ONLY){
  const results=await page.evaluate(()=>{window.__shopQA.setup();return window.__shopQA.collisionProbe();});
  console.log('Shop collision probe',JSON.stringify(results));
  assert.equal(results.length,1);
  for(const r of results){
    assert.equal(r.animalCases,75);assert.ok(r.blocks.every(v=>v<1));assert.equal(r.entrance,1);assert.equal(r.exit,1);
    assert.ok(r.maxY<=r.roof+1e-8);assert.ok(Math.abs(r.landed-r.floor)<1e-8&&r.grounded);assert.ok(r.knockX>0&&r.knockX<2.48+1e-5);
  }
  assert.deepEqual(errors,[]);console.log('Shop collision PASS');
 }else if(process.env.SHOP_RESTART_ONLY){
  const count=()=>page.evaluate(()=>window.__shopQA.keeperCount());
  const state=()=>page.evaluate(()=>window.__shopQA.restartState());
  const verify=async()=>{
   assert.deepEqual(await page.evaluate(()=>window.__shopQA.historyState()),[]);
   assert.deepEqual(await count(),{roots:1,shops:1,unique:1});
   const s=await state();assert.equal(s.started,true);assert.equal(s.over,false);assert.equal(s.shopOpen,false);assert.equal(s.active,0);assert.equal(s.cash,0);assert.equal(s.hp,100);const economy=await page.evaluate(()=>window.__shopQA.economyState());assert.deepEqual(economy.trophies,{});assert.equal(economy.reputation,0);
   assert.ok(s.doors.every(d=>d.angle===Math.PI/2&&d.target===Math.PI/2&&!d.blocked),JSON.stringify(s));
   assert.ok(s.keepers.every(k=>k.mode==='idle'),JSON.stringify(s));
   const products=await page.evaluate(()=>window.__shopQA.products());assert.equal(products.length,1);assert.ok(products.every(p=>p.labels.length===18&&p.labels.every(l=>l.count===p.capacity[l.key]&&l.revision===1)&&JSON.stringify(p.stock)===JSON.stringify(p.capacity)));assert.equal(await page.evaluate(()=>window.__shopQA.productState().selected),null);
   const ks=await page.evaluate(()=>window.__shopQA.keepers());assert.ok(ks.every(k=>k.localCorrect&&k.bodyCollision<1));
  };
  const enter=async()=>{
   await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
   await page.locator('[data-action="choose-start"]').click();
   await page.waitForFunction(()=>!!document.pointerLockElement);
   await verify();
  };
  const makeTrade=async()=>{await page.evaluate(()=>{const q=window.__shopQA;q.setup();q.productFixture(1,"ammo:pistol",{cash:1000});q.doorLocale(false);});assert.ok(await page.evaluate(()=>window.__shopQA.atCounter(1)));await page.keyboard.press("KeyE");await page.locator("#shop-screen").waitFor({state:"visible"});await page.locator("[data-item=\"ammo:pistol\"]").click();await page.locator("[data-kind=ammo]").click();assert.equal((await page.evaluate(()=>window.__shopQA.historyState())).length,1);await page.keyboard.press("Escape");await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);};
  await verify();await makeTrade();
  await page.evaluate(()=>{window.__shopQA.setup();window.__shopQA.restartFixture();document.exitPointerLock();});
  await page.locator('#pause-screen').waitFor({state:'visible'});
  await page.locator('#restart-btn').click();
  await page.locator('[data-action="confirm-reload"]').click();
  await enter();console.log('Shop restart via pause menu PASS');
  await makeTrade();
  const dead=await page.evaluate(()=>{window.__shopQA.setup();window.__shopQA.restartFixture();return window.__shopQA.restartDeath();});assert.deepEqual(dead,{over:true,hp:0,cinematic:false});
  await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
  await page.locator('#new-hunt-btn').click();await enter();
  console.log('Shop restart after death PASS');assert.deepEqual(errors,[]);
 }else if(process.env.SHOP_RENDER_ONLY){
  const qa=(name,...args)=>page.evaluate(([name,args])=>window.__shopQA[name](...args),[name,args]);
  await qa('setup');
  const first=await qa('renderIntegrity');
  verifyShelfRender(first);
  if(process.env.SHOP_HARDWARE){assert.equal(first.msaa,true);assert.ok(first.glSamples>=2);assert.ok(!/swiftshader|software|basic render/i.test(first.gpu));}
  console.log('Shop shelf geometry and label filtering PASS',JSON.stringify({gpu:first.gpu,msaa:first.msaa,glSamples:first.glSamples,shops:first.shops.map(s=>({id:s.id,boards:s.boards.length,labels:s.textures.length}))}));
  for(const quality of ['low','medium','high','ultra']){
   await qa('archQuality',quality);
   for(const [i,offset] of [-.04,0,.04].entries()){
    await qa('renderView',1,offset,-1);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'shelf-'+quality+'-'+i+'.png'),timeout:60000});
   }
   const state=await qa('renderIntegrity');
   if(quality!=='low'){assert.ok(state.post.post.edgeAA>0,JSON.stringify(state.post));if(process.env.SHOP_HARDWARE)assert.ok(state.post.sceneMSAA>=2,JSON.stringify(state.post));}
   console.log('Shop render quality',quality,JSON.stringify({passes:state.post.passes,sceneMSAA:state.post.sceneMSAA,post:state.post.post,msaa:state.msaa,gpu:state.gpu}));
  }
  for(const {id} of startSites){
   await qa('archQuality','medium');await qa('archView',id,'interior');
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'render-interior-'+id+'.png'),timeout:60000});
  }
  assert.deepEqual(errors,[]);console.log('Shop render focused browser PASS');
 }else if(process.env.SHOP_ARCH_ONLY){
  const read=()=>page.evaluate(()=>window.__shopQA.architecture(true));
  await page.evaluate(()=>{const q=window.__shopQA;q.setup();q.resetDoors();q.doorLocale(false);});
  const ru=await read();
  assert.deepEqual(ru.map(s=>s.profile),['armorer']);
  assert.deepEqual(ru.map(s=>s.roof),['shop-roof-gable']);
  assert.ok(ru[0].roofSize.every(v=>Number.isFinite(v)&&v>0));
  assert.equal(new Set(ru[0].display.map(d=>d.name)).size,8);
  for(const s of ru){
   assert.equal(s.signs.length,4);assert.ok(s.signs.every(a=>a.language==='ru'&&/[А-ЯЁ]/i.test(a.heading)));
   assert.equal(s.display.length,8);assert.ok(s.display.every(d=>d.known&&!d.intersectsKeeper),JSON.stringify(s.display));
   assert.ok(s.detail>0&&s.roofParts>=3);
   assert.deepEqual(s.aisle,[1,1,1],JSON.stringify(s.aisle));assert.equal(s.shelfBlocked,true);
  }
  for(const art of await page.evaluate(()=>window.__shopQA.art())){
   assert.ok(art.stock.length===18);assert.ok(art.stock.includes('shop-stock-ammo-pistol'));assert.ok(art.stock.includes('shop-stock-health-medkit'));assert.equal(art.displays.length,8);assert.ok(art.batches>0);
  }
  for(const w of await page.evaluate(()=>window.__shopQA.walls())){assert.ok(w.door<1);assert.ok(w.back<1&&w.side<1);assert.equal(w.ray,'structure');assert.deepEqual(w.around,[1,1,1]);}
  await page.evaluate(()=>window.__shopQA.doorLocale(true));const en=await read();
  for(let i=0;i<ru.length;i++){
   for(let j=0;j<4;j++){const a=ru[i].signs[j],b=en[i].signs[j];assert.equal(a.mesh,b.mesh);assert.equal(a.texture,b.texture);assert.equal(b.revision,a.revision+1);assert.equal(b.language,'en');assert.ok(!/[А-ЯЁ]/i.test(b.heading)&&a.hash!==b.hash,JSON.stringify({a,b}));}
   assert.deepEqual(en[i].stock,ru[i].stock);
  }
  await page.evaluate(()=>window.__shopQA.doorLocale(true));assert.deepEqual((await read()).map(s=>s.signs),en.map(s=>s.signs));
  await page.evaluate(()=>window.__shopQA.doorLocale(false));const back=await read();
  for(let i=0;i<ru.length;i++)for(let j=0;j<4;j++){const a=ru[i].signs[j],b=back[i].signs[j];
     assert.equal(b.heading,a.heading);assert.equal(b.language,a.language);assert.equal(b.mesh,a.mesh);assert.equal(b.texture,a.texture);
     // Hardware Canvas2D can change raster backends after repeated getImageData.
     // Compare every sampled red pixel (the original hash channel), not just text.
     assert.equal(b.pixels.length,a.pixels.length);let maxDelta=0,totalDelta=0;
     for(let k=0;k<a.pixels.length;k++){const delta=Math.abs(a.pixels[k]-b.pixels[k]);maxDelta=Math.max(maxDelta,delta);totalDelta+=delta;}
     const meanDelta=totalDelta/a.pixels.length;assert.ok(maxDelta<=2&&meanDelta<=.05,JSON.stringify({name:a.name,maxDelta,meanDelta}));console.log('Shop sign RU roundtrip',a.name,maxDelta,meanDelta);assert.equal(back[i].signs[j].revision,en[i].signs[j].revision+1);}
  console.log('Shop architecture locale PASS 4 signs, stable resources');
  for(const {id} of ru){
   await page.evaluate(id=>{const q=window.__shopQA;q.archQuality('low');q.archFar(id);},id);
   assert.equal((await read())[id-1].detailHidden,true);
   await page.evaluate(id=>{const q=window.__shopQA;q.archView(id,'interior');q.archQuality('low');},id);
   assert.equal((await read())[id-1].detailVisible,true);assert.equal((await page.evaluate(()=>window.__shopQA.archLight())).visible,false);
   const light=await page.evaluate(id=>{const q=window.__shopQA;q.archQuality('medium');q.archView(id,'interior');return q.archLight();},id);
   assert.equal(light.visible,true);assert.equal(light.site,id);assert.deepEqual(light.actual,light.pos);
   await page.evaluate(id=>{const q=window.__shopQA;q.archView(id,'exterior');return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},id);
   assert.equal((await page.evaluate(()=>window.__shopQA.archLight())).visible,false);
   if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'architecture-exterior-'+id+'.png'),timeout:60000,animations:'disabled'});
   await page.evaluate(id=>{const q=window.__shopQA;q.archView(id,'interior');return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},id);
   if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'architecture-interior-'+id+'.png'),timeout:60000,animations:'disabled'});
   const high=await page.evaluate(id=>{const q=window.__shopQA;q.archQuality('high');q.archView(id,'interior');return q.archLight();},id);
   assert.equal(high.visible,true);assert.equal(high.site,id);
   console.log('Shop architecture PASS',id,JSON.stringify({profile:ru[id-1].profile,roof:ru[id-1].roof,roofSize:ru[id-1].roofSize,displays:ru[id-1].display.map(d=>d.name),signs:ru[id-1].signs.map(a=>a.heading),detail:ru[id-1].detail}));
  }
  assert.deepEqual(errors,[]);console.log('Shop architecture focused browser PASS');
 }else{
 const q=()=>page.evaluate(()=>window.__shopQA.snapshot());
 await page.evaluate(()=>{window.__shopQA.setup();window.__shopQA.resetDoors();window.__shopQA.move(1,'front');});
 const sites=await page.evaluate(()=>window.__shopQA.sites());
 assert.deepEqual(sites.map(s=>s.id),[1]);
 for(const art of await page.evaluate(()=>window.__shopQA.art())){
  assert.ok(art.stock.length===18);assert.ok(art.stock.includes('shop-stock-ammo-pistol'));assert.ok(art.stock.includes('shop-stock-health-medkit'));assert.equal(art.displays.length,8);assert.ok(art.batches>0);
 }
 for(const w of await page.evaluate(()=>window.__shopQA.walls())){assert.ok(w.door<1);assert.ok(w.back<1&&w.side<1);assert.equal(w.ray,'structure');assert.deepEqual(w.around,[1,1,1]);}
 if(!process.env.SHOP_DOORS_ONLY&&!process.env.SHOP_GPS_ONLY){
  const keepers=()=>page.evaluate(()=>window.__shopQA.keepers());
  const initial=await keepers();assert.equal(initial.length,1);assert.deepEqual(await page.evaluate(()=>window.__shopQA.keeperCount()),{roots:1,shops:1,unique:1});
  for(const k of initial){assert.ok(k.meshes===7&&k.triangles>1000&&k.triangles<30000,JSON.stringify(k));assert.ok(k.localCorrect);assert.ok(Math.abs(k.feet)<.015,JSON.stringify(k));assert.ok(k.bodyCollision<1);assert.ok(Math.abs(k.counterHeight-1.02)<1e-8);}
  for(const {id} of sites)for(const english of [false,true]){
   await page.evaluate(id=>{const q=window.__shopQA;q.keeperView(id,-.7);q.reduced(false);q.keeperTick(40);},id);
   let a=(await keepers())[id-1];assert.ok(a.attention>.9&&a.look<-.1,JSON.stringify(a));assert.ok(a.localCorrect);
   await page.evaluate(id=>{const q=window.__shopQA;q.keeperView(id,.7);q.keeperTick(40);},id);
   let b=(await keepers())[id-1];assert.ok(b.look>.1&&b.localCorrect);assert.notDeepEqual(a.tip,b.tip);assert.notDeepEqual(a.hand,b.hand);
   await page.evaluate(id=>{const q=window.__shopQA;q.keeperView(id);q.reduced(true);q.keeperTick(1);},id);
   a=(await keepers())[id-1];
   await page.evaluate(()=>window.__shopQA.keeperTick(40));b=(await keepers())[id-1];assert.deepEqual(a.tip,b.tip);assert.deepEqual(a.hand,b.hand);
   await page.evaluate(({id,english})=>{const q=window.__shopQA;q.reduced(false);q.doorLocale(english);q.keeperView(id);q.keeperTick(30);},{id,english});
   a=(await keepers())[id-1];const clearance=await page.evaluate(id=>window.__shopQA.keeperClearance(id),id);assert.equal(clearance.counterVertices,0,JSON.stringify(clearance));assert.equal(clearance.wallVertices,0,JSON.stringify(clearance));assert.ok(clearance.support<.075,JSON.stringify(clearance));assert.match(a.hint,english?/Armorer: trade/:/Оружейник: торговать/);
   if(!process.env.SHOP_SKIP_SCREENSHOTS){
    if(id===1)await page.evaluate(()=>window.__shopQA.keeperQuality('medium'));await page.evaluate(id=>window.__shopQA.keeperView(id,0,-3.67),id);
    await page.screenshot({path:join(out,'keeper-'+id+(english?'-en':'')+'.png'),timeout:60000,animations:'disabled'});
    if(id===1)await page.evaluate(()=>window.__shopQA.keeperQuality('low'));
   }
   await page.keyboard.press(english?'F4':'KeyE');await page.locator('#shop-screen').waitFor({state:'visible'});assert.equal((await q()).active,id);
   b=(await keepers())[id-1];assert.equal(b.mode,'trade');assert.ok(b.localCorrect);assert.notDeepEqual(a.hand,b.hand);a=b;const greetingClearance=await page.evaluate(id=>window.__shopQA.keeperClearance(id),id);assert.equal(greetingClearance.counterVertices,0,JSON.stringify(greetingClearance));assert.equal(greetingClearance.wallVertices,0,JSON.stringify(greetingClearance));
   await page.evaluate(()=>window.__shopQA.keeperTick(40));b=(await keepers())[id-1];assert.equal(a.time,b.time);assert.deepEqual(a.tip,b.tip);
   const before=await page.evaluate(()=>window.__shopQA.position());
   await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);
   assert.deepEqual(await page.evaluate(()=>window.__shopQA.position()),before);
   b=(await keepers())[id-1];assert.ok(b.mode==='farewell'||b.mode==='idle');
   const release=await page.evaluate(id=>{const h=window.__shopQA,frames=[];for(let i=0;i<8;i++){h.keeperTick(5);frames.push(h.keeperClearance(id));}return frames;},id);
   for(const c of release){assert.equal(c.counterVertices,0,JSON.stringify(c));assert.equal(c.wallVertices,0,JSON.stringify(c));}
   console.log('Shopkeeper PASS',id,JSON.stringify({name:b.name,triangles:b.triangles,meshes:b.meshes,bounds:b.bounds,feet:b.feet,bodyCollision:b.bodyCollision,clearance,greetingClearance}));
  }
  await page.evaluate(()=>{const q=window.__shopQA;q.doorLocale(false);q.move(1,'front');q.keeperTick(50);});
  const far1=await keepers();await page.evaluate(()=>window.__shopQA.keeperTick(50));const far2=await keepers();
  for(let i=0;i<initial.length;i++){assert.ok(far2[i].updates-far1[i].updates<8);assert.ok(far2[i].attention<.1);}
  if(process.env.SHOP_NPC_ONLY){
   // Exercise actual renderer across all three quality settings. These are
   // software-render observations, not a hardware FPS claim.
   for(const quality of ['low','medium','high']){
    await page.evaluate(q=>{const h=window.__shopQA;h.keeperQuality(q);h.keeperView(1);return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},quality);
    const stats=await page.evaluate(()=>window.__shopQA.keeperQualityState());assert.equal(stats.quality,quality);assert.ok(stats.calls>0&&stats.triangles>0,JSON.stringify(stats));console.log('Shopkeeper quality',JSON.stringify(stats));
   }
   await page.evaluate(()=>window.__shopQA.keeperQuality('low'));
   await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
   assert.deepEqual(await page.evaluate(()=>window.__shopQA.keeperCount()),{roots:1,shops:1,unique:1});
   assert.ok((await keepers()).every(k=>k.mode==='idle'&&k.localCorrect));console.log('Shopkeeper reload PASS');
  }
  assert.deepEqual(errors,[]);console.log('Shopkeeper focused browser PASS');
 }
 if(!process.env.SHOP_NPC_ONLY){
 if(!process.env.SHOP_GPS_ONLY){
  const open=(r,sign)=>assert.ok(Math.abs(r.angle-sign*Math.PI/2)<1e-6,JSON.stringify(r));
  const closed=r=>assert.equal(r.angle,0,JSON.stringify(r));
  for(const {id} of sites)for(const mode of ['standard','remapped','reduced']){
   // Drive the real document input handlers and simulation in one bounded
   // browser evaluation, without wall-clock frame drift between key events.
   const t=await page.evaluate(({id,mode})=>{
    const q=window.__shopQA,key=mode==='remapped'?'F4':'KeyE';
    q.resetDoors();q.move(id,'front');q.reduced(mode==='reduced');q.doorLocale(mode==='remapped');
    const fire=(type,code)=>document.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
    const press=code=>{fire('keydown',code);fire('keyup',code);};
    const step=(n,goal)=>q.advance(id,n,goal);
    const walk=(code,n,goal)=>{fire('keydown',code);try{return step(n,goal);}finally{fire('keyup',code);}};
    const traces={};
    traces.closedOutside=walk('KeyW',40);
    traces.hintOutside=document.getElementById('shop-interact').textContent;
    if(mode==='remapped'){press('KeyE');traces.remappedE=step(10);}
    press(key);traces.opening=step(3);
    traces.enter=walk('KeyW',55,{axis:'z',sign:-1,value:1.75});
    traces.openInside=step(40);traces.autoTrade=q.snapshot().shop;
    // Stand inside the sweep of the right-hand 1.55 m leaf.
    traces.closeToLeaf=walk('KeyS',20,{axis:'z',sign:1,value:2.70});
    traces.right=walk('KeyD',20,{axis:'x',sign:1,value:.61});
    press(key);traces.safetyReverse=step(100);
    traces.clearLeaf=walk('KeyW',20,{axis:'z',sign:-1,value:1.28});
    traces.aside=walk('KeyD',40,{axis:'x',sign:1,value:2.05});
    traces.nearFrame=walk('KeyS',35,{axis:'z',sign:1,value:2.65});
    press(key);traces.closedInside=step(40);
    traces.center=walk('KeyA',40,{axis:'x',sign:-1,value:.1});
    traces.blockInside=walk('KeyS',40);
    traces.hintInside=document.getElementById('shop-interact').textContent;
    press(key);traces.exit=walk('KeyS',55,{axis:'z',sign:1,value:5.2});
    traces.openOutside=step(40);traces.shop=q.snapshot().shop;
    // Animal passage and occupied-door reversal are tested by accessProbe.
    q.reduced(false);
    q.resetDoors();q.move(id,'front');
    fire('keydown','ShiftLeft');traces.sprint=walk('KeyW',40);
    fire('keydown','Space');fire('keyup','Space');traces.jump=walk('KeyW',50);
    fire('keyup','ShiftLeft');
    q.move(id,'front');fire('keydown','KeyD');fire('keydown','ShiftLeft');
    traces.diagonal=walk('KeyW',12);
    fire('keyup','KeyD');fire('keyup','ShiftLeft');
    q.move(id,'front');fire('keydown','KeyA');fire('keydown','ShiftLeft');
    traces.diagonalOther=walk('KeyW',12);fire('keyup','KeyA');fire('keyup','ShiftLeft');
    q.move(id,'front');traces.contact=walk('KeyW',40);
    press(key);traces.rapidStart=step(3);
    document.dispatchEvent(new KeyboardEvent('keydown',{code:key,repeat:true,bubbles:true,cancelable:true}));
    traces.held=step(2);press(key);traces.rapidClose=step(30);
    press(key);press(key);press(key);traces.rapidOpen=step(40);
    traces.rapidEnter=walk('KeyW',40,{axis:'z',sign:-1,value:1.75});
    q.reduced(mode==='reduced');
    return traces;
   },{id,mode});
   for(const [name,r] of Object.entries(t))if(r&&typeof r==='object'&&'overlap' in r){
    assert.equal(r.overlap,false,id+' '+name+' '+JSON.stringify(r));
    assert.equal(r.visualMismatch,false,id+' '+name);
   }
   closed(t.closedOutside);assert.ok(t.closedOutside.z>=3.95&&t.closedOutside.z<4.01,JSON.stringify(t));
   const hint=mode==='remapped'?/F4.*Open door/:/E.*Открыть дверь/;
   assert.match(t.hintOutside,hint);if(mode==='remapped')closed(t.remappedE);
   if(mode!=='reduced')assert.ok(t.opening.angle>0&&t.opening.angle<Math.PI/2,JSON.stringify(t.opening));
   open(t.openInside,1);assert.ok(t.enter.z<2&&t.enter.z>.6,JSON.stringify(t.enter));assert.equal(t.autoTrade,false);
   open(t.safetyReverse,1);assert.ok(t.safetyReverse.minAngle<Math.PI/2,JSON.stringify(t.safetyReverse));
   assert.ok(t.aside.x>=2&&t.aside.x<3,JSON.stringify(t.aside));
   assert.ok(t.nearFrame.z>=2.6&&t.nearFrame.z<3.1,JSON.stringify(t.nearFrame));
   closed(t.closedInside);assert.ok(Math.abs(t.center.x)<.7,JSON.stringify(t.center));
   closed(t.blockInside);assert.ok(t.blockInside.z>2.99&&t.blockInside.z<=3.05,JSON.stringify(t.blockInside));
   assert.match(t.hintInside,hint);open(t.openOutside,-1);assert.ok(t.exit.z>4.5,JSON.stringify(t.exit));
   assert.equal(t.shop,false);
   closed(t.sprint);assert.ok(t.sprint.z>=3.95&&t.sprint.z<4.01,JSON.stringify(t.sprint));
   closed(t.jump);assert.ok(t.jump.maxHeight>.2&&t.jump.z>=3.95,JSON.stringify(t.jump));
   closed(t.diagonal);assert.ok(t.diagonal.x>.1&&t.diagonal.z>=3.75,JSON.stringify(t.diagonal));
   closed(t.diagonalOther);assert.ok(t.diagonalOther.x<-.1&&t.diagonalOther.z>=3.75,JSON.stringify(t.diagonalOther));
   assert.ok(t.rapidStart.angle>0&&t.held.angle>t.rapidStart.angle);
   closed(t.rapidClose);open(t.rapidOpen,1);assert.ok(t.rapidEnter.z<2,JSON.stringify(t.rapidEnter));
   console.log('Door contact cycle PASS',id,mode,JSON.stringify(t));
   if(!process.env.SHOP_SKIP_SCREENSHOTS){
    for(const pose of ['open','inside','closed']){
     await page.evaluate(({id,mode})=>{const q=window.__shopQA;if(mode==='closed')q.resetDoors();q.doorView(id,mode);return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},{id,mode:pose});
     await page.screenshot({path:join(out,'door-'+pose+'-centered-'+id+'-'+mode+'.png'),timeout:60000,animations:'disabled'});
    }
   }
  }
  assert.deepEqual(errors,[]);console.log('Shop door focused browser PASS');
  if(!process.env.SHOP_DOORS_ONLY)await page.evaluate(()=>{const q=window.__shopQA;q.resetDoors();q.doorLocale(false);q.reduced(false);q.move(1,'front');});
 }
 if(!process.env.SHOP_DOORS_ONLY){
 assert.equal((await q()).pickups,0);
 assert.equal((await q()).shop,false);
 assert.equal(await page.locator('#navigator').isVisible(),true);
 assert.match(await page.locator('#shop-hud').textContent(),/^Деньги: 0/);
 await page.waitForTimeout(300);
 const nav=await page.evaluate(()=>window.__shopQA.nav());assert.equal(nav.target,1);assert.match(nav.distance,/\d+ /);assert.match(nav.arrow,/rotate/);
 await page.keyboard.press('F2');const first=await page.evaluate(()=>window.__shopQA.nav());await page.keyboard.press('F2');const second=await page.evaluate(()=>window.__shopQA.nav());assert.equal(first.target,1);assert.equal(second.target,1);
 assert.equal(await page.evaluate(()=>window.__shopQA.navFallback()),nav.target);assert.equal((await page.evaluate(()=>window.__shopQA.nav())).target,1);
 const gps=()=>page.evaluate(()=>window.__shopQA.gps());
 await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().amount===1);
 let device=await gps();assert.equal(device.visible,true);assert.equal(device.weapon,false);assert.ok(device.hand&&device.sleeve);assert.equal(device.screen.target,'Лесной арсенал');assert.ok(device.revision>0);
 const revision=device.revision;await page.evaluate(()=>window.__shopQA.turn(Math.PI/2));
 device=await gps();assert.equal(device.screen.heading,'270');assert.ok(device.revision>revision);
 const stableGps=await page.evaluate(()=>{const q=window.__shopQA,yaw=q.position().yaw;q.turn(yaw);const a=q.gps();q.turn(yaw);const b=q.gps();return {a:a.revision,b:b.revision,screen:b.screen,distance:document.getElementById('nav-distance').textContent,status:document.getElementById('nav-status').textContent,heading:document.getElementById('nav-heading').textContent};});
 assert.equal(stableGps.a,stableGps.b);assert.equal(stableGps.screen.distance,stableGps.distance);assert.equal(stableGps.screen.status,stableGps.status);assert.equal(stableGps.screen.heading+'°',stableGps.heading);
 await page.keyboard.press('Shift+F2');assert.match((await gps()).screen.target,/Лагерь 1/);
 await page.keyboard.press('F2');assert.equal((await gps()).screen.target,'Лесной арсенал');
 await page.evaluate(()=>window.__shopQA.turn(0));
 if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'gps-low.png'),timeout:60000,animations:'disabled'});
 await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().amount===0);assert.equal((await gps()).weapon,true);
 await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().visible);
 const ammo=(await gps()).ammo;
 await page.mouse.click(640,360);
 const dismissed=await gps();
 assert.equal(dismissed.visible,false);assert.equal(dismissed.weapon,true);assert.equal(dismissed.ammo,ammo);
 // The GPS dismiss click leaves the magazine full. Exercise a separate valid input before the reload check.
 await page.mouse.down({button:'right'});
 try{await page.mouse.click(640,360);}finally{await page.mouse.up({button:'right'});}
 assert.equal((await gps()).ammo,ammo-1);
 await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().visible);
 await page.keyboard.press('KeyR');await page.waitForFunction(()=>window.__shopQA.gps().reloading);assert.equal((await gps()).visible,false);
 await page.waitForFunction(()=>!window.__shopQA.gps().reloading);
 await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().visible);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>window.__shopQA.snapshot().paused);assert.equal((await gps()).visible,false);
 await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);
 if(process.env.SHOP_GPS_ONLY){
  await page.evaluate(()=>{window.__shopQA.view('exterior');window.__shopQA.gpsExtra();});
  await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().amount===1);assert.equal((await gps()).screen.target,'Forest Arsenal');
  await page.screenshot({path:join(out,'gps-medium-en.png'),timeout:60000,animations:'disabled'});
  const pos=await q();await page.keyboard.down('KeyS');await page.waitForFunction(p=>Math.hypot(window.__shopQA.snapshot().x-p.x,window.__shopQA.snapshot().z-p.z)>.1,pos);await page.keyboard.up('KeyS');assert.equal((await gps()).visible,true);
  await page.mouse.down({button:'right'});await page.waitForFunction(()=>!window.__shopQA.gps().visible);await page.mouse.up({button:'right'});assert.equal((await gps()).weapon,true);
  await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().visible);await page.keyboard.press('Digit2');await page.waitForFunction(()=>!window.__shopQA.gps().visible);assert.equal((await gps()).weapon,true);
  await page.keyboard.press('Shift+F3');assert.equal(await page.locator('#nav-distance').isVisible(),true);assert.equal((await gps()).visible,false);
  await page.keyboard.press('Shift+F3');assert.equal(await page.locator('#nav-distance').isVisible(),false);
  await page.evaluate(()=>window.__shopQA.gpsLow());
  await page.keyboard.press('F3');await page.waitForFunction(()=>window.__shopQA.gps().amount===1);assert.equal((await gps()).screen.target,'Лесной арсенал');
  await page.screenshot({path:join(out,'gps-low-exterior.png'),timeout:60000,animations:'disabled'});
  assert.deepEqual(errors,[]);console.log('GPS focused browser PASS');
 }else{
 assert.equal(await page.evaluate(()=>window.__shopQA.blocked()),false);
 await page.evaluate(()=>window.__shopQA.kill());
 let s=await q();assert.equal(s.cash,100);assert.equal(s.kills,1);assert.equal(s.pickups,0);
 const reserve=s.reserve;
 if(!process.env.SHOP_SKIP_SCREENSHOTS){
 await page.evaluate(()=>{window.__shopQA.view('exterior');return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 await page.screenshot({path:join(out,'shop-building.png'),timeout:60000,animations:'disabled'});

 }
 const door=id=>page.evaluate(id=>window.__shopQA.door(id),id);
 const position=()=>page.evaluate(()=>window.__shopQA.position());
 const enter=async id=>{
  const site=sites[id-1];await page.evaluate(id=>window.__shopQA.move(id,'front'),id);
  assert.ok((await door(id)).player<1);assert.equal((await door(id)).ray,'structure');
  await page.keyboard.down('KeyW');await page.waitForFunction(z=>window.__shopQA.snapshot().z<z+4.05,site.z);await page.keyboard.up('KeyW');
  const blocked=await q();assert.ok(blocked.z>=site.z+3.94&&!blocked.shop&&!blocked.blocked);
  await page.evaluate(id=>window.__shopQA.move(id,'handle'),id);
  await page.waitForFunction(()=>!document.getElementById('shop-interact').hidden);
  await page.keyboard.press('KeyE');await page.waitForFunction(id=>Math.abs(Math.abs(window.__shopQA.door(id).angle)-Math.PI/2)<1e-6,id);
  const opened=await door(id);assert.equal(opened.player,1);assert.equal(opened.animal,1);assert.equal(opened.ray,null);
  await page.keyboard.down('KeyA');await page.waitForFunction(x=>window.__shopQA.snapshot().x<x+.3,site.x);await page.keyboard.up('KeyA');
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'door-open-'+id+'.png'),timeout:60000,animations:'disabled'});
  await page.keyboard.down('KeyW');await page.waitForFunction(z=>window.__shopQA.snapshot().z<z-2.85,site.z);await page.keyboard.up('KeyW');
  assert.equal((await q()).shop,false);assert.equal((await q()).blocked,false);
  const safe=await page.evaluate(id=>window.__shopQA.safety(id),id);assert.equal(safe.hp,safe.originalHp);
  if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'shop-interior-'+id+'.png'),timeout:60000,animations:'disabled'});
  await page.keyboard.press('KeyE');await page.locator('#shop-screen').waitFor({state:'visible'});assert.equal((await q()).active,id);
 };
 const close=async viaEscape=>{const before=await position();if(viaEscape)await page.keyboard.press('Escape');else await page.locator('#shop-close').click();await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__shopQA.snapshot().paused);assert.deepEqual(await position(),before);assert.equal((await q()).shop,false);};
 const leave=async id=>{const site=sites[id-1];await page.keyboard.down('KeyS');await page.waitForFunction(z=>window.__shopQA.snapshot().z>z+4.8,site.z);await page.keyboard.up('KeyS');assert.equal((await q()).blocked,false);await page.keyboard.down('KeyD');await page.waitForFunction(x=>window.__shopQA.snapshot().x>x+1.6,site.x);await page.keyboard.up('KeyD');await page.keyboard.press('KeyE');await page.waitForFunction(id=>Math.abs(window.__shopQA.door(id).angle)<1e-6,id);assert.ok((await door(id)).player<1);};
 await enter(1);
 assert.equal((await q()).paused,true);
 assert.equal(await page.locator('#shop-items [data-item]').count(),18);
 assert.equal(await page.locator('[data-item="ammo:smg"]').getAttribute('data-unavailable'),'shopRequiresWeapon');
 await page.locator('[data-item="weapon:smg"]').click();assert.equal(await page.locator('[data-item="weapon:smg"]').getAttribute('data-unavailable'),'shopNoMoney');assert.equal(await page.locator('#shop-detail [data-go=buy]').count(),0);
 await page.locator('[data-category=ammo]').click();assert.equal(await page.locator('[data-kind=weapon]').count(),0);
 await page.locator('#shop-search').fill('zzzz');assert.equal(await page.locator('.shop-empty').count(),1);await page.locator('#shop-search').fill('');
 await page.locator('[data-kind=ammo][data-type=pistol]').click();
 s=await q();assert.equal(s.cash,65);assert.equal(s.reserve,reserve+24);
 await page.locator('[data-category=health]').click();await page.locator('[data-kind=health]').click();
 s=await q();assert.equal(s.cash,5);assert.equal(s.hp,80);
 await close(true);
 await page.waitForTimeout(500);assert.equal((await q()).shop,false);
 await page.keyboard.press('KeyE');await page.locator('#shop-screen').waitFor({state:'visible'});assert.equal((await q()).active,1);
 await close(false);await leave(1);
 await page.evaluate(()=>window.__shopQA.credit());await enter(1);
 assert.equal((await q()).active,1);
 await page.locator('[data-item="weapon:smg"]').click();
 await page.locator('[data-kind=weapon][data-type=smg]').click();
 s=await q();assert.equal(s.cash,35);assert.deepEqual(s.weapons,['pistol','smg']);
 assert.equal(await page.locator('[data-item="weapon:smg"]').getAttribute('data-unavailable'),'shopOwned');assert.equal(await page.locator('#shop-detail [data-go=buy]').count(),0);
 assert.equal(await page.locator('[data-item="ammo:smg"]').isVisible(),true);
 if(!process.env.SHOP_SKIP_SCREENSHOTS)await page.screenshot({path:join(out,'shop.png'),timeout:60000});
 await close(false);await leave(1);
 await page.evaluate(()=>window.__shopQA.reduced(true));await enter(1);await close(false);await leave(1);
 await page.evaluate(()=>window.__shopQA.reduced(false));await enter(1);await close(false);await leave(1);
 assert.deepEqual(errors,[]);
 console.log('Shop browser PASS',JSON.stringify(await q()));
 }
 }
 if(!process.env.SHOP_GPS_ONLY){
  const weapons=await page.evaluate(()=>window.__shopQA.deployFixture());
  for(const {id} of sites){
   for(const type of ['trap','mine']){
    await page.evaluate(id=>window.__shopQA.deployFacingOut(id),id);
    await page.keyboard.press('Digit'+(weapons.indexOf(type)+1));
    const before=await page.evaluate(()=>window.__shopQA.deployState());
    assert.equal(before.type,type);assert.ok(before.ammo>0);
    await page.mouse.click(640,360);
    const after=await page.evaluate(()=>window.__shopQA.deployState());
    assert.deepEqual(after,before,'shop '+id+' '+type+' must not consume ammo or deploy');
   }
  }
  // Positive control: same real mouse handler can place each item outside.
  await page.evaluate(()=>{window.__shopQA.move(1,'outside');window.__shopQA.turn(Math.PI);});
  for(const type of ['trap','mine']){
   if(type==='mine')await page.evaluate(()=>{window.__shopQA.move(1,'back');});
   await page.keyboard.press('Digit'+(weapons.indexOf(type)+1));
   const before=await page.evaluate(()=>window.__shopQA.deployState());
   await page.mouse.click(640,360);
   const after=await page.evaluate(()=>window.__shopQA.deployState());
   assert.equal(after[type],before[type]+1,JSON.stringify({before,after}));
   assert.equal(after.ammo,before.ammo-1);
  }
  assert.deepEqual(errors,[]);console.log('Shop deployables PASS (1/1, trap/mine, outdoor positive controls)');
 }
 }
}
}catch(e){await captureBrowserFailure(browser,'shop');throw e;}finally{await context.close();await browser.close();}

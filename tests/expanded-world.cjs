// Scenario for the isolated Playwright fixture in coast-browser.cjs.
const assert=require('node:assert/strict');
function probe(){
  const p=playerObj.position;
  const check=(test,why)=>{if(!test)throw Error(why);};
  const field=environment.field(),ground=environment.groundHeight;
  const outside=o=>Math.max(Math.abs(o.x),Math.abs(o.z))>200;
  const props=kind=>scene.children.filter(g=>g.userData.field===kind&&outside(g.position));
  window.islandQA={
    layout(){
      const mesh=scene.getObjectByName('forest-ground'),g=mesh.geometry;
      check(g.parameters.width===800&&g.parameters.height===800&&g.parameters.widthSegments===56,'Forest extent');
      const heights=g.attributes.position;
      let high=-Infinity,low=Infinity;
      for(let i=0;i<heights.count;i++){
        const y=heights.getZ(i);high=Math.max(high,y);low=Math.min(low,y);
      }
      check(high>4&&low>SEA_LEVEL,'Hills or submerged land');
      const woods=[0,0,0,0];
      for(const tree of _treeColliders.filter(outside)){
        const {x,z}=tree;
        woods[Math.abs(x)>Math.abs(z)?(x>0?0:1):(z>0?2:3)]++;
      }
      check(woods.every(n=>n>200),'Bare region');
      check(props('campfire').length===4&&props('tower').length===4&&props('cabin').length===4&&
        props('well').length===4&&props('feeder').length===4,'Outposts missing');
      const camps=environment.navigationCamps();
      check(camps.length===8&&shops.length===1&&shops[0].x===0&&shops[0].z===-25,'Start area');
      for(const {x,z} of camps.slice(4)){
        coastQA.view(x,z+3,0,-.08);
        const fire=props('campfire').find(g=>g.position.x===x&&g.position.z===z);
        check(fire?.children.some(o=>o.isPointLight&&o.visible),'No camp light');
      }
      return {woods,camps,high,low};
    },
    shore(){
      const boats=props('boat');
      const plants=kind=>scene.children.filter(g=>g.name.startsWith('woodland-'+kind+'-')).reduce((n,g)=>n+g.count,0);
      const rush=plants('rush'),fireweed=plants('fireweed');
      check(boats.length===12&&rush>100&&fireweed>500,'Boat or plants missing '+[boats.length,rush,fireweed]);
      check(new Set(boats.map(g=>g.children[0].geometry)).size===2,'Paint variants');
      const positions=boats.map(g=>{
        const {x,y,z}=g.position,m=g.children[0];
        check(m.material.map.image.naturalWidth&&m.geometry.userData.sections.length>50,'Unpainted hull');
        check(y>SEA_LEVEL-.02&&y<SEA_LEVEL+.4&&isBlocked(g.position,.32),'Landing '+[x,y,z]);
        const at=g.localToWorld(new THREE.Vector3(2,.44,0));
        const dir=new THREE.Vector3(-1,0,0).transformDirection(g.matrixWorld);
        const contact=field.hit(new THREE.Ray(at,dir),3);
        check(contact?.receiver.group===g,'Hull contact');
        return [x,z];
      });
      return {rush,fireweed,positions};
    },
    breakBoat(){
      const g=props('boat')[0],r=g.userData.receiver;
      check(destroyScenery({kind:'structure',receiver:r,point:g.position.clone()},new THREE.Vector3(1,0,0)),'Boat collapse');
      for(let i=0;i<80;i++)field.wind(.05,0);
      const wreck=scene.getObjectByName('field-fallen-boat');
      check(wreck.geometry.attributes.position.array.every(Number.isFinite)&&!g.parent&&
        !structureBoxes.some(c=>c.impact===r)&&!isBlocked(g.position,.32),'Blocked wreck');
    },
    ridge(){
      const sorted=_treeColliders.filter(outside).sort((a,b)=>ground(b.x,b.z)-ground(a.x,a.z));
      const tree=sorted[0],{x,z}=tree,h=ground(x,z);
      const rc=new THREE.Raycaster(new THREE.Vector3(x-1.6,h+1.72,z),new THREE.Vector3(1,0,0),0,3.2);
      const arrow=traceShot(rc,3.2,true,true),bullet=traceShot(rc,3.2,true,true,true,false,true);
      return {x,z,h,arrow:arrow.obstacle?.receiver===tree.impact,bullet:bullet.obstacle?.receiver===tree.impact};
    },
    herd(){
      // Fill the normal population away from town, then cross the island.
      coastQA.view(-355,-305,0,0);
      const cap=boarCap(P.level,CFG,SETTINGS.diff.capBonus+2);
      for(let i=boars.length;i<cap;i++)spawnBoar();
      check(boars.length===cap&&cap>=4,'Population');
      const [wounded,trapped]=boars;
      wounded.hp--;trapped.trappedBy={};
      const pinned=[wounded,trapped].map(b=>b.mesh.position.clone());
      const ids=boars.slice(),before=[P.score,P.kills,P.cash],hits=_boarMeshes.length;
      const routes=[];
      for(const [x,z] of [[376,374],[-374,370],[360,-380],[-372,-370]]){
        coastQA.view(x,z,0,0);
        const saved=boars.map(b=>b.mesh.position.clone());
        spawnBoar();
        const moved=boars.filter((b,i)=>!saved[i].equals(b.mesh.position));
        check(moved.length===1&&boars.length===cap&&boars.every((b,i)=>ids[i]===b),'Population exchange');
        const q=moved[0].mesh.position,d=Math.hypot(q.x-x,q.z-z);
        check(d>=45-1e-8&&d<=110+1e-8&&Math.abs(q.x)<=394&&Math.abs(q.z)<=394&&!isBlocked(q,.8),'Spawn ring');
        check(Math.abs(ground(q.x,q.z)-q.y)<1e-5,'Floating boar');
        check(pinned.every((q,i)=>q.equals(boars[i].mesh.position)),'Wounded or trapped boar moved');
        routes.push([x,z,d]);
      }
      // Stop midway between the first groves and the beach with a full sleeping herd.
      coastQA.view(340,100,Math.PI/2,0);
      for(const b of boars){
        const q=findSafeSpawn(p,180,238,48,.8);
        check(q,'No resting place');
        b.mesh.position.copy(q);b.syncGroundSupport();b.state=BS.IDLE;
      }
      const local=()=>boars.filter(b=>horizontalDistanceSq(p,b.mesh.position)<160**2).length;
      const counts=[local()];
      for(let i=0;i<2;i++){spawnBoar();counts.push(local());}
      trapped.trappedBy=null;
      check(_boarMeshes.length===hits&&before.every((v,i)=>[P.score,P.kills,P.cash][i]===v),'Unexpected rewards or hitboxes');
      return {routes,counts};
    },
    routes(){
      // Trace a connected path from the shop clearing, without actors in the way.
      for(const b of boars){b.removed=true;scene.remove(b.mesh);}
      boars=[];_boarMeshes=[];spawnTimer=-1e9;
      const paths=[],dirs=[[1,0],[0,1],[-1,0],[0,-1]];
      for(const [dx,dz] of dirs){
        coastQA.reset();
        const queue=[{x:0,z:0}],seen=new Set(['0,0']);
        let goal;
        for(let i=0;i<queue.length;i++){
          const a=queue[i];
          if(a.x*dx+a.z*dz===396){goal=a;break;}
          for(const [sx,sz] of dirs){
            const x=a.x+sx*4,z=a.z+sz*4,key=x+','+z;
            if(seen.has(key)||x*dx+z*dz< -8||Math.abs(x*dz-z*dx)>60)continue;
            if(playerSweep(a.x,a.z,sx*4,sz*4)<1)continue;
            seen.add(key);queue.push({x,z,prev:a});
          }
        }
        check(goal,'No path to shore '+[dx,dz]);
        const path=[];
        for(let a=goal;a.prev;a=a.prev)path.push(a);
        for(const a of path.reverse()){
          const dir=new THREE.Vector3(a.x-a.prev.x,0,a.z-a.prev.z).normalize();
          for(let j=0;j<8;j++){
            stepPlayerMotion(.5/CFG.walkSpeed,dir,CFG.walkSpeed,true);
            check(P.onGround&&Math.abs(p.y-ground(p.x,p.z)-1.72)<1e-5&&seaDepth(p)===0,'Bad support');
          }
          check(Math.hypot(a.x-p.x,a.z-p.z)<1e-5,'Blocked '+[a.x,a.z]);
        }
        paths.push({x:p.x,z:p.z,metres:path.length*4});
      }
      return paths;
    },
    sites(){
      const towers=field.towers.filter(t=>outside(t.g.position));
      for(const t of towers){
        coastQA.view(...t.entry,t.g.rotation.y,0);
        check(nearbyLadder()===t&&ladderLanding(t),'Ladder entry');
        useLadder(t);coastQA.tick(30);
        check(lookout===t&&!climb&&Math.abs(p.y-t.g.position.y-1.72-3.12)<1e-5,'Climb');
        useLadder(t);coastQA.tick(30);
        check(!lookout&&!climb&&P.onGround&&!isBlocked(p),'Descent');
      }
      for(const g of props('well')){
        const eye=g.localToWorld(new THREE.Vector3(.29,1,0));
        const ray=new THREE.Ray(eye,new THREE.Vector3(0,-1,0));
        check(!environment.groundHitDistance(ray,1.39),'Blocked well');
        const front=g.localToWorld(new THREE.Vector3(0,0,1.85));
        coastQA.view(front.x,front.z,g.rotation.y,0);
        check(nearbyWell()===g&&!isBlocked(p),'Well access');
      }
      P.hp=62;drinkWater();check(P.hp===82,'Healing');
      for(const g of props('cabin')){
        const front=g.localToWorld(new THREE.Vector3(0,0,4.2));
        coastQA.view(front.x,front.z,g.rotation.y,0);
        keys.KeyW=true;coastQA.tick(12);keys={};
        check(Math.hypot(p.x-g.position.x,p.z-g.position.z)<.5,'Cabin entry');
      }
      return towers.length;
    },
    gps(){
      hunt.gps=true;equipGps();updateGpsPose(.32);
      const goals=[];
      for(let i=0;i<8;i++){
        cycleNavigator();
        const d=gpsVisual.userData.navigation;
        check(d.selected==='camp-'+(i+1)&&d.markers.filter(m=>!m.stash).length===9&&d.mode==='map','GPS');
        goals.push(d.selected);
      }
      return goals;
    },
    traps(){
      stowGps();coastQA.view(396,0,Math.PI/2,0);
      for(const kind of ['trap','mine']){
        check(placeDeployable(kind),'Deploy '+kind);
        const d=deployables.at(-1),q=d.mesh.position;
        const lift=q.y-ground(q.x,q.z);
        check(q.x>390,'Placement at new edge');
        if(kind==='trap')check(Math.abs(lift-.012)<1e-5,'Trap height');
        else{
          check(lift>=.02-1e-6&&lift<.07,'Mine height');
          const up=new THREE.Vector3(0,1,0).applyQuaternion(d.mesh.quaternion);
          for(let i=0;i<24;i++)for(const r of [.34,.68]){
            const dx=r*Math.cos(i*Math.PI/12),dz=r*Math.sin(i*Math.PI/12);
            check(q.y-(dx*up.x+dz*up.z)/up.y>=ground(q.x+dx,q.z+dz)+.008-1e-6,'Mine corner');
          }
        }
        removeDeployable(d);
      }
      const h=ground(396,0);
      environment.scorchGround(396,0,0,true);
      const ray=new THREE.Ray(new THREE.Vector3(396,10,0),new THREE.Vector3(0,-1,0));
      const y=ground(396,0),distance=environment.groundHitDistance(ray,20);
      check(y<h-.3&&Math.abs(10-distance-y)<1e-5,'Crater at coast');
      return h-y;
    }
  };
}
async function check({page,call,snap}){
  const run=name=>page.evaluate(k=>window.islandQA[k](),name);
  const layout=await run('layout');
  console.log('Forest',layout);
  assert.deepEqual(layout.camps.slice(0,4),[{x:44,z:28},{x:-36,z:52},{x:70,z:-44},{x:-64,z:-32}]);
  const ridge=await run('ridge'),herd=await run('herd');
  console.log('Ridge and herd',ridge,herd);
  assert.ok(ridge.h>6.28&&ridge.arrow&&ridge.bullet,'Tree on ridge');
  assert.deepEqual(herd.counts,[0,1,1]);
  const paths=await run('routes');
  console.log('Walk',paths);assert.equal(paths.length,4);
  await call('view',198,0,-Math.PI/2,-.08);
  await page.keyboard.down('w');
  const moved=await call('tick',20);
  await page.keyboard.up('w');
  assert.ok(moved.x>204&&moved.ground&&moved.depth===0);
  const shore=await run('shore');
  console.log('Shore',shore);
  const [x,z]=shore.positions[0];
  await snap('boat',x-4.4,z+2.35,-1.23,-.33,'day','clear',4);
  await snap('boat-red',411.4,278,-1.97,-.31,'sunset','clear',4);
  await snap('fishing',x-4,z-3.3,-2.27,-.23,'day','cloudy',4,'winter');
  await snap('landing',382,69,-.94,-.095,'day','clear',5);
  await snap('logging',-236,-226,.34,-.065,'day','clear',4);
  await run('breakBoat');
  await snap('forest',252,198,-1.34,-.06,'day','clear',4);
  await snap('camp',258,136,0,-.13,'sunset','clear',5);
  await snap('tower',323,-95,-1.06,.124,'day','cloudy',4);
  await snap('cabin',299,268,-2.61,-.11,'day','clear',4);
  await call('view',368,320,1.41,-.09);
  assert.equal((await run('gps')).length,8);await snap('navigator');
  console.log('Crater',await run('traps'));
  await snap('beach',393,6,-1.26,-.12,'day','clear',4);
  assert.equal(await run('sites'),4);
}
module.exports={probe,check};

// Pass a Playwright Chromium launcher. No external server or desktop cursor.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
module.exports=async function check({launchBrowser},{baseline=false,tag='sites',pictures=true,frames=48,seed=123456789,only=[],clean=false,mechanics=false,destruction=false,terrain=false,width=1280,height=720}={}){
  assert.match(tag,/^[\w-]+$/);
  const out=fs.mkdtempSync(path.join(root,'qa-output',tag+'-'));
  const browser=await launchBrowser('chromium',{headless:true,chromiumSandbox:true,args:['--enable-webgl','--mute-audio']});
  let error;
  try{
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block'});
    const errors=[];
    page.on('crash',()=>console.error('Chromium page crashed'));
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,240));});
    page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error/.test(m.text())){errors.push(m.text().slice(0,300));console.error(errors.at(-1));}});
    await page.addInitScript(s=>{
      let target=null;Object.defineProperty(document,'pointerLockElement',{get:()=>target});
      const change=()=>queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')));
      Element.prototype.requestPointerLock=function(){target=this;change();};document.exitPointerLock=()=>{target=null;change();};
      Math.random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
    },seed);
    await page.route('**/*',async r=>{
      const url=new URL(r.request().url()),file=decodeURIComponent(url.pathname.slice(1))||'index.html';
      if(url.origin!=='http://127.0.0.1:53481'||! /^(index\.html|(?:src|Audio)\/[\p{L}0-9 _().\/-]+)$/u.test(file)||file.includes('..'))return r.abort();
      const original=path.join(root,'qa-output','r112-reference',file);
      const full=baseline&&fs.existsSync(original)?original:path.join(root,file);
      if(!fs.existsSync(full))return r.fulfill({status:404});
      if(file!=='src/game/runtime.js')return r.fulfill({path:full});
      const js=fs.readFileSync(full,'utf8').replace(/\r/g,'');
      assert.ok(js.includes('init();\n}'));
      await r.fulfill({contentType:'application/javascript',body:js.replace('init();\n}','init();\n('+probe.toString()+')();\n}')});
    });
    function probe(){
      const pos=playerObj.position,step=updatePlayer,viewMotion=updateViewMotion;
      const props=()=>scene.children.filter(g=>g.name.startsWith('forest-prop-'));
      window.forestTest={
        start(){
          for(const b of boars){b.removed=true;scene.remove(b.mesh);}
          boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
          updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
          for(const w of P.weapons)w.model.visible=false;
          setQuality('high',true);PERF.adaptiveLevel=0;applyAdaptiveVisualBudget();
          environment.weather().configure({weatherSeason:'summer',weatherTime:'day',weatherType:'cloudy'},true);
          const gl=renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info');
          return {revision:document.querySelector('[name=game-version]').dataset.revision,device:dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),
            viewport:[gl.drawingBufferWidth,gl.drawingBufferHeight],camps:environment.navigationCamps(),structures:structureBoxes.length,
            props:props().map(g=>[g.name.slice(12),g.position.x,g.position.z,g.rotation.y]),shop:shops.map(s=>[s.x,s.z])};
        },
        status:()=>({frame:_frameN,prepared:FX.preparation,remaining:renderer.info.programs.filter(p=>p.forestFinish).length,paused:gamePaused,contextLost:renderer.getContext().isContextLost()}),
        ready:()=>!FX.preparation||((FX.preparation.done||FX.preparation.cancelled)&&!renderer.info.programs.some(p=>p.forestFinish)),
        view(x,z,yaw=0,pitch=-.12,h=1.72){
          pos.set(x,environment.groundHeight(x,z)+h,z);playerObj.rotation.set(0,yaw,0);
          camera.position.set(0,0,0);camera.rotation.set(pitch,0,0);
          environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);
        },
        async measure(n){
          const rows=[];let prev=performance.now();
          const orig=environment.renderFrame;
          environment.renderFrame=(...args)=>{
            renderer.info.autoReset=false;renderer.info.reset();
            const start=performance.now();orig(...args);
            rows.push([start-prev,performance.now()-start,renderer.info.render.calls,renderer.info.render.triangles]);prev=start;
            renderer.info.autoReset=true;
          };
          try{while(rows.length<n+12)await new Promise(resolve=>requestAnimationFrame(resolve));}
          finally{environment.renderFrame=orig;}
          return {rows,mem:{...renderer.info.memory},programs:renderer.info.programs.length};
        },
        ladder(i){
          updatePlayer=step;updateViewMotion=viewMotion;
          P.weapons[P.curWeapon].model.visible=true;
          const t=environment.field().towers[i];
          if(!t.g.parent||isBlocked({x:t.entry[0],z:t.entry[1]}))throw Error('Ladder obstructed '+i);
          this.view(t.entry[0],t.entry[1],t.g.rotation.y,.15,CFG.playerHeight);
          P.onGround=true;updateSledFocus(.016);
          return [shopInteractKey(),sledHint.textContent];
        },
        climbing:()=>!!climb,
        shot:()=>P.shotCount,
        standing(){
          const elevated=!!lookout;
          if(elevated){
            camera.rotation.x=-.26;
            stepPlayerMotion(.17,new THREE.Vector3(1,0,0),8,true);
            if(Math.hypot(pos.x-lookout.g.position.x,pos.z-lookout.g.position.z)>.591||
              boarStrikeClear(pos,pos)||sledPlacement('mine')!=='sledBlocked')throw Error('Tower guard');
          }
          return {elevated,h:relativeHeight(pos)-CFG.playerHeight,inside:environment.weather().snapshot().indoor};
        },
        wells(){
          const wells=props().filter(g=>g.userData.field==='well');
          for(const g of wells){
            const rc=new THREE.Raycaster(g.localToWorld(new THREE.Vector3(.29,1,0)),new THREE.Vector3(0,-1,0),0,1.44);
            const water=rc.intersectObject(g.getObjectByName('well-water'))[0];
            if(!water||water.distance<1.38||environment.groundHitDistance(rc.ray,water.distance)!==null)throw Error('Shaft blocked');
            const m=g.children[0].geometry,idx=m.index.array,x=m.attributes.position;
            const sides=new Map(),tops=[];
            for(let i=0;i<idx.length;i+=3){
              const points=[idx[i],idx[i+1],idx[i+2]];
              if(points.every(j=>Math.abs(x.getY(j)-.71)<1e-5))tops.push(points);
              if(!points.some(j=>x.getY(j)>2.26&&x.getY(j)<2.51&&Math.abs(x.getZ(j))>.76&&x.getX(j)===0))continue;
              const a=points.map(j=>x.getX(j));
              if(Math.min(...a)<-.001&&Math.max(...a)>.001)throw Error('Rafter crossing');
              for(const j of points)if(x.getX(j)===0){
                const k=x.getY(j).toFixed(5)+'/'+x.getZ(j).toFixed(5);
                sides.set(k,(sides.get(k)||0)|(Math.min(...a)<0?1:2));
              }
            }
            if(sides.size<12||[...sides.values()].some(mask=>mask!==3))throw Error('Unpaired ridge '+JSON.stringify([...sides]));
            if(tops.length!==28)throw Error('Stone tops '+tops.length);
            const step=Math.PI/7;
            for(const tri of tops){
              const angle=j=>Math.atan2(x.getX(j),x.getZ(j));
              const mid=Math.round(angle(tri[0])/step)*step;
              if(tri.some(j=>Math.abs(Math.atan2(Math.sin(angle(j)-mid),Math.cos(angle(j)-mid)))>=step/2-.015))
                throw Error('Rim overlap');
            }
          }
          return wells.length;
        },
        terrain(shadows=true,detail){
          if(detail!==undefined)environment.terrainDetail().setEnabled(detail);
          const ground=scene.getObjectByName('forest-ground'),base=ground.geometry.attributes;
          ground.receiveShadow=shadows;
          let tiles=0,corners=0,delta=0;
          for(const node of ground.children){
            if(node.name!=='forest-ground-cut')continue;
            node.receiveShadow=shadows;tiles++;
            const a=node.geometry.attributes,n=Math.sqrt(a.position.count);
            for(const i of [0,n-1,n*(n-1),n*n-1]){
              const cells=ground.geometry.parameters.widthSegments;
              const j=Math.round(a.uv.getX(i)*cells)+(cells+1)*Math.round((1-a.uv.getY(i))*cells);
              for(const k of ['getX','getY','getZ'])delta=Math.max(delta,Math.abs(a.color[k](i)-base.color[k](j)));
              corners++;
            }
          }
          return {tiles,corners,delta};
        },
        async sweep(){
          const g=props().find(g=>g.userData.field==='well');
          const start=_frameN;
          for(const pitch of [-.983,.591])for(let i=0;i<=24;i++){
            const p=g.localToWorld(new THREE.Vector3((i-12)*.031,0,pitch<0?1.222:1.381));
            this.view(p.x,p.z,g.rotation.y,pitch);
            await new Promise(resolve=>requestAnimationFrame(resolve));
          }
          return _frameN-start;
        },
        smash(kind,rocket){
          const field=environment.field(),g=props().find(g=>g.userData.field===kind);
          const source=g.children[0].geometry,at=source.attributes,original=at.position.array.slice();
          const [x,y,z,side,distance,h,pitch]={
            well:[-.156,.515,3.335,.27,4.87,2.1,-.401],cabin:[1.136,.745,3.647,1.56,7.45,2.52,-.321],
            tractor:[.02,1.173,3.612,-2.564,6.902,2.342,-.28],car:[.161,.487,3.67,-2.3,6.2,2.25,-.32],
            gazebo:[.18,1.542,2.29,-1.7,7.61,2.74,-.314],tent:[.313,1.204,2.724,1.75,6.81,2.48,-.332]
          }[kind];
          const from=g.localToWorld(new THREE.Vector3(x,y,z)),dir=new THREE.Vector3(0,0,-1).applyQuaternion(g.quaternion);
          const aim=new THREE.Raycaster(from,dir,0,9),result=traceShot(aim,9,true,true,false,true);
          if(result.obstacle?.receiver?.group!==g)throw Error('Target '+kind+' '+result.first.type);
          const eye=g.localToWorld(new THREE.Vector3(side,0,distance));
          this.view(eye.x,eye.z,g.rotation.y+Math.atan2(side,distance),pitch,h);
          if(rocket){
            launchRocket(aim,from.clone(),260,false,5,230);
            for(let i=0;i<24&&rockets.length;i++)advanceRockets(1/60);
          }else destroyScenery(result.obstacle,dir);
          const m=scene.getObjectByName('field-fallen-'+kind);
          if(!m||g.parent||m.material.map!==g.children[0].material.map||m.geometry===source||
             structureBoxes.some(box=>box.impact?.group===g))throw Error('Wreck missing '+kind);
          if(kind==='well'&&(field.atWell(g.position.x,g.position.z)||!environment.groundHitDistance(
            new THREE.Ray(g.position.clone().add(new THREE.Vector3(0,1.5,0)),new THREE.Vector3(0,-1,0)),2,true)))throw Error('Open pit');
          const buf=m.geometry.attributes;
          field.wind(.24,0);
          const inFlight=!m.frustumCulled&&buf.position.array.some((v,i)=>Math.abs(v-original[i])>.04);
          for(let i=0;i<112;i++)field.wind(1/60,0);
          if(!inFlight||!m.frustumCulled||buf.position.array.some(v=>!Number.isFinite(v))||
            !original.every((v,i)=>v===at.position.array[i])||!buf.uv.array.every((v,i)=>v===at.uv.array[i]))throw Error('Wreck movement '+kind);
          const version=buf.position.version;
          field.wind(60,0);
          // Let smoke and transient flames clear before inspecting settled debris.
          if(rocket)for(let i=0;i<720;i++)FX.update(1/30);
          if(version!==buf.position.version||!m.parent)throw Error('Moving or expired wreck');
          const modes={};
          for(const s of source.userData.sections)modes[s.mode||'other']=(modes[s.mode||'other']||0)+1;
          if(kind==='tractor'&&modes.wheel!==4||kind==='well'&&!(modes.stone>=32)||kind==='cabin'&&modes.log!==36)throw Error('Section loss');
          const top=m.geometry.boundingBox.max.y;
          if(top>(kind==='tent'?1.04:1.88))throw Error('High debris '+kind+' '+top);
          return {modes,top,rocket};
        },
        drink(i,hp,expired=false){
          const g=props().filter(g=>g.userData.field==='well')[i];
          const p=g.localToWorld(new THREE.Vector3(0,0,1.187));
          this.view(p.x,p.z,g.rotation.y,-.956);
          if(expired)runSeconds=drinkReadyAt+.01;
          P.hp=hp;updateSledFocus(.016);updateHUD();return this.waterStatus();
        },
        waterStatus(){
          updateSledFocus(0);return {hp:P.hp,wait:drinkReadyAt-runSeconds,hint:sledHint.textContent};
        },
        wall(){
          const cabin=props().find(g=>g.userData.field==='cabin');
          const start=cabin.localToWorld(new THREE.Vector3(3.7,0,0));
          this.view(start.x,start.z,cabin.rotation.y+Math.PI/2,0);
          P.weapons[1].model.visible=true;
          const move=new THREE.Vector3(-1,0,0).applyQuaternion(cabin.quaternion);
          for(let j=0;j<68;j++)stepPlayerMotion(.016,move,9,true);
          const edge=cabin.worldToLocal(pos.clone()).x;
          const after=pos.clone().addScaledVector(move,6);clipPlayerKnockback(pos,after);
          if(edge<2.6||after.distanceTo(pos)>.001)throw Error('Walked through logs '+edge);
          let checks=0;
          for(const g of props().filter(o=>['cabin','ruin','warehouse'].includes(o.userData.field))){
            function cross(x,z,dx,dz){
              const a=g.localToWorld(new THREE.Vector3(x,0,z)),d=new THREE.Vector3(dx,0,dz).applyQuaternion(g.quaternion);
              return solidSweepFraction(a.x,a.z,d.x,d.z);
            }
            if(cross(0,2.77,0,-2.62)!==1||cross(0,.15,0,2.62)!==1)throw Error('Door blocked '+g.name);
            for(const s of [-1,1]){
              for(let i=-6;i<=6;i++){
                if(cross(3.4*s,i*.25,-2.8*s,0)===1||cross(i*.285,-3.3,0,3)===1)throw Error('Wall breach');
                checks+=2;
              }
              if(cross(0,.22,s*4,0)===1||cross(1.38*s,3.2,0,-3.1)===1)throw Error('Interior breach');
              checks+=2;
            }
          }
          return {edge,checks};
        },
        attack(i,variant){
          const t=environment.field().towers[i];
          if(lookout||climb||!t.g.parent)throw Error('Tower setup');
          this.ladder(i);
          const spawn=t.g.localToWorld(new THREE.Vector3(0,0,7.44));
          const b=new Boar(spawn,1,variant==='boss',variant==='boss'?'normal':variant);
          b.foraging=false;b.state=BS.CHASE;
          b.update(.02,pos);if(t.hp!==100)throw Error('Empty tower');
          useLadder(t);
          const history=[],dt=1/60;
          let shake=0;
          for(let n=0;n<1200&&t.g.parent;n++){
            runSeconds+=dt;updateLookouts();stepPlayerMotion(dt,null,0,false);
            if(!t.g.parent)break;
            const prev=t.hp;b.update(dt,pos);
            if(t.hp!==prev)history.push(t.hp);
            shake=Math.max(shake,Math.abs(t.g.rotation.z));
          }
          if(!shake||!history.length||history.at(-1)!==0||t.g.parent||lookout||climb)
            throw Error('Tower attack '+JSON.stringify({variant,history,shake,boar:b.mesh.position,state:b.state,deck:t.g.position}));
          for(let n=0;n<118;n++){stepPlayerMotion(dt,null,0,false);environment.field().wind(dt,0);}
          if(!P.onGround||Math.abs(relativeHeight(pos)-CFG.playerHeight)>.002)throw Error('Fall');
          const wreck=scene.children.filter(g=>g.name==='field-fallen-tower').at(-1);
          if(!wreck||!wreck.frustumCulled||wreck.geometry.boundingBox.max.y>1.3||
            !Number.isFinite(wreck.geometry.boundingBox.min.y)||wreck.geometry===t.g.children[0].geometry)throw Error('Timber settlement');
          b.removed=true;scene.remove(b.mesh);_boarMeshes=[];
          const eye=t.g.localToWorld(new THREE.Vector3(0,0,6.6));
          this.view(eye.x,eye.z,t.g.rotation.y,-.324);P.weapons[1].model.visible=false;
          return {history,shake,pieces:wreck.geometry.userData.sections.length,top:wreck.geometry.boundingBox.max.y};
        },
        exercise(){
          const assert=(test,why)=>{if(!test)throw Error(why);};
          const f=environment.field(),all=props();
          const item=k=>all.find(g=>g.userData.field===k);
          const world=(g,x,y,z)=>g.localToWorld(new THREE.Vector3(x,y,z));
          function shoot(g,x,y,z,reach,rocket=false){
            const rc=new THREE.Raycaster(world(g,x,y,z),new THREE.Vector3(0,0,-1).applyQuaternion(g.quaternion),0,reach);
            return traceShot(rc,reach,true,true,true,rocket);
          }
          assert(!pickups.length&&shops.length===1&&environment.navigationCamps().length===8,'World counts');
          assert(all.every(g=>!shopFootprint(g.position.x,g.position.z,4)),'Shop margin');
          const start=structureBoxes.length;
          let checks=0;
          function compare(){
            for(const s of structureBoxes){
              for(let i=0;i<4;i++){
                const x=s.x+Math.sin(checks)*2.34,z=s.z+Math.cos(checks)*2.34;
                const dx=Math.cos(i+checks)*2.6,dz=Math.sin(i+checks)*2.6,r=.29*i;
                const candidates=structuresAt(x,z,dx,dz,r);
                for(const box of structureBoxes){
                  const a=dx*dx+dz*dz;
                  if(solidCircleStop(x,z,dx,dz,a,.0001/Math.sqrt(a),box.x,box.z,box.r+r,1)<1)
                    assert(candidates.includes(box),'Missing sweep');
                }
                checks++;
              }
            }
          }
          compare();
          const deck=lookout.g;
          const down=new THREE.Ray(pos.clone(),new THREE.Vector3(0,-1,0));
          const floor=firstObstacleHit(down,2.4,true,true);
          assert(floor?.receiver?.group===deck&&Math.abs(floor.distance-CFG.playerHeight)<.04,'Support ray');
          assert(destroyScenery(floor,down.direction)&&!lookout&&!deck.parent&&!structureBoxes.some(c=>c.impact?.group===deck),'Destruction');
          for(let i=0;i<66;i++)stepPlayerMotion(1/60,null,0,false);
          assert(P.onGround&&Math.abs(relativeHeight(pos)-CFG.playerHeight)<.001,'Gravity');
          const gazebo=item('gazebo'),tent=item('tent'),hide=item('hide'),cabin=item('cabin');
          assert(!shoot(gazebo,0,1.33,2.11,1.89).obstacle,'Open facade');
          assert(shoot(gazebo,0,1.33,2.11,4.2).obstacle?.receiver?.group===gazebo,'Rear wall');
          const entry=shoot(tent,0,1.31,2.75,2.34);
          assert(entry.obstacle?.exact?.object.userData.surfaceImpact==='fabric','Canvas hit');
          assert(isBlocked(world(hide,1.48,0,0))&&!isBlocked(world(hide,0,0,-1.16)),'Blind side or entry');
          for(const k of ['dugout','tower','cabin','gazebo']){
            const g=all.find(g=>g.userData.field===k&&g.parent);
            this.view(g.position.x,g.position.z,0,0,CFG.playerHeight);
            const ceiling=f.ceiling(pos);assert(Number.isFinite(ceiling),'Missing ceiling '+k);
            P.vel.y=10;P.onGround=false;
            for(let i=0;i<52;i++){stepPlayerMotion(1/60,null,0,false);assert(pos.y<=ceiling+.001,'Head clip '+k);}
            assert(P.onGround,'Failed to land');
          }
          const point=world(cabin,0,0,2.75);
          this.view(point.x,point.z,cabin.rotation.y,0);
          for(const k of ['trap','mine'])assert(sledPlacement(k)==='sledBlocked'&&f.onBoards(sledPoint,.1),'Board trap '+k);
          this.view(cabin.position.x,cabin.position.z);
          assert(environment.weather().snapshot().indoor,'Shelter missing');
          const target=shoot(cabin,0,1.5,1.3,4,true);
          assert(target.obstacle?.receiver?.group===cabin&&destroyScenery(target.obstacle,down.direction),'Cabin wall');
          environment.updateEnvironmentVisuals(.016);
          assert(!environment.weather().snapshot().indoor&&!f.onBoards(pos,.1),'Ghost roof');
          const keeper=shops[0];
          this.view(0,0);const feeder=f.feeders[0],aim=feeder.point;
          const spawn=world(feeder.g,0,0,5.51),b=new Boar(spawn,1,false,'normal');
          b.foraging=true;b.idleT=0;b.update(.016,pos);
          assert(b.feedingAt===feeder.g&&b.patrolTarget.x===aim[0]&&b.patrolTarget.z===aim[1],'Foraging');
          const meal=shoot(feeder.g,0,.532,1.33,2.6,true).obstacle;
          assert(meal?.receiver?.group===feeder.g&&destroyScenery(meal,down.direction),'Feeder hit');
          b.update(.016,pos);assert(!b.feedingAt&&!b.patrolTarget,'Destroyed feeder');
          b.removed=true;scene.remove(b.mesh);_boarMeshes=[];
          const red=shootableProps[0],other=shootableProps[1],redCount=shootableProps.length;
          assert(shoot(red.mesh,0,.44,.588,.84).propHit?.prop===red,'Red barrel');
          damageProp(red,105,red.position,false);
          assert(!red.mesh.parent&&red.exploded&&shootableProps.length===redCount-1&&other.mesh.parent,'Barrel');
          for(const kind of ['health','ammo']){
            const a=new Pickup(pos,kind),b=new Pickup(pos,kind);
            assert(a.mesh.children[0].geometry===b.mesh.children[0].geometry,'Pickup sharing');
            pickups.push(a,b);removePickupAt(0);removePickupAt(0);
          }
          compare();
          assert(shops.length===1&&shops[0]===keeper&&keeper.mesh.parent&&environment.navigationCamps().length===8,'Shop and GPS');
          return {checks,removed:start-structureBoxes.length,barrels:redCount,actors:all.length};
        },
        debrisCoverage(){
          const types=new Set(),field=environment.field(),saved=menu.prefs.reduced;
          try{
            menu.prefs.reduced=true;
            for(const g of props()){
              const kind=g.userData.field;
              if(!g.userData.breakable||types.has(kind))continue;
              const sections=g.children[0].geometry.userData.sections;
              if(!sections?.length||kind!=='well'&&sections[0].first!==0)throw Error('Missing ranges '+kind);
              const destroyed=destroyScenery({point:g.position,kind:'structure',receiver:g.userData.receiver},null);
              const m=scene.children.filter(m=>m.name==='field-fallen-'+kind).at(-1);
              if(!destroyed||!m?.frustumCulled||!Number.isFinite(m.geometry.boundingSphere.radius))throw Error('Reduced motion '+kind);
              types.add(kind);
            }
          }finally{menu.prefs.reduced=saved;}
          return [...types];
        },
        weather(type){environment.weather().configure({weatherSeason:type==='snow'?'winter':'summer',weatherType:type,weatherTime:'day'},true);},
        quality(q){setQuality(q,true);PERF.adaptiveLevel=0;applyAdaptiveVisualBudget();},
      };
    }
    const call=(name,...args)=>page.evaluate(([k,a])=>window.forestTest[k](...a),[name,args]);
    const start=Date.now();
    await page.goto('http://127.0.0.1:53481/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.forestTest&&document.documentElement.dataset.forestBoot==='ready',null,{timeout:45000});
    const boot=Date.now()-start;
    await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
    const report=await call('start');Object.assign(report,{browser:browser.version(),boot});
    console.log(out,report.browser,report.device,report.viewport,report.revision,boot,report.structures,report.shop);
    try{await page.waitForFunction(()=>window.forestTest.ready(),null,{timeout:50000});}
    catch(e){console.error('Preparation',await call('status'));throw e;}
    report.preparation=await call('status');console.log('Prepared',report.preparation.prepared?.done,'cancelled',report.preparation.prepared?.cancelled,'pending',report.preparation.remaining);
    if(clean)await page.addStyleTag({content:'#hud { visibility:hidden!important }'});
    const views={approach:[-5.62,25.44,3.124,-.142],rimL:[-67.61,21.511,.04,-1.00],rim:[-67.36,21.511,.04,-1.00],rimR:[-67.11,21.511,.04,-1.00],ridgeL:[-67.61,21.511,0,.587],ridge:[-67.36,21.511,.04,.587],ridgeR:[-67.11,21.511,.104,.587],well:[-67.432,21.376,0,-.967],wall:[-60.35,18,-Math.PI/2,0],hero:[45.54,32.28,0,-.181],forest:[45.63,32.21,0,-.196,1.87],sawmill:[29.86,-19.46,-.054,-.171],hide:[-21.51,8.35,1.368,-.162],wide:[45.51,32.66,0,-.129],camp:[44,36,0,-.12],clearing:[0,0,Math.PI,0],close:[44,33.85,0,-.134],bench:[45.12,30.68,-.81,-.44,1.48],
      tent:[46.47,25.89,-1.148,-.127],shelter:[44.6,25.11,1.103,-.063],logging:[29,-17.65,0,-.096],
      feeder:[-21.42,8.78,1.34,-.065],cabin:[-63,25,0,-.1],drum:[32.65,-20.71,0,-.39]};
    for(const [name,args] of Object.entries(views)){
      if(only.length&&!only.includes(name))continue;
      await call('view',...args);
      const data=await call('measure',frames);report[name]=data;
      const cols=[0,1,2,3].map(i=>data.rows.slice(12).map(a=>a[i]).sort((a,b)=>a-b));
      console.log(name,cols.map(a=>[.5,.95,1].map(q=>+a[Math.max(0,Math.ceil(q*a.length)-1)].toFixed(2))),data.mem);
      if(pictures)await page.screenshot({path:path.join(out,name+'.jpg'),quality:94});
    }
    if(terrain){
      report.terrain=[];
      for(const shadows of [false,true]){
        const data=await call('terrain',shadows);report.terrain.push(data);console.log('Ground',shadows,data);
        await call('measure',5);
        if(pictures)await page.screenshot({path:path.join(out,'shadows-'+shadows+'.jpg'),quality:95});
      }
      if(terrain!=='diagnose'){
        for(const v of [false,true])report.terrain.push(await call('terrain',true,v));
        assert.ok(report.terrain.every(t=>t.tiles>=6&&t.delta<1e-5));
      }
    }
    if(!baseline&&(mechanics||destruction)){
      report.wells=await call('wells');assert.equal(report.wells,10);
      report.sweep=await call('sweep');assert.ok(report.sweep>=48);
      console.log('Shaft, rim and ridge PASS',report.wells,report.sweep);
    }
    if(destruction){
      report.debris={};
      for(const key of ['tractor','well','cabin','car','gazebo','tent']){
        const data=await call('smash',key,destruction==='rocket');
        report.debris[key]=data;console.log(key,data);
        await call('measure',12);
        if(pictures)await page.screenshot({path:path.join(out,'fallen-'+key+'.jpg'),quality:95});
      }
      report.coverage=await call('debrisCoverage');console.log('Reduced motion',report.coverage);
    }
    if(mechanics){
      report.ladders=[];
      const shot=async n=>{if(pictures)await page.screenshot({path:path.join(out,n+'.jpg'),quality:95});};
      await call('weather','snow');await call('quality','low');await call('view',...views.hero);await call('measure',12);await shot('snow-low');
      await call('quality','high');await call('weather','rain');await call('measure',12);await shot('rain-high');
      await call('weather','cloudy');await call('measure',10);await shot('restored');
      report.wall=await call('wall');await shot('wall-stop');
      for(const i of [0,1,2,3,0]){
        const [key,label]=await call('ladder',i);
        if(i===1)await shot('ladder');
        assert.match(label,/вышку|lookout/i);
        await page.keyboard.press(key==='KeyE'?'e':key);
        await page.waitForFunction(()=>!window.forestTest.climbing(),null,{timeout:8500});
        await call('measure',2);
        const up=await call('standing');assert.ok(up.elevated&&up.h>2.65&&up.inside,JSON.stringify(up));
        if(i===1){
          await shot('deck');
          const shots=await call('shot');
          await page.mouse.click(608,347);assert.equal(await call('shot'),shots,'Pistol requires aim');
          await page.mouse.down({button:'right'});await page.mouse.click(608,347);await page.mouse.up({button:'right'});
          assert.ok((await call('shot'))>shots,'Platform shot');
        }
        report.ladders.push(up);
        if(report.ladders.length<5){
          await page.keyboard.press(key==='KeyE'?'e':key);
          await page.waitForFunction(()=>!window.forestTest.climbing(),null,{timeout:8500});
          const floor=await call('standing');assert.ok(!floor.elevated&&Math.abs(floor.h)<.001);
        }
      }
      report.results=await call('exercise');console.log('Field checks',report.results,report.ladders.length);
      await call('drink',0,100);await page.keyboard.press('e');
      assert.ok((await call('waterStatus')).wait<=0,'Full health');
      await call('drink',0,53);await shot('drink');await page.keyboard.press('e');
      const first=await call('waterStatus');assert.ok(first.hp===73&&first.wait>177&&first.wait<=180,JSON.stringify(first));
      await shot('cooldown');await call('drink',5,73);await page.keyboard.press('e');
      assert.equal((await call('waterStatus')).hp,73,'Shared cooldown');
      await call('drink',2,96,true);await page.keyboard.press('e');
      assert.equal((await call('waterStatus')).hp,100,'Heal cap');report.water=first;
      console.log('Water and wall PASS',report.water,report.wall);
      report.strikes=[];
      for(const [i,key,expected] of [[1,'normal',5],[2,'armored',4],[3,'boss',3]]){
        const result=await call('attack',i,key);report.strikes.push(result);
        assert.equal(result.history.length,expected);console.log('Attack',key,result);await shot('wreck-'+key);
      }
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.forestTest&&document.documentElement.dataset.forestBoot==='ready',null,{timeout:45000});
      const fresh=await call('start');
      assert.deepEqual(fresh.camps,report.camps);assert.deepEqual(fresh.shop,report.shop);
      assert.deepEqual(fresh.props,report.props);report.restart=true;console.log('Fresh boot and layout PASS');
    }
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report));
    assert.deepEqual(errors,[]);
  }catch(e){error=e;throw e;}finally{try{await browser.close();}catch(e){throw error?new AggregateError([error,e]):e;}}
};

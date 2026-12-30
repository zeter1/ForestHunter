(function(root){
  'use strict';
  const ns=root.ForestHunter,rules=ns.game.mastery;
  // Runtime bridge for abilities that need a scene, projectiles or nearby actors.
  ns.game.createHuntField=function({THREE,scene,camera,player,actors,now,live,ground,obstacle,trace,prop,FX,BS,notify,english}){
    const s=player.hunt;
    const sight=new THREE.Raycaster(),test=new THREE.Raycaster(),center=new THREE.Vector2();
    const point=new THREE.Vector3(),projected=new THREE.Vector3(),trunk=new THREE.Line3(),nearest=new THREE.Vector3();
    const hint=document.getElementById('hunt-hint'),bank=document.getElementById('hunt-bank');
    const pending=[];
    let nextProbe=0,bankTarget=null,tracks=null,outline=null,outlineFor=null,lastTrack=null,nextSlot=0;
    const marker=new THREE.Object3D();
    function label(node,text){
      if(node.textContent!==text)node.textContent=text;
      if(node.hidden===!!text)node.hidden=!text;
    }
    function slow(b,rate,seconds){
      if(!(b.slowUntil>now())||rate>=b.slowRate){
        b.slowRate=rate;b.slowUntil=now()+seconds;
      }
    }
    function hold(b,seconds){
      b.noCharge=Math.max(b.noCharge||0,now()+seconds);
      if(b.state===BS.CHARGE){b.state=BS.CHASE;b.chargeT=b.braking=0;}
    }
    function snare(victim){
      if(!s.owned.herd)return;
      rules.count(s,'herd');
      for(const b of actors()){
        if(!live(b)||b===victim||b.mesh.position.distanceToSquared(victim.mesh.position)>64)continue;
        slow(b,b.isBoss?.2:.4,3);
        if(s.mastered.herd)hold(b,3);
      }
    }
    function treeFall(from,to,radius){
      if(!s.owned.timber)return;
      trunk.set(from,to);
      const seconds=s.mastered.timber?4:2;
      for(const b of actors()){
        if(!live(b)||b.trappedBy)continue;
        const pos=b.mesh.position;
        point.copy(pos);point.y+=b.mesh.scale.x*.7;
        trunk.closestPointToPoint(point,true,nearest);
        if(nearest.distanceTo(point)>radius+1.05*b.mesh.scale.x)continue;
        rules.count(s,'timber');
        if(b.isBoss)slow(b,.3,seconds);
        else{hold(b,seconds);b.stunTimer=Math.max(b.stunTimer,seconds);b.state=BS.CHASE;b.braking=0;}
      }
    }
    function echo(position,damage,radius){
      if(!s.owned.echo)return;
      pending.push({at:now()+1.5,position,damage:damage*.35,radius:s.mastered.echo?10:radius,slow:s.mastered.echo});
    }
    function detonate(e){
      let hits=0;
      FX.explosion(e.position,true);
      for(const b of actors()){
        if(!live(b))continue;
        const d=e.position.distanceTo(b.mesh.position);
        if(d>=e.radius)continue;
        const damage=e.damage*(1-d/e.radius);
        rules.credit(s,'echo',0,damage,b.hp);
        b.takeDmg(damage,e.position,{weaponType:'mine'});
        if(live(b)&&e.slow)slow(b,.25,3);
        hits++;
      }
      notify('huntEcho',{n:hits});
    }
    function track(b,seconds){
      const changed=s.trail!==b||s.trailEnd<=now();
      if(changed){
        if(tracks)tracks.count=0;
        lastTrack=null;nextSlot=0;s.senseEnd=0;s.senseUsed=false;
      }
      s.trail=b;s.trailEnd=now()+seconds;
      if(s.owned.trail&&changed)rules.count(s,'trail');
    }
    function footprint(b){
      if(!tracks){
        const mat=new THREE.MeshBasicMaterial({color:0xffca69,transparent:true,opacity:.8,depthWrite:false,depthTest:false});
        tracks=new THREE.InstancedMesh(new THREE.CircleGeometry(1,8),mat,24);
        tracks.count=0;tracks.frustumCulled=false;tracks.renderOrder=4;tracks.name='hunter-tracks';scene.add(tracks);
      }
      const p=b.mesh.position;
      if(lastTrack&&lastTrack.distanceToSquared(p)<1.15)return;
      if(!lastTrack)lastTrack=new THREE.Vector3();
      lastTrack.copy(p);
      const yaw=b.mesh.rotation.y;
      for(const side of [-1,1]){
        const x=p.x+Math.cos(yaw)*side*.095,z=p.z-Math.sin(yaw)*side*.095;
        marker.position.set(x,ground(x,z)+.06,z);marker.rotation.set(-Math.PI/2,yaw,side*.12,'YXZ');
        marker.scale.set(.071,.17,1);marker.updateMatrix();
        tracks.setMatrixAt(nextSlot,marker.matrix);nextSlot=(nextSlot+1)%24;
        tracks.count=Math.min(24,tracks.count+1);
      }
      tracks.instanceMatrix.needsUpdate=true;
    }
    function sense(b){
      // Borrow geometry and pose only while the live target is occluded.
      const source=b.mesh.children.find(o=>o.isSkinnedMesh);
      if(!source)return;
      if(!outline){
        const mat=new THREE.MeshBasicMaterial({color:0xffcd6d,transparent:true,opacity:.34,depthWrite:false,depthTest:false});
        mat.skinning=true;
        outline=new THREE.SkinnedMesh(source.geometry,mat);outline.frustumCulled=false;outline.matrixAutoUpdate=false;
        outline.renderOrder=5;outline.name='hunter-silhouette';scene.add(outline);
      }
      if(outlineFor!==source){
        outline.bind(source.skeleton,source.bindMatrix);outlineFor=source;
        if(!outline.parent)scene.add(outline);
      }
      source.updateWorldMatrix(true,false);outline.geometry=source.geometry;
      outline.matrix.copy(source.matrixWorld);outline.matrixWorldNeedsUpdate=true;outline.visible=true;
    }
    function updateTrail(t){
      const b=s.trail;
      if(outline)outline.visible=false;
      if(!b||!live(b)||s.trailEnd<=t){
        if(tracks)tracks.count=0;
        s.trail=null;outlineFor=null;
        if(outline?.parent){scene.remove(outline);outline.skeleton=null;}
        return;
      }
      footprint(b);
      if(!s.mastered.trail)return;
      if(!s.senseUsed&&t>=(s.senseProbe||0)){
        s.senseProbe=t+.12;
        point.copy(b.mesh.position);point.y+=.8*b.mesh.scale.x;
        camera.getWorldPosition(test.ray.origin);test.ray.direction.subVectors(point,test.ray.origin);
        const length=test.ray.direction.length();test.ray.direction.normalize();
        if(obstacle(test.ray,length-.15)){s.senseEnd=t+2;s.senseUsed=true;}
      }
      if(s.senseEnd>t)sense(b);
    }
    function clearPath(from,to,ignore){
      test.ray.origin.copy(from);test.ray.direction.subVectors(to,from);
      test.far=test.ray.direction.length();test.ray.direction.normalize();
      return test.far>.01&&!obstacle(test.ray,test.far-.01,false,false,ignore)&&!prop(test);
    }
    function bankShot(rock){
      let best=null,limit=64;
      for(const b of actors()){
        if(!live(b))continue;
        point.copy(b.mesh.position);point.y+=.76*b.mesh.scale.x;
        const d=point.distanceToSquared(rock.point);
        if(d>limit||!clearPath(rock.point,point,rock.receiver))continue;
        best=b;limit=d;
      }
      return best;
    }
    function secondary(id,b,from,damage){
      point.copy(b.mesh.position);point.y+=.76*b.mesh.scale.x;
      FX.tracer(from,point,'pistol');
      rules.credit(s,id,0,damage,b.hp);
      b.takeDmg(damage,point,{weaponType:id});
      if(live(b)&&(s.owned.trail||id==='bounce'&&s.mastered.bounce))track(b,s.owned.trail?6:3);
    }
    function onStoneOrTree(hit,volley,type,damage){
      if(!volley||!['pistol','rifle','smg','sniper'].includes(type))return;
      if(s.owned.bounce&&hit.receiver?.kind==='stone'){
        const b=bankShot(hit);
        if(b)secondary('bounce',b,hit.point,damage*(s.mastered.bounce?.8:.5));
      }else if(s.owned.lure&&hit.kind==='tree'&&volley.focus===hit.receiver&&s.lureAt<=now()){
        const dist=b=>b.mesh.position.distanceToSquared(hit.point);
        const candidates=actors().filter(b=>live(b)&&!b.isBoss&&!b.trappedBy&&!b.stunTimer&&b.state!==BS.CHARGE&&dist(b)<=625);
        candidates.sort((a,b)=>dist(a)-dist(b));
        const count=Math.min(s.mastered.lure?2:1,candidates.length);
        if(!count)return;
        for(let i=0;i<count;i++){
          const b=candidates[i];
          b.lure=hit.point.clone();b.lureUntil=now()+4;b.state=BS.CHASE;b.braking=0;b.route=b.ram=b.track=null;
        }
        s.lureAt=now()+15;rules.count(s,'lure');notify('huntLure',{n:count});
      }
    }
    function afterHit(b,from,ray,v,damage){
      if(!v)return;
      if(v.pierce){
        v.pierce=false;
        let best=null,distance=12;
        for(const other of actors()){
          if(other===b||!live(other))continue;
          point.copy(other.mesh.position);point.y+=.76*other.mesh.scale.x;
          const along=projected.subVectors(point,from).dot(ray.direction);
          if(along<=0||along>distance||projected.lengthSq()-along*along>(.68*other.mesh.scale.x)**2||!clearPath(from,point))continue;
          distance=along;best=other;
        }
        if(best)secondary('burst',best,from,damage*.5);
      }
      if(live(b)&&s.owned.trail)track(b,6);
    }
    function onKill(b){
      if(b.isBoss)s.crowns++;
      if(s.mastered.mark&&b.markEnd>now()&&!b.relay){
        let best=null,dist=100;
        for(const other of actors()){
          if(!live(other)||other===b||other.markEnd>now())continue;
          const d=other.mesh.position.distanceToSquared(b.mesh.position);
          if(d<=dist){dist=d;best=other;}
        }
        if(best){best.markEnd=now()+4;best.markShot=b.markShot;best.relay=true;}
      }
    }
    function probe(w,t){
      sight.setFromCamera(center,camera);sight.far=130;
      const shot=trace(sight,130,true);
      let focus=null;bankTarget=null;
      if(shot.first.type==='obstacle'){
        const rock=shot.obstacle;
        if(s.owned.lure&&rock.kind==='tree')focus=rock.receiver;
        if(s.owned.bounce&&rock.receiver?.kind==='stone')bankTarget=bankShot(rock);
      }else if(shot.first.type==='boar'){
        const b=shot.liveHit.boar;
        if(w.type==='sniper'&&s.owned.steady&&b.hp===b.maxHp&&shot.liveHit.hit.distance>=25)focus=b;
      }
      if(focus!==s.focus){s.focus=focus;s.focusAt=t;}
      nextProbe=t+.075;
    }
    function resetAim(){s.focus=null;s.focusAt=now();bankTarget=null;nextProbe=0;label(bank,'');}
    function update(){
      const t=now();
      while(pending.length&&pending[0].at<=t)detonate(pending.shift());
      if(s.trail||tracks?.count||outline?.visible)updateTrail(t);
      const w=player.weapons[player.curWeapon];
      const aim=player.aiming&&w&&['pistol','rifle','sniper','smg'].includes(w.type);
      if(aim&&(s.owned.lure||s.owned.bounce||w.type==='sniper'&&s.owned.steady)){
        if(t>=nextProbe)probe(w,t);
      }else if(s.focus||bankTarget)resetAim();
      if(bankTarget&&live(bankTarget)){
        projected.copy(bankTarget.mesh.position);projected.y+=.75*bankTarget.mesh.scale.x;projected.project(camera);
        const onScreen=Math.abs(projected.x)<.96&&Math.abs(projected.y)<.96&&Math.abs(projected.z)<1;
        if(onScreen){bank.style.left=(projected.x+1)*50+'%';bank.style.top=(1-projected.y)*50+'%';}
        label(bank,onScreen?'◇':'');
      }else label(bank,'');
      const text=[];
      if(s.focus){
        const ready=t-s.focusAt>=1;
        const wait=s.focus.isBoss!==undefined?0:Math.max(0,Math.ceil(s.lureAt-t));
        text.push((s.focus.isBoss!==undefined?(english()?'Steady':'Выдержка'):(english()?'Lure':'Приманка'))+' '+(wait|| (ready?'✓':'…')));
      }else if(bankTarget)text.push(english()?'Ricochet':'Рикошет');
      else if(s.owned.burst&&w?.type==='smg'&&s.streak&&s.lastType==='smg'&&s.target&&live(s.target))text.push('◆'.repeat(s.streak)+'◇'.repeat(3-s.streak));
      if(s.counterEnd>t)text.push(english()?'Counter':'Контратака');
      if(s.rushEnd>t)text.push(english()?'Rush':'Рывок');
      if(s.shells&&w&&!w.melee&&!w.deployable&&!['crossbow','bazooka'].includes(w.type))text.push((english()?'Explosive ':'Разрывные ')+s.shells);
      label(hint,text.join(' · '));
    }
    return {update,resetAim,onStoneOrTree,afterHit,onKill,snare,echo,treeFall};
  };
})(globalThis);

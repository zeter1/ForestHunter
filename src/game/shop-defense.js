// Per-shop simulation. The seller owns payments, a post owns its ammunition.
// All times below advance only on an active hunt.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter,rules=ns.ai.shopGuards;
  const tau=Math.PI*2,restYaw=[-.71,.05,-.51,-.04,-.87];
  const turn=a=>a-tau*Math.round(a/tau);
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function createShopDefense(T,site,api){
    const guards=[],aim=new T.Vector3(),shoulder=new T.Vector3(),muzzle=new T.Vector3(),eject=new T.Vector3();
    const sight=new T.Ray(),shot=new T.Raycaster(),side=new T.Vector3(),point=new T.Vector3();
    const claims=new Map(),doorZ=site.z+api.front;
    let kit,scan=0;
    function hire(post){
      const weapon=api.weapons[post.type];
      kit??=ns.assets.createGuardKit(T);
      const view=kit.create(post,api.weapon(post.type,false,'guard'));
      const x=site.x+post.x,z=site.z+post.z;
      view.root.position.set(x,api.floor(x,z),z);
      const g={post,view,weapon,gun:rules.startGun(weapon),reloadSeconds:weapon.reload,
        random:ns.core.createSeededRng(0xa119+post.index*361),target:null,yaw:restYaw[post.index],
        pitch:.34,kick:0,ready:false,focus:0,lastShot:-Infinity};
      view.pose(g,0,true,0);
      api.scene.add(view.root);
      guards.push(g);
      scan=0;
    }
    function dispose(){
      for(const g of guards)api.scene.remove(g.view.root);
      guards.length=0;kit?.dispose();claims.clear();
    }
    function aimAt(b){
      aim.copy(b.mesh.position);aim.y+=.8*b.mesh.scale.x;
    }
    function clear(from,to){
      sight.origin.copy(from);sight.direction.subVectors(to,from);
      const distance=sight.direction.length();
      sight.direction.normalize();
      return !api.obstacle(sight,distance);
    }
    function findTarget(g,animals){
      const pos=g.view.root.position;
      shoulder.copy(pos);shoulder.y+=1.48;
      let chosen=null,best=Infinity;
      for(const b of animals){
        if(!api.alive(b))continue;
        const p=b.mesh.position,entrySq=(site.x-p.x)**2+(doorZ-p.z)**2;
        if(p.z<doorZ-2||entrySq>g.post.detect**2)continue;
        const score=rules.priority(entrySq,!!b.ram,b.state>=ns.ai.BS.CHASE,b.isBoss,claims.get(b)||0,g.target===b);
        if(score>=best)continue;
        aimAt(b);
        if(clear(shoulder,aim)){chosen=b;best=score;}
      }
      if(chosen)claims.set(chosen,1+(claims.get(chosen)||0));
      if(g.target!==chosen){
        g.focus=.15+g.random()*.15;g.gun.burst=0;g.target=chosen;
      }
    }
    function friendlyOnLine(pos,height,distance){
      point.copy(pos);point.y+=height;
      const along=point.sub(shot.ray.origin).dot(shot.ray.direction);
      if(along<0||along>distance)return false;
      point.addScaledVector(shot.ray.direction,-along);
      return Math.abs(point.y)<.96&&point.x**2+point.z**2<.31**2;
    }
    function shoot(g,b,now){
      const {post,gun,weapon,view}=g;
      view.mount.getWorldPosition(shoulder);view.muzzle.getWorldPosition(muzzle);
      if(!clear(shoulder,muzzle)||!clear(muzzle,aim))return;
      const ray=shot.ray;
      ray.origin.copy(muzzle);ray.direction.subVectors(aim,muzzle);
      const distance=ray.direction.length();
      if(distance<.1)return;
      ray.direction.normalize();
      side.set(ray.direction.z,0,-ray.direction.x).normalize();
      const crossSpeed=Math.abs(b.travelX*side.x+b.travelZ*side.z);
      const error=rules.dispersion(post,distance,crossSpeed,gun.burst,g.random);
      ray.direction.multiplyScalar(distance).addScaledVector(side,error.side);
      ray.direction.y+=error.up;ray.direction.normalize();
      // Hold fire if an ally or the hunter crosses this particular shot.
      if(friendlyOnLine(api.player,-.8,distance))return;
      for(const ally of guards)if(ally!==g&&friendlyOnLine(ally.view.root.position,.91,distance))return;
      if(!rules.fire(gun,post,weapon,g.random))return;
      g.lastShot=now;g.kick=1;
      shot.far=post.range+1;
      view.eject.getWorldPosition(eject);
      api.shoot(g,shot,eject);
    }
    function update(dt,now,animals,reduced){
      if(!guards.length||dt<=0||!api.active())return;
      scan-=dt;
      if(scan<=0){
        scan=.18;claims.clear();
        for(const g of guards)findTarget(g,animals);
      }
      for(const g of guards){
        const {post,view,gun,target:b}=g;
        const pos=view.root.position;
        rules.tickGun(gun,g.weapon,dt);
        g.kick=Math.max(0,g.kick-9*dt);
        g.focus=Math.max(0,g.focus-dt);
        if(b&&(!api.alive(b)||b.mesh.position.z<doorZ-2)){
          g.target=null;scan=0;
        }
        let yaw=restYaw[post.index]+.13*Math.sin(now*.55+post.index),pitch=.35,aligned=false;
        g.ready=!!g.target;
        if(g.ready){
          aimAt(b);
          const x=aim.x-pos.x,z=aim.z-pos.z,d=Math.hypot(x,z);
          yaw=Math.atan2(x,z)+Math.asin(Math.min(.9,.148/Math.max(.15,d)));
          pitch=Math.atan2(pos.y+1.505-aim.y,Math.max(.05,d-.117));
          aligned=d<=post.range&&Math.abs(turn(yaw-g.yaw))<.085&&Math.abs(pitch-g.pitch)<.08;
        }
        g.yaw+=clamp(turn(yaw-g.yaw),-dt*5.6,dt*5.6);
        g.pitch+=clamp(pitch-g.pitch,-dt*3.8,dt*3.8);
        view.pose(g,now,reduced,dt);
        if(aligned&&!g.focus&&!gun.reload&&gun.delay<=1e-8)shoot(g,b,now);
        if(!api.active())break;
      }
    }
    return {guards,update,hire,dispose};
  }
  ns.game.createShopDefense=createShopDefense;
})();

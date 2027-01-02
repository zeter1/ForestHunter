// The world adapters own placement, player focus, HUD and GPS. The scheduler
// alone owns the list (including descending cargo and recently opened shells).
(()=>{
  'use strict';
  const ns=ForestHunter.game;
  ns.createStashField=({T,scene,camera,player,position,environment,random,now,english,reduced,
    blocked,obstacle,guard,canGuard,reward,message,sound,text})=>{
    const {rules,kinds,tiers,boosts,create,loot,restore}=ns.stashes;
    const art=ForestHunter.assets.createStashArt(T,environment.field().atlas),views=new Map();
    const p=new T.Vector3(),eye=new T.Vector3(),look=new T.Vector3(),delta=new T.Vector3();
    const ray=new T.Ray(),frustum=new T.Frustum(),matrix=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(),1.7);
    const half=ns.CFG.worldSize/2,ground=environment.groundHeight;
    const d2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
    const far=s=>d2(position,s)>rules.safe**2;
    function hidden(s){
      if(!far(s))return false;
      camera.updateWorldMatrix(true,false);
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      sphere.center.set(s.x,s.y+.45,s.z);
      return !frustum.intersectsSphere(sphere);
    }
    function place(kind,list,near){
      const sites=ns.stashSites,air=kind==='drop';
      const anchors=kind==='tackle'?sites.landings:kind==='axe'?sites.logging:sites.all;
      for(let attempt=0;attempt<96;attempt++){
        const angle=random()*Math.PI*2;
        let x,z;
        if((air||near)&&attempt<42){
          const radius=air?85+random()*85:near===1?44+random()*28:78+random()*87;
          x=position.x+Math.sin(angle)*radius;z=position.z+Math.cos(angle)*radius;
        }else if(attempt<72&&(kind==='tackle'||kind==='axe'||random()<.58)){
          const [a,b]=anchors[Math.floor(random()*anchors.length)];
          const radius=9+random()*11;
          x=a+Math.cos(angle)*radius;z=b+Math.sin(angle)*radius;
        }else{
          x=(random()-.5)*(2*half-10);z=(random()-.5)*(2*half-10);
        }
        if(Math.max(Math.abs(x),Math.abs(z))>half-3)continue;
        const y=ground(x,z);p.set(x,y,z);
        if(!far(p)||(!air&&!hidden(p))||y<=ns.SEA_LEVEL+.18||list.some(s=>d2(s,p)<rules.gap**2))continue;
        if(Math.max(Math.abs(ground(x+.8,z)-y),Math.abs(ground(x-.8,z)-y),
          Math.abs(ground(x,z+.8)-y),Math.abs(ground(x,z-.8)-y))>.105)continue;
        // Airborne cargo also needs clearance for a 4.3 m canopy and its sway.
        if(blocked(p,air?6.6:1.28)||environment.field().onBoards(p,1.3)||environment.field().atWell(x,z,5.5)||
          environment.field().towers.some(t=>t.g.parent&&(x-t.entry[0])**2+(z-t.entry[1])**2<25)||
          environment.overlapsScenery(p,1,.95)||environment.inShrub(x,z))continue;
        return {x,y,z,yaw:random()*Math.PI*2};
      }
      return null;
    }
    const cycle=create(random,place,hidden,canGuard);
    const tr=(ru,en)=>english()?en:ru;
    const loc=pair=>pair[english()?1:0];
    const hint=document.getElementById('stash-hint'),panel=document.getElementById('stash-loot'),
      status=document.getElementById('stash-buffs');
    const active=player.hunt.boost;
    let previousHint=null,selected=0,receipt=null,previousLanguage=null;
    const night=()=>environment.weather().sound.night>.56;
    const living=s=>s.opened==null;
    const tracked=s=>living(s)&&(s.marked||s.kind==='drop'&&now()-s.land<rules.smoke||d2(position,s)<=rules.scan**2);
    function navigation(){
      const markers=cycle.list.filter(tracked).map(s=>({id:'stash-'+s.id,stash:true,serial:s.id,x:s.x,z:s.z,
        color:d2(position,s)<=rules.reach**2?tiers[s.rank][2]:null,marked:s.marked,air:s.kind==='drop'}));
      const target=markers.find(m=>m.serial===selected);
      if(!target)selected=0;
      return {markers,target};
    }
    function selectNext(){
      const {markers}=navigation();
      const next=markers[markers.findIndex(m=>m.serial===selected)+1];
      selected=next?.serial||0;
      return !!next;
    }
    function focus(){
      for(const s of cycle.list){
        if(!living(s)||s.land>now()||d2(position,s)>rules.reach**2||
          Math.abs(position.y-ns.CFG.playerHeight-s.y)>.95)continue;
        camera.getWorldPosition(eye);camera.getWorldDirection(look);
        delta.set(s.x,s.y+(views.get(s)?.h??.5)*.62,s.z).sub(eye);
        const along=delta.dot(look);
        if(along<=0||delta.lengthSq()-along*along>.57**2)continue;
        const reach=delta.length()-.12;
        ray.set(eye,delta.normalize());
        if(!obstacle(ray,reach))return s;
      }
      return null;
    }
    function showHint(s,bind){
      if(!s){hint.hidden=true;return;}
      const name=(s.night?tr('Ночь · ','Night · '):'')+loc(kinds[s.kind]);
      const label=loc(tiers[s.rank])+(s.guarded?tr(' · охраняется',' · guarded'):'');
      const [key,title,detail]=hint.children;
      if(!hint.hidden&&previousHint===s&&title.textContent===name&&key.textContent===bind)return;
      previousHint=s;key.textContent=bind;
      title.textContent=name;detail.textContent=label+tr(' · Открыть',' · Open');
      hint.style.setProperty('--tier',tiers[s.rank][2]);hint.hidden=false;
    }
    function label(o){
      const t=o.type;
      if(t==='module')return text('gear.'+ns.GEAR[o.id].mode)+' · '+text('weapon.'+ns.GEAR[o.id].weapon);
      if(t==='ammo')return o.n+' × '+text('ammo.'+o.id,{},text('weapon.'+o.id));
      if(t==='weapon')return text('weapon.'+o.id);
      if(t==='cash')return o.n+' $';
      if(t==='xp')return o.n+' XP';
      if(t==='heal')return '+'+Math.round(o.n)+' HP';
      if(t==='vitality')return tr('Предел здоровья','Max health')+' +'+o.n;
      if(t==='shells')return text('gear.shells')+' × '+o.n;
      if(t==='token')return tr('Золотой жетон · замена карт','Golden token · redraw');
      if(t==='map')return tr('Карта сокровищ','Treasure map')+' · '+Math.round(o.x)+', '+Math.round(o.z);
      return loc(boosts[t])+' · '+o.n+tr(' с',' s');
    }
    function showReceipt(s){
      panel.style.setProperty('--tier',tiers[s.rank][2]);
      const head=document.createElement('strong');
      head.textContent=loc(tiers[s.rank])+tr(' тайник',' cache');
      const rows=s.rewards.map(o=>{
        const el=document.createElement('div');el.textContent=label(o);return el;
      });
      panel.replaceChildren(head,...rows);panel.hidden=false;previousLanguage=english();
    }
    function open(s){
      const t=now();
      if(!cycle.open(s,t))return false;
      s.rewards=loot(s,player,ns.GEAR,random);
      for(const o of s.rewards){
        if(o.type==='map'){
          const target=cycle.treasure(t);
          if(target){
            selected=target.id;o.x=target.x;o.z=target.z;
            continue;
          }
          o.type='cash';o.n=100;
        }
        if(boosts[o.type])active[o.type]=t+o.n;
        else reward(o);
      }
      receipt=s;
      hint.hidden=true;showReceipt(s);
      sound(s.kind==='pack'||s.kind==='snare'?'egerCloth':s.kind==='crate'||s.kind==='axe'||s.kind==='stump'?'doorThud':'rifleRelease',.9);
      sound('pickup',.76);
      return true;
    }
    function update(time,dt){
      const flight=cycle.step(time,night());
      if(flight){
        selected=flight.id;
        message(tr('Воздушный груз · ','Airdrop · ')+Math.round(Math.sqrt(d2(position,flight)))+tr(' м',' m'),4200);
      }
      if(active.stim)restore(player,active.stim,time,dt);
      for(const [s,v] of views)if(!cycle.list.includes(s)||v.kind!==s.kind){
        scene.remove(v.root);views.delete(s);
      }
      for(const s of cycle.list){
        let v=views.get(s);
        if(!v){
          v=art.make(s);v.kind=s.kind;views.set(s,v);scene.add(v.root);
        }
        const distance=d2(position,s);
        if(distance<130**2)s.y=ground(s.x,s.z);
        art.sync(v,s,time,reduced(),distance<165**2);
        if(!living(s)||time<s.land)continue;
        if(s.guarded&&distance<68**2&&!s.guardsReady&&time>0)s.guardsReady=guard(s);
        if(player.hunt.gps&&distance<=rules.ping**2&&!s.beeped){
          s.beeped=true;sound('gpsTarget',.9);
          message(tr('GPS · Тайник рядом','GPS · Cache nearby'));
        }
      }
      if(receipt&&time-receipt.opened>=5){panel.hidden=true;receipt=null;}
      if(receipt&&previousLanguage!==english())showReceipt(receipt);
      if(time>=nextStatus){
        nextStatus=time+.25;
        const lines=[];
        for(const [key,end] of Object.entries(active))if(end>time)
          lines.push(loc(boosts[key])+' '+Math.ceil(end-time)+tr(' с',' s'));
        const map=cycle.list.find(s=>s.marked&&living(s));
        if(map&&!player.hunt.gps){
          const meters=Math.round(Math.sqrt(d2(position,map)));
          const angle=Math.atan2(map.x-position.x,position.z-map.z);
          const compass=tr('С СВ В ЮВ Ю ЮЗ З СЗ','N NE E SE S SW W NW').split(' ');
          lines.push(tr('Клад','Treasure')+' · '+compass[(Math.round(angle*4/Math.PI)+8)%8]+' '+meters+tr(' м',' m'));
        }
        const caption=lines.join('   ·   ');
        if(status.textContent!==caption)status.textContent=caption;
        status.hidden=!caption;
      }
    }
    let nextStatus=0;
    function start(){cycle.start(now(),night());update(now(),0);}
    return {start,update,focus,showHint,open,navigation,selectNext,list:cycle.list,
      taken:(point,radius)=>cycle.list.some(s=>d2(point,s)<(radius+.95)**2)};
  };
})();

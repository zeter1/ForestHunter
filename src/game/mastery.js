(function attachMastery(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./progression.js').shotgunLoad:root.ForestHunter.game.shotgunLoad);
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=Object.create(null);
  (ns.game??=Object.create(null)).mastery=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(shotgunLoad){
  'use strict';
  // Each id has one base and one evolution. A hunt never persists to the next run.
  const roles={
    burst:0,feed:0,mark:0,bounce:0,pistol:0,short:0,stop:0,steady:0,quiet:0,timber:0,
    wrap:1,dodge:1,guard:1,rush:1,lure:2,herd:2,echo:2,trail:2
  };
  const signature={smg:'burst',rifle:'short',shotgun:'stop',sniper:'steady',crossbow:'quiet',pistol:'pistol',bazooka:'timber'};
  const required={feed:['smg','rifle'],herd:['trap'],echo:['mine'],bounce:['pistol','smg','rifle','sniper']};
  for(const [type,id] of Object.entries(signature))required[id]=[type];
  const pairs=[['burst','feed','mark','short','pistol','steady'],['dodge','wrap','guard','rush'],['lure','herd','echo','timber'],['trail','bounce','quiet','mark'],['stop','dodge','herd']];
  const opening=[[null,'wrap','lure'],['feed','dodge','herd'],['mark','guard','echo']];
  const rare=['bigGame','tempo'];
  const hardContract={kills:10,headshots:6,elite:3,combo:5};
  const bonuses=['supply','care','bounty','respite','cache','pay','award'];
  function create(){
    return {owned:{},mastered:{},history:[],stats:{},swap:false,crowns:0,
      guardAt:0,rushAt:0,rushEnd:0,walkEnd:0,counterEnd:0,hipEnd:0,healAt:0,wound:0,
      lureAt:0,streak:0,lastHit:0,target:null,triggerAt:-Infinity,triggerCount:0,
      focus:null,focusAt:0,trail:null,trailEnd:0,senseEnd:0,senseUsed:false,
      shells:0,vest:false,pack:false,tokens:0};
  }
  function multiplier(level){return (100+12*(Math.max(1,level)-1))/100;}
  function active(id,player,prefs){
    if(required[id]&&!player.weapons.some(w=>required[id].includes(w.type)))return false;
    if(id==='stop'&&!player.weapons.some(w=>w.type==='shotgun'&&shotgunLoad(w).count>=5))return false;
    if(prefs.unlimitedArsenal&&id==='feed')return false;
    if(prefs.invulnerable&&['wrap','guard','rush'].includes(id))return false;
    return !prefs.stopBoars||!['lure','herd','dodge','stop','quiet','timber'].includes(id);
  }
  function partner(s,id){return Object.keys(s.owned).find(other=>other!==id&&pairs.some(p=>p.includes(id)&&p.includes(other)));}
  function levelOptions(s,player,prefs,exclude=[],rng=Math.random){
    const type=player.weapons[player.curWeapon]?.type;
    const equipped=signature[type];
    const draft=opening[s.history.filter(row=>!row.master&&Object.hasOwn(roles,row.id)).length];
    const preferred=exclude.length?['bounce','rush','trail']:draft?.slice();
    if(preferred&&!exclude.length){
      if(!preferred[0])preferred[0]=equipped;
      if(type==='trap'||type==='mine')preferred[2]=type==='trap'?'herd':'echo';
    }
    const valid=id=>!exclude.includes(id)&&active(id,player,prefs);
    const pool=Object.keys(roles).filter(id=>valid(id)&&!s.owned[id]);
    const options=[];
    function take(role){
      const ids=pool.filter(id=>roles[id]===role);
      if(!ids.length)return;
      const match=ids.filter(id=>partner(s,id));
      const featured=preferred?.[role];
      const pick=ids.includes(featured)?[featured]:match.length&&rng()<.66?match:ids;
      const id=pick[Math.floor(rng()*pick.length)];
      options.push(id);pool.splice(pool.indexOf(id),1);
    }
    for(let i=0;i<3;i++)take(i);
    while(options.length<3&&pool.length)take(roles[pool[0]]);
    // No repeated permanent buffs. Exhausted builds still have a usable choice.
    const extra=bonuses.filter(id=>!exclude.includes(id)&&
      !(id==='supply'&&(prefs.unlimitedArsenal||!player.weapons[player.curWeapon]))&&
      !(id==='cache'&&s.shells>12)&&
      !(id==='care'&&(prefs.invulnerable||player.hp>=player.maxHp))&&
      !(id==='respite'&&(prefs.invulnerable||prefs.stopBoars)));
    for(const id of extra)if(options.length<3)options.push(id);
    return options;
  }
  function evolutionOptions(s,player,prefs){
    if(!s.crowns)return [];
    return Object.keys(s.owned).filter(id=>Object.hasOwn(roles,id)&&!s.mastered[id]&&active(id,player,prefs)).slice(-3);
  }
  function learn(s,id,level,master=false){
    if(master){
      if(!s.crowns||!s.owned[id]||s.mastered[id]||!Object.hasOwn(roles,id))return false;
      s.crowns--;s.mastered[id]=true;
    }else{
      if(s.owned[id]||!Object.hasOwn(roles,id)&&!rare.includes(id))return false;
      s.owned[id]=true;
      s.stats[id]={uses:0,healed:0,prevented:0,damage:0,kills:0};
    }
    s.history.push({level,id,master});
    return true;
  }
  function contractReward(s,c,level){
    s.swap=true;
    if(!Object.hasOwn(hardContract,c.id)||!Number.isFinite(c.target)||c.target<hardContract[c.id])return null;
    const id=rare.find(key=>!s.owned[key]);
    if(id)learn(s,id,level);
    return id;
  }
  function count(s,id){s.stats[id].uses++;}
  // Credit only the actual extra damage (no overkill). A finishing blow belongs
  // to a single ability, even when multiple conditions affect the same hit.
  function credit(s,id,before,after,hp,activation=true){
    const stat=s.stats[id];
    if(activation)stat.uses++;
    stat.damage+=Math.max(0,Math.min(hp,after)-Math.min(hp,before));
    if(before<hp&&after>=hp)stat.kills++;
  }
  function wound(s,player,amount,animal,now){
    let anchored=false,guarded=false;
    if(animal&&s.owned.guard&&now>=s.guardAt){
      guarded=true;
      const actual=Math.max(1,Math.round(amount*.5));
      s.guardAt=now+12;count(s,'guard');s.stats.guard.prevented+=amount-actual;amount=actual;
      if(s.mastered.guard){anchored=true;s.walkEnd=Math.max(s.walkEnd,now+2);}
    }
    const hp=player.hp,after=Math.max(0,hp-amount);
    if(after>0&&s.owned.wrap){s.wound=Math.min(20,amount*.5);s.healAt=now+5;}
    if(after>0&&s.owned.rush&&hp>=player.maxHp*.35&&after<player.maxHp*.35&&now>=s.rushAt){
      s.rushAt=now+20;s.rushEnd=now+4;count(s,'rush');
    }
    return {after,anchored,guarded};
  }
  function recover(s,player,now){
    if(!s.wound||now<s.healAt||player.hp<=0)return;
    const healed=Math.min(s.wound,player.maxHp-player.hp);
    s.wound=0;
    if(healed>0){player.hp+=healed;count(s,'wrap');s.stats.wrap.healed+=healed;}
  }
  function evade(s,now){
    if(!s.owned.dodge)return;
    count(s,'dodge');s.walkEnd=Math.max(now+3,s.walkEnd);
    if(s.mastered.dodge)s.counterEnd=now+3;
  }
  function beginShot(s,volley,type,now){
    if(!volley)return;
    if(s.counterEnd>now){volley.counter=true;s.counterEnd=0;}
    volley.rage=s.mastered.rush&&now<s.rushEnd;
    if(type==='rifle'){
      s.triggerCount=now-s.triggerAt>=.5?1:s.triggerCount+1;
      s.triggerAt=now;volley.burst=s.triggerCount;
    }
    if(s.shells>0&&type!=='crossbow'){s.shells--;volley.shell=true;}
    if(now-s.focusAt>=1)volley.focus=s.focus;
  }
  function hit(s,b,type,v,head,base,now,range){
    let amount=base;
    const boost=(id,pct)=>{
      const next=Math.min(base*2.35,amount+base*pct);
      // Dodge and rush count the evasion or the health threshold, not each pellet.
      credit(s,id,amount,next,b.hp,id!=='dodge'&&id!=='rush');amount=next;
    };
    if(v.counter)boost('dodge',.5);
    if(v.rage)boost('rush',.35);
    if(s.owned.bigGame&&(b.isBoss||b.variantKey!=='normal'))boost('bigGame',.15);
    if(s.owned.mark&&!head&&b.markEnd>now&&b.markShot!==v.id)boost('mark',.25);
    if(s.owned.mark&&head&&!(b.markEnd>now)){
      b.markEnd=now+4;b.markShot=v.id;b.relay=false;
    }
    if(type==='pistol'&&s.owned.pistol){
      if(!head&&b.followEnd>now){boost('pistol',.75);b.followEnd=0;}
      if(head)b.followEnd=now+(s.mastered.pistol?3:1.5);
    }
    if(type==='sniper'&&s.owned.steady&&v.focus===b&&range>=25&&b.hp===b.maxHp)boost('steady',s.mastered.steady?.75:.45);
    if(type==='shotgun'&&s.owned.stop){
      const hits=v.pellets??=new Map();
      const n=(hits.get(b)||0)+1;hits.set(b,n);
      if(n===5&&!b.isBoss&&!(b.stopReady>now)){
        b.stopReady=now+6;b.noCharge=Math.max(b.noCharge||0,now+(s.mastered.stop?4:2));count(s,'stop');
      }
    }
    if((type==='smg'&&s.owned.burst||type==='rifle'&&s.owned.short)&&v.id>s.lastHit){
      s.streak=s.target===b&&s.lastHit+1===v.id&&s.lastType===type?s.streak+1:1;
      s.lastHit=v.id;s.target=b;s.lastType=type;
      if(type==='smg'&&s.streak===4){
        s.streak=0;boost('burst',.6);v.pierce=s.mastered.burst;
      }
      if(type==='rifle'&&v.burst===3&&s.streak>=3)boost('short',s.mastered.short?1:.7);
    }
    return amount;
  }
  function refill(s,w,unlimited,now){
    if(!s.owned.feed||unlimited||!w||!['smg','rifle'].includes(w.type))return;
    const rounds=Math.min(w.magazine-w.curAmmo,w.totalAmmo,w.type==='smg'?6:4);
    if(rounds>0){
      w.totalAmmo-=rounds;w.curAmmo+=rounds;
      if(w.reloading&&w.emptyReload){
        w.reloading=false;w.reloadLeft=w.reloadDuration=0;w.emptyReload=false;
      }
    }
    if(s.mastered.feed)s.hipEnd=now+3;
    if(rounds>0||s.mastered.feed)count(s,'feed');
  }
  return {roles,signature,rare,hardContract,bonuses,create,multiplier,active,partner,levelOptions,evolutionOptions,learn,contractReward,count,credit,wound,recover,evade,beginShot,hit,refill};
});

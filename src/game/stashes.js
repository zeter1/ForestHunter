// Hunt-time rules. No rendering, inventory writes or wall-clock timers.
(function(root,factory){
  'use strict';
  const ns=root.ForestHunter??=Object.create(null);
  const api=factory();
  (ns.game??=Object.create(null)).stashes=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis,function(){
  'use strict';
  const rules=Object.freeze({initial:7,limit:15,reach:2.5,gap:40,safe:35,scan:80,ping:25,fall:18,smoke:65,linger:3});
  const tiers=[
    ['Обычный','Common','#e6e9db',1,2],['Необычный','Uncommon','#83e58b',2,2],
    ['Редкий','Rare','#80c4ff',2,3],['Эпический','Epic','#d2a3ff',3,4],
    ['Легендарный','Legendary','#ffc35c',4,5]
  ];
  const kinds={
    crate:['Деревянный ящик','Wooden crate','ammo cash heal'],
    pack:['Потерянный рюкзак','Lost backpack','cash weapon ammo heal'],
    tools:['Ящик оружейника','Gunsmith’s toolbox','module module ammo'],
    medic:['Медицинский чемодан','Medical case','heal stim vitality'],
    army:['Армейский контейнер','Army container','military shells ammo'],
    drum:['Ржавая бочка','Rusty drum','ammo mine cash'],
    stump:['Полый пень','Hollow stump','cash rare'],
    stones:['Схрон под камнями','Rock cache','weapon ammo'],
    snare:['Сумка зверолова','Trapper’s bag','trap mine trapMod'],
    case:['Металлический кейс','Metal case','premium rare'],
    drop:['Воздушный груз','Airdrop','premium rare shells'],
    tackle:['Рыбацкий ящик','Tackle box','crossbow bolts cash heal'],
    axe:['Тайник лесоруба','Logger’s stash','blade heal vitality'],
    safe:['Закопанный сейф','Buried safe','rich'],
    legend:['Тайник легендарного охотника','Legendary hunter’s cache','premium rare lynx']
  };
  const boosts={
    speed:['Адреналин','Adrenaline',60],stim:['Стимулятор','Stimulant',30],
    plate:['Бронепластина','Armor plate',60],sense:['Инстинкт','Instinct',20],
    luck:['Удача охотника','Hunter’s luck',60],supply:['Боевой запас','Ammo rush',20]
  };
  const pick=(a,r)=>a[Math.floor(r()*a.length)];
  const types=Object.keys(kinds).filter(k=>k!=='drop'&&k!=='legend');
  function tier(n){return n<.45?0:n<.75?1:n<.90?2:n<.98?3:4;}
  function create(random,place,hidden,canGuard=()=>true){
    const list=[];
    let serial=0,next=0,flight=0;
    function put(time,dark,air=false,near=0){
      if(list.length>=rules.limit)return null;
      const rank=air?(random()<.2?4:3):tier(random());
      const unused=types.filter(k=>list.every(s=>s.kind!==k));
      const kind=air?'drop':rank===4?'legend':pick(unused.length?unused:types,random);
      const point=place(kind,list,near);
      if(!point)return null;
      const night=!air&&dark&&(!list.some(s=>s.night)||random()<.22);
      const guarded=!air&&rank>=2&&canGuard(point)&&!list.some(s=>s.guarded&&s.opened==null)&&random()<.42;
      const land=time+(air?rules.fall:0);
      const s={...point,id:++serial,kind,rank,night,guarded,land,opened:null,
        expires:land+480+random()*240,marked:false,beeped:false};
      list.push(s);
      return s;
    }
    function start(time,dark){
      if(serial)return;
      for(let attempt=0;list.length<rules.initial&&attempt<rules.initial*2;attempt++){
        put(time,dark,false,list.length===0?1:list.length===1?2:0);
      }
      next=time+30+random()*30;flight=time+300+random()*300;
    }
    function step(time,dark){
      for(let i=list.length-1;i>=0;i--){
        const s=list[i];
        if(s.opened!=null?time-s.opened>=rules.linger:time>=s.expires&&hidden(s))list.splice(i,1);
      }
      if(time>=flight){
        // A visible cache can outlive its timer. Wait for a free slot in that case.
        const drop=put(time,dark,true);
        flight=drop?time+300+random()*300:time+5;
        if(drop)return drop;
      }
      if(time>=next){
        next=time+30+random()*30;
        // Keep a slot for cargo unless an off-screen cache will expire first.
        if(list.length<rules.limit-1||list.some(s=>s.opened!=null||s.expires<=flight&&hidden(s)))
          put(time,dark,false,random()<.36?2:0);
      }
      return null;
    }
    function open(s,time){
      if(!s||s.opened!=null||s.land>time||!list.includes(s))return false;
      s.opened=time;s.marked=false;
      return true;
    }
    function treasure(time){
      const possible=list.filter(s=>s.opened==null&&!s.marked&&s.land<=time&&s.kind!=='drop'&&hidden(s));
      const s=possible.find(s=>s.rank===4)||pick(possible,random);
      if(!s)return null;
      s.rank=4;s.kind='legend';s.marked=true;
      s.expires=Math.max(s.expires,time+480);
      return s;
    }
    return {start,step,open,treasure,list};
  }

  // Resolve the whole pack before presenting it. Later modules may match a gun
  // won in this very pack. A training replica never counts as an owned weapon.
  function loot(s,player,gear,random){
    const owned=new Set(player.weapons.filter(w=>!w.assistanceOnly).map(w=>w.type));
    const known=new Set(player.hunt.workshop);
    const out=[],rank=s.rank,[,,,low,high]=tiers[rank];
    const count=low+Math.floor(random()*(high-low+1));
    const injury=player.hp/player.maxHp;
    const standard=['smg','shotgun','crossbow','rifle','sniper','bazooka'];
    const currency=()=>({type:'cash',n:(2+rank+Math.floor(random()*(4+rank)))*10});
    const guns=ids=>{
      const id=pick(ids,random);
      if(owned.has(id))return {type:'ammo',id};
      owned.add(id);
      return {type:'weapon',id};
    };
    function part(key){
      const options=Object.keys(gear).filter(id=>{
        const g=gear[id];
        return g.weapon&&owned.has(g.weapon)&&!known.has(id)&&(!g.stashOnly||key==='lynx');
      });
      const matches=options.filter(id=>{
        const g=gear[id];
        switch(key){
          case 'lynx':return g.stashOnly;
          case 'rare':return g.rarity>=2;
          case 'trapMod':return g.weapon==='mine'||g.weapon==='trap';
          case 'blade':return g.weapon==='sword';
          case 'optic':return g.mode==='thermal'||g.mode==='muffler'||g.mode==='laser';
          default:return g.rarity<=rank+1;
        }
      });
      const id=pick(matches.length?matches:options.filter(id=>!gear[id].stashOnly),random);
      if(!id)return currency();
      known.add(id);
      return {type:'module',id};
    }
    function item(key){
      switch(key){
        case 'rich':return {type:'cash',n:250+50*Math.floor(random()*6)};
        case 'ammo':return {type:'ammo'};
        case 'bolts':return owned.has('crossbow')?{type:'ammo',id:'crossbow'}:guns(['crossbow']);
        case 'military':return guns(['rifle','sniper']);
        case 'weapon':return guns(standard);
        case 'premium':return guns(['sniper','rifle','bazooka']);
        case 'mine':case 'trap':case 'crossbow':return guns([key]);
        case 'module':case 'rare':case 'blade':case 'optic':case 'trapMod':case 'lynx':return part(key);
        case 'shells':return player.hunt.shells<18?{type:key,n:Math.min(6,18-player.hunt.shells)}:currency();
        case 'xp':return {type:key,n:50*(1+Math.floor(random()*6))};
        case 'heal':return injury<1?{type:key,n:Math.min(30,player.maxHp-player.hp)}:currency();
        case 'vitality':return {type:key,n:5};
        case 'token':case 'map':return {type:key};
        default:return boosts[key]?{type:key,n:boosts[key][2]}:currency();
      }
    }
    const theme=kinds[s.kind][2].split(' '),used=new Set();
    const extras=['ammo','cash','xp','token','heal','map',...Object.keys(boosts)];
    if(rank>=2)extras.push('module','rare','shells','lynx');
    if(s.night)theme.push('optic','optic','optic');
    for(let i=0;i<count;i++){
      const available=k=>!used.has(k)&&!out.some(o=>o.type===k);
      let choices=(i===0||random()<.35?theme:extras).filter(available);
      if(!choices.length)choices=extras.filter(available);
      if(rank===4&&i===1&&!out.some(o=>o.type==='module'))choices=['rare','lynx'];
      const key=injury<.28&&!out.some(o=>o.type==='heal')&&random()<.6&&
        (i>0||count===1)?'heal':pick(choices.length?choices:['cash'],random);
      used.add(key);
      out.push(item(key));
    }
    return out;
  }
  function restore(player,end,now,dt){
    const elapsed=Math.max(0,Math.min(dt,end-now+dt));
    if(elapsed>0&&player.hp>0)player.hp=Math.min(player.maxHp,player.hp+elapsed*2);
  }
  return {rules,tiers,kinds,boosts,tier,create,loot,restore};
});

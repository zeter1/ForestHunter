(function attachGameLocale(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  (ns.ui??=(Object.create(null))).gameLocale=api;
})(typeof globalThis!=='undefined'?globalThis:this,function createGameLocale(){
  'use strict';
  // Stable presentation keys; simulation IDs and saved data never depend on language.
  const messages=Object.freeze({
    "loadFailureTitle":["Не удалось загрузить Three.js","Three.js failed to load"],
    "loadFailureBody":["Проверьте подключение к интернету и перезагрузите страницу. Игра попробовала загрузить библиотеку с двух серверов.","Check your internet connection and reload the page. The game tried loading the library from two servers."],
    "health":["ЗДОРОВЬЕ {hp} / {max}","HEALTH {hp} / {max}"],
    "armor":["🛡 БРОНЯ −{percent}%","🛡 ARMOR −{percent}%"],
    "weaponStats":["Урон: {damage} | {ammo}","Damage: {damage} | {ammo}"],
    "deployableStats":["Урон: {damage} | Установлено: {installed}/{max}","Damage: {damage} | Placed: {installed}/{max}"],
    "contract":["КОНТРАКТ","CONTRACT"],
    "contractWaiting":["Будет выдан после начала охоты","Assigned when the hunt begins"],
    "contractCompleted":["КОНТРАКТ ВЫПОЛНЕН","CONTRACT COMPLETE"],
    "contractProgress":["{description}: {progress} / {target}","{description}: {progress} / {target}"],
    "contractReward":["Награда: {score} очков + припасы","Reward: {score} points + supplies"],
    "reload":["ПЕРЕЗАРЯДКА","RELOADING"],
    "score":["Очки: ","Score: "],
    "level":["Ур. ","Lvl. "],
    "boars":["Кабанов: ","Boars: "],
    "kills":["Убито: ","Kills: "],
    "combo":["СЕРИЯ ×{count}","STREAK ×{count}"],
    "bossName":["☠ АЛЬФА-ВЕПРЬ ☠","☠ ALPHA BOAR ☠"],
    "pauseHint":["ESC — пауза","ESC — pause"],
    "enemyLegend":["Рыжий — быстрый · Серый — бронированный · Красный — бешеный","Orange — fast · Gray — armored · Red — rabid"],
    "bossDefeated":["☠ АЛЬФА-ВЕПРЬ ПОВЕРЖЕН! +{points} очков ☠","☠ ALPHA BOAR DEFEATED! +{points} points ☠"],
    "bossApproaches":["⚠️ АЛЬФА-ВЕПРЬ ПРИБЛИЖАЕТСЯ! ⚠️","⚠️ ALPHA BOAR APPROACHING! ⚠️"],
    "pickupWeapon":["🔫 Оружие: {weapon}","🔫 Weapon: {weapon}"],
    "healthFull":["❤️ Здоровье полное","❤️ Health full"],
    "pickupHealth":["❤️ Аптечка (+30 HP)","❤️ Medkit (+30 HP)"],
    "pickupAmmo":["🎯 Патроны: {ammo}","🎯 Ammo: {ammo}"],
    "duplicateWeapon":["📦 Патроны для {weapon} +{count}","📦 Ammo for {weapon} +{count}"],
    "weaponCollected":["✅ Подобрано: {weapon}!","✅ Collected: {weapon}!"],
    "ammoCollected":["+{count} {ammo}","+{count} {ammo}"],
    "deadlyShot":["☠ СМЕРТЕЛЬНЫЙ ВЫСТРЕЛ!","☠ DEADLY SHOT!"],
    "barrelExploded":["💥 Красная бочка взорвана","💥 Red barrel exploded"],
    "headshotFeed":["🎯 Попадание в голову","🎯 Headshot"],
    "criticalHeadshot":["🎯💥 КРИТ В ГОЛОВУ!","🎯💥 CRITICAL HEADSHOT!"],
    "headshot":["🎯 В ГОЛОВУ!","🎯 HEADSHOT!"],
    "critical":["💥 КРИТ!","💥 CRITICAL HIT!"],
    "autoReload":["🔄 Автоматическая перезарядка","🔄 Auto reload"],
    "trapLimit":["⚠ Уже установлено максимум капканов","⚠ Trap limit reached"],
    "mineLimit":["⚠ Уже установлено максимум мин","⚠ Mine limit reached"],
    "deployBlocked":["⚠ Здесь нельзя установить","⚠ Cannot place here"],
    "trapPlaced":["🪤 Капкан установлен","🪤 Trap placed"],
    "minePlaced":["💣 Мина установлена","💣 Mine placed"],
    "bossTrapped":["🪤 Босс пойман в капкан","🪤 Boss caught in trap"],
    "boarTrapped":["🪤 Кабан пойман в капкан","🪤 Boar caught in trap"],
    "mineTriggered":["💥 Мина сработала","💥 Mine triggered"],
    "secondChance":["⚡ ВТОРОЙ ШАНС!","⚡ SECOND CHANCE!"],
    "fatalHit":["☠ СМЕРТЕЛЬНЫЙ УДАР","☠ FATAL HIT"],
    "streakReward":["🏆 Награда за серию ×{count}: +{points} и припасы","🏆 Streak reward ×{count}: +{points} and supplies"],
    "eliteDefeated":["⚠ {enemy} повержен · +{points}","⚠ {enemy} defeated · +{points}"],
    "streakFeed":["🔥 Серия ×{count} · +{points}","🔥 Streak ×{count} · +{points}"],
    "newContract":["📜 Новый контракт: {title}","📜 New contract: {title}"],
    "contractAward":["✅ КОНТРАКТ ВЫПОЛНЕН! +{points} очков","✅ CONTRACT COMPLETE! +{points} points"],
    "suppliesAward":["🎁 Награда: опыт, здоровье и боеприпасы","🎁 Reward: XP, health and ammo"],
    "upgradeAcquired":["{name}!","{name}!"],
    "adaptiveLower":["⚙ Автооптимизация снизила нагрузку","⚙ Auto optimization reduced load"],
    "adaptiveRestore":["✨ Полное качество восстановлено","✨ Full quality restored"],
    "adaptivePartialRestore":["✨ Качество частично восстановлено","✨ Quality partially restored"],
    "qualityChanged":["🖥 Графика: {quality}","🖥 Graphics: {quality}"],
    "quality.low":["низкая","low"],
    "quality.medium":["средняя","medium"],
    "quality.ultra":["ULTRA","ULTRA"],
    "quality.high":["высокая","high"],
    "contract.title.kills":["Зачистка","Sweep"],
    "contract.desc.kills":["Уничтожьте кабанов","Eliminate boars"],
    "contract.title.headshots":["Меткий охотник","Sharpshooter"],
    "contract.desc.headshots":["Попадите в голову","Land headshots"],
    "contract.title.elite":["Опасная добыча","Dangerous prey"],
    "contract.desc.elite":["Уничтожьте особых кабанов","Eliminate special boars"],
    "contract.title.combo":["Без передышки","Unrelenting"],
    "contract.desc.combo":["Достигните серии убийств","Achieve a kill streak"],
    "weapon.pistol":["Пистолет","Pistol"],
    "weapon.smg":["ПП «Бизон»","Bizon SMG"],
    "weapon.shotgun":["Дробовик","Shotgun"],
    "weapon.rifle":["АКМ","AKM"],
    "weapon.sniper":["СВД","SVD"],
    "weapon.crossbow":["Арбалет","Crossbow"],
    "weapon.bazooka":["Базука","Launcher"],
    "weapon.trap":["Капкан","Trap"],
    "weapon.mine":["Мина","Mine"],
    "ammo.pistol":["9мм","9 mm"],
    "ammo.smg":["9мм пп","9 mm SMG"],
    "ammo.shotgun":["дробь","shotgun shells"],
    "ammo.rifle":["7.62мм","7.62 mm"],
    "ammo.sniper":["12.7мм","12.7 mm"],
    "ammo.crossbow":["стрелы","bolts"],
    "ammo.bazooka":["ракеты","rockets"],
    "ammo.trap":["капканы","traps"],
    "ammo.mine":["мины","mines"],
    "ammo.generic":["патроны","ammo"],
    "ammo.fallback":["патронов","ammo"],
    "enemy.normal":["Кабан","Boar"],
    "enemy.runner":["Быстрый кабан","Fast boar"],
    "enemy.armored":["Бронированный кабан","Armored boar"],
    "enemy.rabid":["Бешеный кабан","Rabid boar"],
  });
  const normalize=language=>language==='en'?'en':'ru';
  const message=(key,args={},fallback='')=>({key,args,fallback});
  function format(key,args={},language='ru',fallback=''){
    const pair=Object.hasOwn(messages,key)?messages[key]:null;
    const template=pair?pair[normalize(language)==='en'?1:0]:String(fallback);
    return template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g,(_,name)=>{
      const value=Object.hasOwn(args,name)?args[name]:'';
      return value&&typeof value==='object'&&typeof value.key==='string'
        ?render(value,language):String(value??'');
    });
  }
  function render(value,language='ru'){
    return typeof value==='string'?value:format(value.key,value.args,language,value.fallback);
  }
  return {normalize,message,format,render};
});

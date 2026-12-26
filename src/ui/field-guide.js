(function(root){
  'use strict';
  const ns=root.ForestHunter,ui=ns.ui;
  // Read current bindings and tuning when the dialog opens. This guide owns no settings.
  ui.fieldGuide=function(host){
    const {menu}=ui,lang=menu.prefs.language,en=lang==='en';
    const {CFG,GEAR,SHOP_RESTOCK_SECONDS}=ns.game;
    const t=(ru,eng)=>en?eng:ru;
    const fmt=n=>n.toLocaleString(lang);
    const msg=key=>ui.gameLocale.format(key,{},lang);
    const bind=action=>{
      const code=menu.prefs.keys[action];
      return en&&code==='Space'?'Space':menu.keyText(code);
    };
    const interact=menu.keyAction('KeyE')?'F4':'E';
    function el(parent,tag,cls='',text){
      const node=document.createElement(tag);if(cls)node.className=cls;
      if(text!==undefined)node.textContent=text;
      parent.append(node);return node;
    }
    const book=el(host,'div','forest-guide');
    const hero=el(book,'div','guide-cover');
    const title=el(hero,'h3','','Forest ');el(title,'span','','Hunter');
    el(hero,'p','',t(
      'Одиночная охота на выживание. Начните с пистолета, выполняйте контракты и соберите снаряжение для встречи с Альфа-вепрём. После победы охота продолжается.',
      'A single-player survival hunt. Start with a pistol, complete contracts and gear up for the Alpha boar. The hunt continues after you defeat it.'));
    const start=el(book,'ol','guide-first');
    for(const text of [
      t('Удерживайте ПКМ и нажмите ЛКМ, чтобы выстрелить. Попадание в голову наносит в 1,8 раза больше урона.',
        'Hold the right mouse button to aim and click the left to fire. Headshots deal 1.8× damage.'),
      t('Когда кабан бросится вперёд, уйдите в сторону. Подойдите к припасам, чтобы подобрать их.',
        'Step sideways when a boar charges. Walk over supplies to collect them.'),
      t('В «Лесном арсенале» нажмите '+interact+' у прилавка, чтобы купить оружие или продать трофеи.',
        'At the Forest Arsenal counter, press '+interact+' to buy weapons or sell trophies.')
    ])el(start,'li','',text);
    function section(icon,ru,eng,tag=''){
      const d=el(book,'details','guide-chapter');
      const s=el(d,'summary');
      s.insertAdjacentHTML('beforeend',ui.icon(icon));el(s,'span','',t(ru,eng));
      if(tag)el(s,'small','',tag);
      return el(d,'div','guide-content');
    }
    function info(parent,title,desc){
      const line=el(parent,'div','guide-entry');
      el(line,'strong','',title);el(line,'p','',desc);return line;
    }
    function control(parent,title,value){
      const line=el(parent,'div','guide-binding');
      el(line,'span','',title);el(line,'kbd','',value);
    }
    const keys=section('keyboard','Управление и навигация','Controls and navigation');
    control(keys,t('Вперёд, влево, назад, вправо','Forward, left, back, right'),['up','left','down','right'].map(bind).join(' · '));
    control(keys,t('Бег и прыжок','Run and jump'),bind('run')+' / '+bind('jump'));
    control(keys,t('Прицел и выстрел','Aim and fire'),t('ПКМ / ЛКМ','RMB / LMB'));
    control(keys,t('Перезарядка','Reload'),bind('reload'));
    control(keys,t('Выбрать оружие','Switch weapon'),t('1–9 / колесо','1–9 / wheel'));
    control(keys,t('Дверь, торговля, снять капкан','Door, trade, retrieve trap'),interact);
    if(!menu.keyAction('KeyV'))control(keys,t('Осмотреть снаряжение в покое','Inspect gear while idle'),'V');
    control(keys,t('Выбрать купленный GPS','Select purchased GPS'),t('Колесо','Wheel'));
    control(keys,t('GPS · карта или компас','GPS · map or compass'),t('ЛКМ','LMB'));
    control(keys,t('GPS · магазин и лагеря','GPS · shop and camps'),t('ПКМ','RMB'));
    control(keys,t('Пауза и продолжение','Pause and resume'),'Esc');
    control(keys,t('Выбрать приём','Pick a skill'),t('1–3 / стрелки и Enter','1–3 / arrows and Enter'));
    el(keys,'p','',t('Клавиши движения, бега, прыжка и перезарядки можно сменить в «Управлении». Если назначить E на другое действие, взаимодействие перейдёт на F4.',
      'Rebind movement, run, jump and reload in Controls. If E is assigned to another action, interaction moves to F4.'));

    const weapons=section('crit','Оружие, капканы и мины','Weapons, traps and mines','9');
    el(weapons,'p','',t('Указан базовый урон без приёмов. Для выстрела держите ПКМ. Из «Бизона» можно стрелять от бедра. Для ловушек выберите место на земле и нажмите ЛКМ.',
      'Damage values are before level and skill bonuses. Hold aim to shoot. The Bizon can also fire from the hip. To place a trap or mine, look at the ground and left-click.'));
    const tactics={
      pistol:t('Прицельтесь в голову, затем перенесите огонь на корпус. Каждый выстрел требует нового нажатия.',
        'Aim for the head, then follow up with a body shot. Click once per shot.'),
      smg:t('Удерживайте спуск. Против одиночной цели держите очередь на одном звере, чтобы сработала «Отсечка».',
        'Hold the trigger. Keep a burst on a single target to trigger Controlled fire.'),
      shotgun:t('В залпе восемь дробин. Подпустите зверя поближе, чтобы больше дробин попало в цель.',
        'Each shot fires eight pellets. Close the distance to land more of them.'),
      rifle:t('Автоматический огонь только с прицелом. С приёмом «Короткая очередь» делайте паузу после третьего выстрела.',
        'Automatic fire requires aiming. With Short burst, pause after the third round.'),
      sniper:t('В прицеле колесо мыши меняет увеличение. Для «Выдержки» найдите невредимого зверя в 25 м или дальше.',
        'Scroll while aiming to adjust zoom. For Steady aim, find an uninjured boar at least 25 m away.'),
      crossbow:t('Стрела летит до цели. Берите упреждение по бегущему кабану и учитывайте время натяжения следующей стрелы.',
        'Bolts take time to reach the target. Lead moving boars and allow time to load the next bolt.'),
      bazooka:t('Прямое попадание ракеты убивает зверя. Взрыв задевает соседей. Свалите дерево на тропу, если изучили «Лесоповал».',
        'A direct hit kills a boar. The blast hits nearby animals. With Timber, fell a tree across their path.'),
      trap:t('Захватывает наступившего зверя, в том числе Альфу. Пустой капкан действует '+CFG.deployableLifetime+' с. Чтобы вернуть его, посмотрите на него вблизи и удерживайте '+interact+' 0,6 с.',
        'Holds the animal that steps on it, including Alpha. An empty trap lasts '+CFG.deployableLifetime+' s. Look at it up close and hold '+interact+' for 0.6 s to recover it.'),
      mine:t('Взводится за 1,05 с и ждёт зверя до срабатывания. Урон уменьшается к краю взрыва. Ставьте там, где стадо пройдёт плотной группой.',
        'Arms in 1.05 s and stays until triggered. Damage falls off with distance. Place it where the herd will bunch up.')
    };
    for(const [type,def] of Object.entries(ns.weapons.WDEFS)){
      const row=el(weapons,'div','guide-weapon');
      const img=el(row,'img');img.alt='';img.src='src/assets/hud-icons/'+type+'.png';
      const text=el(row,'div');
      const name=msg('hud.model.'+type),kind=msg('weapon.'+type);
      el(text,'strong','',type==='sniper'?name:kind+(name&&!kind.includes(name)?' · '+name:''));
      const stats=type==='trap'?t('Удержание цели','Immobilizes prey'):
        type==='mine'||type==='bazooka'?t('Взрыв до ','Blast up to ')+(def.blastDmg||def.dmg)+' · '+fmt(def.blastRadius)+t(' м',' m'):
        t('Урон ','Damage ')+def.dmg+(type==='shotgun'?' × 8':'')+t(' · магазин ',' · magazine ')+def.mag+t(' · перезарядка ',' · reload ')+fmt(def.reload)+t(' с',' s');
      el(text,'small','',stats);el(text,'p','',tactics[type]);
    }

    const animals=section('berserk','Как вести себя со зверями','Reading the herd');
    const threat={
      normal:t('Держите дерево сбоку и оставьте место для отхода. Шум стрельбы привлекает соседних зверей.',
        'Keep a tree to one side and leave room to dodge. Shooting can draw other animals.'),
      runner:t('Появляется со 2-го уровня. Обгоняет стадо, но у него меньше здоровья. Остановите его первым.',
        'Appears from level 2. Faster but less durable. Deal with it before the herd catches up.'),
      armored:t('С 3-го уровня. Медленнее обычного, зато выдерживает больше попаданий. Держите дистанцию и стреляйте в голову.',
        'From level 3. Slower but much tougher. Keep your distance and aim for the head.'),
      rabid:t('С 5-го уровня. Быстро сближается и больно бьёт. Оставьте капкан на пути и отойдите в сторону.',
        'From level 5. Closes fast and hits hard. Lay a trap on its route and step aside.')
    };
    for(const [type,boar] of Object.entries(ns.ai.BOAR_VARIANTS)){
      info(animals,msg('enemy.'+type)+' · '+boar.xp+' XP',threat[type]);
    }
    info(animals,t('Альфа-вепрь','Alpha boar')+' · '+ns.game.killXpReward({isBoss:true})+' XP',
      t('Первая встреча обычно на 4-м уровне. Альфа преследует вас вблизи, сильнее отбрасывает и не идёт на «Ложный след». Заведите его в капкан. После победы усилите один приём при повышении уровня и продайте трофей отдельно.',
        'Usually first seen at level 4. Alpha pursues you, hits hard and ignores False trail. Lead it into a trap. Victory offers a skill evolution on level-up. The trophy is yours to sell.'));

    const jobs=section('trophy','Контракты, опыт и очки','Contracts, XP and scoring');
    info(jobs,t('Что приносит охота','Hunt rewards'),
      t('Очки идут в личный рекорд, опыт повышает уровень, а деньги можно потратить в магазине. Здоровье и сила новых зверей растут вместе с уровнем. Пауза останавливает время охоты.',
        'Points count toward your record, XP raises your level and cash pays for equipment. Newly spawned animals grow stronger as you level up. Pausing stops the hunt clock.'));
    const objectives={
      kills:t('Добудьте указанное число кабанов любого вида.','Hunt the required number of boars of any kind.'),
      headshots:t('Попадайте в голову. Смертельный выстрел не обязателен. Один залп засчитывается один раз.',
        'Land headshots, even nonlethal ones. A volley counts only once.'),
      elite:t('Добудьте быстрых, бронированных или бешеных кабанов. Альфа тоже засчитывается.',
        'Hunt fast, armored or rabid boars. Alpha counts too.'),
      combo:t('Добудьте несколько зверей подряд. На следующего у вас '+fmt(CFG.comboSeconds)+' с. Каждые пять добыч в серии приносят ещё 50 $ и очки.',
        'Chain kills within '+fmt(CFG.comboSeconds)+' seconds of each other. Every fifth kill awards an extra $50 and bonus points.')
    };
    for(const [type,text] of Object.entries(objectives))info(jobs,msg('contract.title.'+type),text);
    el(jobs,'p','',t('Следующий контракт выдаётся автоматически. За выполненный вы получите опыт, очки, деньги и одну замену карт. Условия редких наград указаны в разделе приёмов.',
      'The next contract starts automatically. Each completed contract pays XP, points, cash and one redraw. See Skills for rare rewards.'));

    const skills=section('instinct','Приёмы и мастерство','Skills and mastery',Object.keys(ns.game.mastery.roles).length+' + '+ns.game.mastery.rare.length);
    ui.mastery.guide(skills,en);
    const builds=section('multi','Три тактики для первой охоты','Three builds to try');
    info(builds,t('Стрелок · «Бизон»','Marksman · Bizon'),
      t('«Отсечка» → «Без паузы» → «Верный выстрел». Начните с попадания в голову и перенесите очередь на корпус. Добивание в голову вернёт патроны из запаса.',
        'Controlled fire → No pause → Opening shot. Open with a headshot, then sweep down to the body. A finishing headshot moves rounds from reserve.'));
    info(builds,t('Выживальщик · запас здоровья','Survivor · stay alive'),
      t('«Перевязка» → «Уворот» → «Заслон». После ранения уйдите поперёк рывка. Отступайте в прицеле, пока рана заживает. Мастерство «Второй шанс» один раз спасёт от гибели.',
        'Field dressing → Dodge → Guard. Sidestep a charge and back away while aiming until the wound heals. Second chance saves you from one lethal hit.'));
    info(builds,t('Ловчий · засада у дерева','Trapper · woodland ambush'),
      t('«Ложный след» → «Облава» → «Второй заряд». Поставьте капкан и мину на подходе к дереву. Удерживайте дерево в прицеле секунду и выстрелите пулей. Замедленное стадо рискует попасть под оба взрыва.',
        'False trail → Roundup → Second charge. Place a trap and mine on the approach to a tree. Aim at the trunk for one second and shoot a bullet. The slowed herd can be caught by both blasts.'));

    const shop=section('mag','Припасы, торговля и мастерская','Supplies, trade and workshop');
    info(shop,t('В лесу','In the field'),t('Аптечка восстанавливает до 30 HP. Если оружие у вас уже есть, повторная находка даст два базовых магазина боеприпасов.',
      'A medkit restores up to 30 HP. Finding a weapon you already own gives two base magazines of ammo.'));
    info(shop,t('У витрины и прилавка','Shelf or counter'),
      t('Наведитесь на товар и нажмите '+interact+' для мгновенной покупки. У прилавка эта же клавиша откроет каталог, корзину, продажу и историю. Запас пополняется каждые '+SHOP_RESTOCK_SECONDS/60+' минуты активной охоты.',
        'Point at an item and press '+interact+' to buy it immediately. At the counter the same key opens the catalog, cart, sales and history. Stock refreshes every '+SHOP_RESTOCK_SECONDS/60+' minutes of active hunting.'));
    info(shop,t('Трофеи и репутация','Trophies and reputation'),
      t('За каждого добытого зверя вы получаете трофей. Продавайте их, чтобы заработать деньги и скидку до 5%. За первый особый трофей дают боеприпасы. Продажа трофея Альфы не отнимает мастерство.',
        'Each kill earns a trophy. Sell trophies for cash and a discount of up to 5%. The first special trophy gives bonus ammo. Selling Alpha’s trophy preserves mastery.'));
    info(shop,t('Полевой GPS','Field GPS'),t('Купите GPS в мастерской или в разделе оружия. Прокрутите колесо до конца списка. Карта показывает ваше положение, вход в магазин и костры.','Buy the GPS under Workshop or Weapons. Scroll to the last slot. The map shows your position, the shop entrance and campfires.'));
    info(shop,t('Модули оружия','Weapon modules'),t('Сочетайте улучшения разных частей оружия. Если модуль заменит уже установленный, в карточке будет указано его название. Лишние патроны переходят в запас.','Combine upgrades for different weapon parts. The card names any module being replaced. Excess rounds return to reserve.'));
    info(shop,t('Защита и взрывные патроны','Protection and explosive rounds'),
      t('Жилет один раз за охоту прибавляет '+GEAR.vest.amount+' HP к здоровью и его пределу. В упаковке '+GEAR.shells.amount+' взрывных выстрелов, запас до 18. У дробовика только один взрыв на залп.',
        'A vest adds '+GEAR.vest.amount+' current and maximum HP once per hunt. An explosive pack covers '+GEAR.shells.amount+' shots, up to 18 in reserve. A shotgun volley causes one explosion.'));

    const settings=section('settings','Сложность, помощь и рекорды','Difficulty, assistance and records');
    const modes=ns.ai.DIFFICULTIES;
    const mult=id=>'×'+modes[id].scoreMult.toLocaleString(lang,{minimumFractionDigits:2});
    info(settings,t('Сложность фиксируется при старте','Difficulty locks at the start'),
      t('Множитель очков за добычу зависит от режима. Лёгкая '+mult('easy')+', нормальная '+mult('normal')+', тяжёлая '+mult('hard')+'. На тяжёлой звери быстрее и могут атаковать втроём.',
        'Kill score multipliers are Easy '+mult('easy')+', Normal '+mult('normal')+' and Hard '+mult('hard')+'. On Hard, faster boars can attack three at once.'));
    info(settings,t('Для тренировки','For practice'),
      t('В настройках можно включить бессмертие, остановить кабанов или попробовать весь арсенал с бесконечными патронами. При выключении помощника временное оружие исчезает. Карты учитывают включённую помощь.',
        'Settings let you enable invulnerability, freeze boars or try all weapons with unlimited ammo. Temporary gear disappears when assistance is disabled. Cards adapt to active assists.'));
    info(settings,t('Что сохраняется','What carries over'),
      t('Завершённые охоты попадают в историю. В этом браузере хранятся настройки, личный рекорд, рекорды по сложности и последние 10 результатов. Новую охоту вы начинаете с пистолетом, без денег и приёмов. Перезагрузка страницы прерывает текущую охоту.',
        'This browser stores settings, your best score, records per difficulty and the last 10 completed hunts. Each hunt starts with a pistol, no cash and no skills. Reloading ends the current hunt.'));
    info(settings,t('Если игра замедляется','If the game slows down'),
      t('Снизьте качество графики, отключите дополнительные визуальные эффекты и включите счётчик FPS. Включите уменьшение анимации, если мешает движение оружия.',
        'Lower the graphics quality, turn off extra effects and enable the FPS counter. Reduced motion also limits weapon movement.'));
    el(book,'p','guide-author',t('Автор игры · Дмитрий Колесниченко (zeter1)','Created by Dmitry Kolesnichenko (zeter1)'));
  };
})(globalThis);

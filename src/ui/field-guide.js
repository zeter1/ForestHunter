(function(root){
  'use strict';
  const ns=root.ForestHunter,ui=ns.ui;
  // Read current bindings and tuning when the dialog opens. This guide owns no settings.
  ui.fieldGuide=function(host,fromStart=false){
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
    const side=el(book,'div','guide-side');
    const search=el(side,'input','guide-search');
    search.type='search';search.placeholder=t('Поиск по справочнику','Search the guide');
    search.setAttribute('aria-label',search.placeholder);
    const nav=el(side,'nav','guide-nav'),picker=el(side,'select','guide-picker');
    for(const node of [nav,picker])node.setAttribute('aria-label',t('Разделы','Chapters'));
    const reader=el(book,'div','guide-reader');
    reader.tabIndex=0;
    const pages=[];
    function section(icon,ru,eng,tag=''){
      const label=t(ru,eng),button=el(nav,'button','guide-link');
      button.type='button';
      button.insertAdjacentHTML('beforeend',ui.icon(icon));el(button,'span','',label);
      if(tag)el(button,'small','',tag);
      el(picker,'option','',label);
      const page=el(reader,'section',pages.length?'guide-chapter':'guide-intro');
      page.setAttribute('aria-label',label);
      if(pages.length)el(page,'h3','guide-title',label);
      const content=el(page,'div','guide-content');
      const index=pages.push({button,page,label,content})-1;
      button.onclick=()=>show(index);
      return content;
    }
    const intro=section('home','Первая охота','First hunt');
    const hero=el(intro,'div','guide-cover');
    const title=el(hero,'h3','','Forest ');el(title,'span','','Hunter');
    el(hero,'p','',t(
      'Продержитесь в лесу как можно дольше. На десятом уровне появится Альфа-вепрь. Победите его, и на следующем уровне сможете усилить один из своих приёмов.',
      'Survive in the forest for as long as you can. The Alpha boar appears at level 10. Defeat it to evolve a skill at your next level-up.'));
    const actions=el(hero,'div','guide-actions');
    if(fromStart){
      const hunt=el(actions,'button','menu-btn primary');
      hunt.type='button';hunt.dataset.action='hunt';
      hunt.insertAdjacentHTML('beforeend',ui.icon('play'));
      el(hunt,'span','',t('Начать охоту','Start hunt'));
    }
    const bossLink=el(actions,'button','guide-more',t('Как победить Альфу','How to beat Alpha'));
    bossLink.type='button';bossLink.onclick=()=>jump(animals,alpha);
    el(intro,'h3','guide-title',t('Первая охота','First hunt'));
    const start=el(intro,'ol','guide-first');
    const price=ns.game.shopBuyPrice(ns.game.SHOP_PRICES.smg,1,'weapon','smg',{});
    for(const [icon,heading,text,link,destination] of [
      ['crit',t('Прицельтесь','Take aim'),
        t('Зажмите ПКМ для прицеливания. Каждый щелчок ЛКМ — один выстрел из «Соболя». Попадание в голову наносит в 1,8 раза больше урона.',
          'Hold the right mouse button to aim. Left-click once per shot with the Sobol. Headshots deal 1.8× damage.'),t('Управление','Controls'),()=>keys],
      ['spd',t('Уйдите от рывка','Dodge the charge'),
        t('Когда кабан бросится на вас, шагните вбок ('+bind('left')+' или '+bind('right')+'). Пока он разворачивается, перезарядите оружие клавишей '+bind('reload')+'.',
          'When a boar charges, sidestep with '+bind('left')+' or '+bind('right')+'. Press '+bind('reload')+' to reload while it turns.'),t('Поведение зверей','Boar behavior'),()=>animals],
      ['loot',t('Пополните запас','Stock up'),
        t('Накопите '+price+' $ и нажмите '+interact+' у прилавка «Лесного арсенала». Для стрельбы очередями возьмите «Бизон». Если денег мало, продайте трофеи.',
          'Save $'+price+' and press '+interact+' at the Forest Arsenal counter. Buy the Bizon for burst fire. Sell trophies if you need more cash.'),t('Магазин и мастерская','Shop and workshop'),()=>shop]
    ]){
      const step=el(start,'li');
      step.append(ui.upgradeIcon(icon));
      el(step,'h4','',heading);el(step,'p','',text);
      const more=el(step,'button','guide-more',link);
      more.type='button';more.onclick=()=>jump(destination());
    }
    const next=el(intro,'button','guide-next');
    next.type='button';next.onclick=()=>jump(jobs);
    next.insertAdjacentHTML('beforeend',ui.icon('trophy'));
    el(next,'span','',t('Следите за заданием на экране. За контракт вы получите опыт, деньги и возможность заменить карты улучшений.',
      'Follow the on-screen objective. Complete a contract for XP, cash and a chance to redraw your skill cards.'));
    el(next,'strong','guide-more',t('Контракты','Contracts'));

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
    control(keys,t('Меч · быстрый и тяжёлый удары','Sword · quick and heavy attacks'),t('ЛКМ / ПКМ','LMB / RMB'));
    control(keys,t('Перезарядка','Reload'),bind('reload'));
    control(keys,t('Выбрать оружие','Switch weapon'),t('1–9, 0 / колесо','1–9, 0 / wheel'));
    control(keys,t('Дверь, торговля, капкан, тайник','Door, trade, trap, cache'),interact);
    if(!menu.keyAction('KeyV'))control(keys,t('Осмотреть снаряжение в покое','Inspect gear while idle'),'V');
    control(keys,t('Выбрать купленный GPS','Select purchased GPS'),t('Колесо','Wheel'));
    control(keys,t('GPS · карта или компас','GPS · map or compass'),t('ЛКМ','LMB'));
    control(keys,t('GPS · магазин, лагеря, тайники','GPS · shop, camps, caches'),t('ПКМ','RMB'));
    control(keys,t('Пауза и продолжение','Pause and resume'),'Esc');
    control(keys,t('Выбрать приём','Pick a skill'),t('1–3 / стрелки и Enter','1–3 / arrows and Enter'));
    el(keys,'p','',t('Клавиши движения, бега, прыжка и перезарядки можно сменить в «Управлении». Если назначить E на другое действие, взаимодействие перейдёт на F4.',
      'Rebind movement, run, jump and reload in Controls. If E is assigned to another action, interaction moves to F4.'));

    el(keys,'p','',t('Если Opera предлагает закрыть вкладку при зажатой ПКМ, отмените выход. На паузе выберите «Как отключить жесты». Снимок настроек также есть в «Новой охоте» и «Управлении». Для обычного выхода сначала нажмите Esc.',
      'If Opera tries to close the tab while you hold RMB, cancel the exit. On pause, choose “How to turn gestures off”. The screenshot is also in New hunt and Controls. Press Esc before leaving to skip the prompt.'));

    const weapons=section('crit','Оружие и ловушки','Weapons and traps',String(Object.keys(ns.weapons.WDEFS).length));
    el(weapons,'p','',t('Указан базовый урон без приёмов. «Соболь», «Бизон», дробовик и АКМ стреляют и от бедра, и с прицелом. Для СВД, арбалета и базуки удерживайте ПКМ и нажмите ЛКМ. Для ловушек выберите место на земле и нажмите ЛКМ.',
      'Damage values are before level and skill bonuses. The Sobol, Bizon, shotgun and AKM can fire from the hip or down sights. For the SVD, crossbow and launcher, hold the right mouse button and left-click. To place a trap or mine, look at the ground and left-click.'));
    const tactics={
      sword:t('Всегда с собой. Нажмите 1, отступите вбок при рывке кабана и рубите по боку. ЛКМ — быстрый взмах, ПКМ — тяжёлый удар сверху. Полоска показывает готовность. Меч не останавливает разбег. Порез виден сразу, а дополнительный урон от кровотечения даёт «Кровавая кромка».',
        'Always carried. Press 1, sidestep a charge and cut the flank. Left-click for a quick slash or right-click for a heavy overhead cut. The bar shows recovery. A cut does not stop a charge. Every cut leaves a mark. Only the Blood edge upgrade adds bleeding damage.'),
      pistol:t('При стрельбе от бедра пуля летит вдоль ствола. Нажимайте ЛКМ для каждого выстрела.',
        'Hip shots follow the barrel. Left-click once per shot.'),
      smg:t('Для очереди удерживайте ЛКМ. Без прицела пули летят вдоль видимого ствола. Зажмите ПКМ для прицельного огня. Чтобы сработала «Отсечка», ведите огонь по одной цели.',
        'Hold LMB for automatic fire. Hip shots follow the visible barrel. Hold RMB to aim down sights. Keep a burst on a single target to trigger Controlled fire.'),
      shotgun:t('В залпе восемь дробин. Подпустите зверя поближе, чтобы больше дробин попало в цель.',
        'Each shot fires eight pellets. Close the distance to land more of them.'),
      rifle:t('Для очереди удерживайте ЛКМ. При стрельбе от бедра следите за направлением ствола. С приёмом «Короткая очередь» делайте паузу после третьего выстрела.',
        'Hold the left mouse button for automatic fire. Hip shots follow the barrel. With Short burst, pause after the third round.'),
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
      const stats=def.melee?t('Урон '+def.dmg+' / '+def.heavy+' · до '+fmt(def.reach)+' м','Damage '+def.dmg+' / '+def.heavy+' · up to '+fmt(def.reach)+' m'):type==='trap'?t('Удержание цели','Immobilizes prey'):
        type==='mine'||type==='bazooka'?t('Взрыв до ','Blast up to ')+(def.blastDmg||def.dmg)+' · '+fmt(def.blastRadius)+t(' м',' m'):
        t('Урон ','Damage ')+def.dmg+(type==='shotgun'?' × 8':'')+t(' · магазин ',' · magazine ')+def.mag+t(' · перезарядка ',' · reload ')+fmt(def.reload)+t(' с',' s');
      el(text,'small','',stats);el(text,'p','',tactics[type]);
    }

    const animals=section('berserk','Кабаны и Альфа','Boars and Alpha');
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
    const alpha=info(animals,t('Альфа-вепрь','Alpha boar')+' · '+ns.game.killXpReward({isBoss:true})+' XP',
      t('Появляется на каждом 10-м уровне (10, 20, 30 и далее). Ищите Альфу в глубине леса. До встречи у магазина его не видно даже на радаре. Если Альфа заметит вас или вы его раните, он погонится за вами даже внутрь магазина. Альфа сильно отбрасывает и игнорирует «Ложный след». Поставьте капкан и цельтесь в голову. После победы на следующем уровне можно усилить изученный приём. Трофей можно продать.',
        'Appears every 10 levels (10, 20, 30 and so on). Search deep in the woods. Until you meet, Alpha is hidden near the shop even on radar. Once it spots you or you wound it, it will chase you even inside the shop. It hits hard and ignores False trail. Set a trap and aim for the head. Victory offers a skill evolution on level-up. The trophy is yours to sell.'));

    const jobs=section('trophy','Контракты, опыт и очки','Contracts, XP and scoring');
    info(jobs,t('Что приносит охота','Hunt rewards'),
      t('Очки идут в личный рекорд, опыт повышает уровень, а деньги можно потратить в магазине. Здоровье и сила новых зверей растут вместе с уровнем. Пауза останавливает время охоты.',
        'Points count toward your record, XP raises your level and cash pays for equipment. Newly spawned animals grow stronger as you level up. Pausing stops the hunt clock.'));
    const baseXp=ns.ai.BOAR_VARIANTS.normal.xp;
    const payouts=['normal','runner','armored','rabid','boss'].map(id=>
      (id==='boss'?t('Альфа','Alpha'):msg('enemy.'+id))+' — '+
      ns.game.killCash({isBoss:id==='boss',variant:ns.ai.BOAR_VARIANTS[id]})+' $');
    info(jobs,t('Деньги за добычу','Cash per kill'),payouts.join(' · '));
    info(jobs,t('Первое повышение','First level-up'),
      t('Для второго уровня нужно 100 XP. Обычный кабан даёт '+baseXp+' XP. Без наград за задания понадобится убить четырёх кабанов. Лишний опыт переходит на следующий уровень.',
        'Level 2 takes 100 XP. A normal boar gives '+baseXp+' XP, so '+Math.ceil(100/baseXp)+' kills are enough without contracts. Extra XP carries over.'));
    info(jobs,t('Что выбрать на 2-м уровне','What to pick at level 2'),
      t('Часто получаете урон? Выберите «Перевязку». После ранения продержитесь 5 секунд без новых ударов, чтобы вернуть часть здоровья. Если до повышения взяли в руки «Бизон», попробуйте «Отсечку» и держите очередь на одной цели.',
        'Taking frequent hits? Pick Field dressing. Avoid damage for 5 seconds after a hit to recover some health. If you equipped the Bizon before leveling up, try Controlled fire and keep your burst on one target.'));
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
    const builds=section('multi','Тактики охоты','Hunting tactics');
    info(builds,t('Стрелок · «Бизон»','Marksman · Bizon'),
      t('«Отсечка» → «Без паузы» → «Верный выстрел». Начните с попадания в голову и перенесите очередь на корпус. Добивание в голову вернёт патроны из запаса.',
        'Controlled fire → No pause → Opening shot. Open with a headshot, then sweep down to the body. A finishing headshot moves rounds from reserve.'));
    info(builds,t('Выживальщик · запас здоровья','Survivor · stay alive'),
      t('«Перевязка» → «Уворот» → «Заслон». После ранения уйдите поперёк рывка. Отступайте в прицеле, пока рана заживает. Мастерство «Второй шанс» один раз спасёт от гибели.',
        'Field dressing → Dodge → Guard. Sidestep a charge and back away while aiming until the wound heals. Second chance saves you from one lethal hit.'));
    info(builds,t('Ловчий · засада у дерева','Trapper · woodland ambush'),
      t('«Ложный след» → «Облава» → «Второй заряд». Поставьте капкан и мину на подходе к дереву. Удерживайте дерево в прицеле секунду и выстрелите пулей. Замедленное стадо рискует попасть под оба взрыва.',
        'False trail → Roundup → Second charge. Place a trap and mine on the approach to a tree. Aim at the trunk for one second and shoot a bullet. The slowed herd can be caught by both blasts.'));

    const shop=section('mag','Магазин и мастерская','Shop and workshop');
    info(shop,t('В лесу','In the field'),t('Пройдите рядом с припасами, чтобы подобрать их. Аптечка восстанавливает до 30 HP. Если оружие у вас уже есть, повторная находка даст два базовых магазина боеприпасов.',
      'Walk over supplies to collect them. A medkit restores up to 30 HP. Finding a weapon you already own gives two base magazines of ammo.'));
    info(shop,t('У витрины и прилавка','Shelf or counter'),
      t('Наведитесь на товар и нажмите '+interact+' для мгновенной покупки. У прилавка эта же клавиша откроет каталог, корзину, продажу и историю. Запас пополняется каждые '+SHOP_RESTOCK_SECONDS/60+' минуты активной охоты.',
        'Point at an item and press '+interact+' to buy it immediately. At the counter the same key opens the catalog, cart, sales and history. Stock refreshes every '+SHOP_RESTOCK_SECONDS/60+' minutes of active hunting.'));
    info(shop,t('Охрана входа','Entrance guards'),
      t('Вы начинаете в магазине. У входа уже дежурит боец с АКМ. На любой сложности к магазину изредка выходят один или два кабана. В разделе «Охрана» у Оружейника можно нанять ещё двух бойцов с «Бизоном» и двух с АКМ. Охранники бессмертны и остаются до конца охоты или разрушения магазина. За их добычу вы получаете 20% денег. Нанесите хотя бы 20% урона или добейте кабана для полной награды.',
        'You start inside the shop with one AKM guard on duty outside. One or two boars occasionally approach on any difficulty. Open Guards at the counter to hire two more with Bizons and two with AKMs. Guards are invincible and stay until the hunt ends or the shop is destroyed. Their kills pay 20% cash. Deal at least 20% damage or land the final hit to earn full credit.'));
    info(shop,t('Трофеи и репутация','Trophies and reputation'),
      t('За каждого добытого зверя вы получаете трофей. Продавайте их, чтобы заработать деньги и скидку до 5%. За первый особый трофей дают боеприпасы. Продажа трофея Альфы не отнимает мастерство.',
        'Each kill earns a trophy. Sell trophies for cash and a discount of up to 5%. The first special trophy gives bonus ammo. Selling Alpha’s trophy preserves mastery.'));
    info(shop,t('Полевой GPS','Field GPS'),t('Купите GPS в мастерской или в разделе оружия. Прокрутите колесо до конца списка. Карта показывает ваше положение, вход в магазин и костры.','Buy the GPS under Workshop or Weapons. Scroll to the last slot. The map shows your position, the shop entrance and campfires.'));
    const secondary=menu.keyAction('KeyG')?t('колесо мыши','the middle mouse button'):
      t('G или колесо мыши','G or the middle mouse button');
    info(shop,t('Модули оружия','Weapon modules'),t('Сочетайте улучшения разных частей оружия. Если модуль заменит уже установленный, в карточке будет указано его название. Лишние патроны переходят в запас. Модуль покупается один раз за охоту. Кнопка «Снять модуль» отключает его эффект и оставляет модуль у вас. Деньги не возвращаются. Установить его снова можно без доплаты. Нажмите '+secondary+', чтобы выстрелить из подствольного гранатомёта АКМ, замедлить время в прицеле СВД или подорвать радиомины с «Кротом» в руках.','Combine upgrades for different weapon parts. The card names any module being replaced. Excess rounds return to reserve. Buy a part once per hunt. Unequip disables its effect without selling or refunding it. Refit it at no extra cost. Press '+secondary+' to fire the equipped AKM launcher, slow time in the SVD scope or detonate remote mines with the Mole selected.'));
    info(shop,t('Мастерская · Секач','Workshop · Cleaver'),
      Object.values(ns.game.GEAR).filter(g=>g.weapon==='sword').map(g=>msg('gear.'+g.mode)+' — '+msg('gear.'+g.mode+'.stat')).join(' · ')+
      t('. Все пять улучшений совместимы. «Запас» с мечом в руке пополнит последнее доступное стрелковое оружие.','. Fit all five at once. With the sword drawn, Resupply refills the last available ranged weapon.'));
    info(shop,t('Защита и взрывные патроны','Protection and explosive rounds'),
      t('Жилет один раз за охоту прибавляет '+GEAR.vest.amount+' HP к здоровью и его пределу. В упаковке '+GEAR.shells.amount+' взрывных выстрелов, запас до 18. У дробовика только один взрыв на залп.',
        'A vest adds '+GEAR.vest.amount+' current and maximum HP once per hunt. An explosive pack covers '+GEAR.shells.amount+' shots, up to 18 in reserve. A shotgun volley causes one explosion.'));

    const {rules,tiers,kinds}=ns.game.stashes;
    const caches=section('loot','Тайники егерей','Ranger caches',String(Object.keys(kinds).length));
    info(caches,t('Лента с елью','Orange pine tag'),
      t('Ищите оранжевую метку на ящиках, пнях и сумках. Подойдите на '+fmt(rules.reach)+' м, посмотрите на тайник и нажмите '+interact+'. Всё найденное сразу ваше до конца охоты. У закрытого тайника могут быть два кабана.',
        'Look for an orange tag on crates, stumps and bags. Stand within '+rules.reach+' m, face the cache and press '+interact+'. You keep the contents for this hunt. Two boars may guard the cache.'));
    info(caches,t('Где искать','Where to look'),
      t('На старте '+rules.initial+' тайников. Новые появляются каждые 30–60 секунд, всего до '+rules.limit+'. Загляните к лагерям и вышкам, проверьте берег и лесосеки. Через 8–12 минут далёкие тайники вне поля зрения могут исчезнуть.',
        'Start with '+rules.initial+' caches on the island. More appear every 30–60 seconds, up to '+rules.limit+'. Check camps, towers, the shore and logging sites. Distant caches outside your view can disappear after 8–12 minutes.'));
    info(caches,t('Цвет пломбы и число наград','Seal color and reward count'),
      tiers.map(([ru,eng,,a,b],i)=>t(ru,eng)+' · '+[45,30,15,8,2][i]+'% · '+a+(a===b?'':'–'+b)).join('  /  '));
    info(caches,t('GPS и карта сокровищ','GPS and treasure maps'),
      t('GPS показывает тайники в пределах '+rules.scan+' м и подаёт сигнал за '+rules.ping+' м. ПКМ переключает цели. Карта сокровищ укажет на легендарный тайник. Без GPS ориентируйтесь по направлению и расстоянию на экране.',
        'GPS shows caches within '+rules.scan+' m and beeps at '+rules.ping+' m. Use RMB to cycle targets. A treasure map reveals a legendary cache. Without GPS, follow the direction and distance on screen.'));
    info(caches,t('Парашют и фонарь','Parachute and lantern'),
      t('Каждые 5–10 минут с неба спускается эпический или легендарный груз. Ищите оранжевый дым после посадки. Ночные тайники мерцают в темноте. В них чаще встречаются глушители и оптика.',
        'An epic or legendary cargo drop descends every 5–10 minutes. Look for orange smoke after landing. Night caches flicker in the dark and have better odds of suppressors and optics.'));
    info(caches,t('Добыча и мастерская','Loot and workshop'),
      t('Повторное оружие даёт два базовых магазина. Найденные модули установите бесплатно в мастерской. Стабилизатор «Рысь» для «Соболя» можно только найти. Золотой жетон позволяет заменить карты при повышении уровня.',
        'Duplicate weapons grant two base magazines. Equip recovered modules for free at the workshop. The Lynx stabilizer for the Sobol is exclusive to caches. Each golden token lets you redraw skill cards on level-up.'));
    info(caches,t('Временные бонусы','Temporary bonuses'),
      t('На минуту адреналин ускоряет бег на 30%, бронепластина снижает урон на 30% кроме утопления, удача удваивает деньги за личную добычу. Стимулятор лечит по 2 HP в секунду 30 секунд. Инстинкт подсвечивает зверей в радиусе 40 м, боевой запас даёт бесконечные боеприпасы для стрельбы. Оба действуют 20 секунд.',
        'For one minute, adrenaline raises sprint speed by 30%, armor plates reduce damage by 30% except drowning, and luck doubles cash for your own kills. Stimulants restore 2 HP per second for 30 seconds. Instinct highlights animals within 40 m and Ammo rush grants unlimited shots, each for 20 seconds.'));
    const settings=section('settings','Сложность и рекорды','Difficulty and records');
    const modes=ns.ai.DIFFICULTIES;
    const mult=id=>'×'+modes[id].scoreMult.toLocaleString(lang,{minimumFractionDigits:2});
    info(settings,t('Сложность фиксируется при старте','Difficulty locks at the start'),
      t('Множитель очков за добычу зависит от режима. Лёгкая '+mult('easy')+', нормальная '+mult('normal')+', тяжёлая '+mult('hard')+'. На тяжёлой звери быстрее и могут атаковать втроём.',
        'Kill score multipliers are Easy '+mult('easy')+', Normal '+mult('normal')+' and Hard '+mult('hard')+'. On Hard, faster boars can attack three at once.'));
    info(settings,t('Для тренировки','For practice'),
      t('В настройках можно включить бессмертие, остановить кабанов или попробовать весь арсенал с бесконечными патронами. При выключении помощника временное оружие исчезает. Карты учитывают включённую помощь.',
        'Settings let you enable invulnerability, freeze boars or try all weapons with unlimited ammo. Temporary gear disappears when assistance is disabled. Cards adapt to active assists.'));
    info(settings,t('Что сохраняется','What carries over'),
      t('Завершённые охоты попадают в историю. В этом браузере хранятся настройки, личный рекорд, рекорды по сложности и последние 10 результатов. Новую охоту вы начинаете с мечом (1) и пистолетом (2), без денег и приёмов. Перезагрузка страницы прерывает текущую охоту.',
        'This browser stores settings, your best score, records per difficulty and the last 10 completed hunts. Each hunt starts with a sword (1) and a pistol (2), no cash and no skills. Reloading ends the current hunt.'));
    info(settings,t('Если игра замедляется','If the game slows down'),
      t('Снизьте качество графики, отключите дополнительные визуальные эффекты и включите счётчик FPS. Включите уменьшение анимации, если мешает движение оружия.',
        'Lower the graphics quality, turn off extra effects and enable the FPS counter. Reduced motion also limits weapon movement.'));
    const footer=el(intro,'footer','guide-author');
    el(footer,'span','',t('Автор игры · Дмитрий Колесниченко (zeter1)','Created by Dmitry Kolesnichenko (zeter1)'));
    const contacts=el(footer,'button','guide-more',t('Контакты разработчика','Developer contacts'));
    contacts.type='button';contacts.dataset.action='contacts';
    const revision=document.querySelector('meta[name="game-version"]')?.dataset.revision;
    if(revision)el(footer,'small','','R'+revision);
    const results=el(reader,'div','guide-results');
    const status=el(results,'h3','guide-title');status.setAttribute('role','status');
    const list=el(results,'div');
    let current=0;
    function jump(content,target){
      show(pages.findIndex(page=>page.content===content),target);
      reader.focus({preventScroll:true});
    }
    function select(index){
      pages.forEach(({page,button},i)=>{
        page.hidden=i!==index;
        if(i===index)button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
      });
      results.hidden=index>=0;
      picker.selectedIndex=index;
      reader.scrollTop=0;
    }
    function show(index,target){
      current=index;search.value='';select(index);
      reader.querySelector('.guide-match')?.classList.remove('guide-match');
      if(target){
        const group=target.closest('details');
        if(group)group.open=true;
        target.classList.add('guide-match');
        reader.focus({preventScroll:true});
        target.scrollIntoView({block:'center'});
      }
    }
    picker.onchange=()=>show(picker.selectedIndex);
    const normalize=s=>s.toLowerCase().replaceAll('ё','е');
    const entries=[];
    pages.forEach(({label,page},index)=>{
      entries.push({index,label,text:normalize(label)});
      for(const row of page.querySelectorAll('.guide-first li,.guide-entry,.guide-weapon,.guide-binding,.guide-content>p,.hunt-guide article,.hunt-guide details>p')){
        const name=row.querySelector('strong,h4,span')?.textContent||row.textContent;
        const text=normalize(row.textContent);
        entries.push({index,label:name,text,row});
      }
    });
    search.oninput=()=>{
      const term=normalize(search.value.trim());
      if(!term){show(current);return;}
      select(-1);list.replaceChildren();
      for(const {text,label,index,row} of entries){
        if(!text.includes(term))continue;
        const result=el(list,'button','guide-result');result.type='button';
        if(row)el(result,'small','',pages[index].label);
        el(result,'span','',label);
        result.onclick=()=>{show(index,row);reader.focus({preventScroll:true});};
      }
      status.textContent=list.childElementCount?t('Результаты поиска','Search results')+' · '+list.childElementCount:
        t('Ничего не найдено','No results');
    };
    search.onkeydown=event=>{
      if(event.key==='Enter'&&!event.isComposing&&!results.hidden)list.firstElementChild?.click();
    };
    show(0);

  };
})(globalThis);

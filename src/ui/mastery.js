(function(root){
  'use strict';
  const ns=root.ForestHunter, rules=ns.game.mastery;
  // Each line is a complete localized card. Keep the condition and limit visible.
  const cards={
    burst:['crit',
      ['Отсечка','Четвёртая пуля ×1,6','«Бизон» · Каждая четвёртая пуля подряд в одного зверя наносит на 60% больше урона. Промах обнуляет серию.','Навылет','Ещё одна цель','Усиленная пуля прошивает зверя и наносит половину урона следующему в пределах 12 м.'],
      ['Controlled fire','Fourth hit ×1.6','Bizon · Every fourth consecutive hit on the same boar deals 60% more damage. A miss breaks the streak.','Through shot','One more target','The boosted round pierces its target and deals half damage to the next boar within 12 m.']],
    wrap:['regen',
      ['Перевязка','До 20 HP за рану','Продержитесь 5 с без урона, чтобы вернуть половину здоровья от последнего удара.','Второй шанс','Возврат с 40% HP','Один раз за охоту смертельный удар оставляет вам 40% здоровья и секунду защиты.'],
      ['Field dressing','Up to 20 HP','Avoid damage for 5 s to heal half the health lost to the last hit.','Second chance','Recover at 40% HP','Survive one lethal hit per hunt with 40% health and one second of protection.']],
    lure:['radar',
      ['Ложный след','Отвлечение на 4 с','Цельтесь в дерево 1 с и выстрелите пулей. Подманит ближайшего зверя в 25 м, кроме Альфы и бегущих в рывке. Раз в 15 с.','Загон','Один зверь → два','Выстрел в дерево уводит к нему сразу двух кабанов. Устройте засаду на их пути.'],
      ['False trail','Distract for 4 s','Aim at a tree for 1 s and shoot a bullet. Lure the nearest boar within 25 m, except Alpha and charging boars. Once per 15 s.','Drive','One boar → two','Lure two boars to the tree at once. Set a trap along their route.']],
    feed:['reload',
      ['Без паузы','До 6 патронов','Добейте зверя попаданием в голову. В магазин из запаса перейдёт до 6 патронов у «Бизона» или 4 у АКМ.','С ходу','Разброс вдвое меньше','После такого добивания точность повышается на 3 с. У «Бизона» действует и от бедра.'],
      ['No pause','Up to 6 rounds','Finish with a headshot to move up to 6 rounds into the Bizon or 4 into the AKM from reserve.','On the move','Half the spread','After a finishing headshot, tighten spread for 3 s, including Bizon hip fire.']],
    dodge:['spd',
      ['Уворот','Свободный шаг · 3 с','Уйдите от рывка в пределах 3 м от кабана. Прицеливание временно не замедляет ходьбу.','Контратака','Первый выстрел ×1,5','После уворота первый выстрел за 3 с наносит на 50% больше урона. Действует на весь залп.'],
      ['Dodge','Full walk speed · 3 s','Dodge a charge within 3 m to walk at full speed while aiming.','Counterattack','First shot ×1.5','The first shot within 3 s after a dodge deals 50% more damage. Applies to a whole volley.']],
    herd:['berserk',
      ['Облава','−40% скорости стада','Когда «След» ловит кабана, остальные в радиусе 8 м замедляются на 3 с. Против Альфы эффект вдвое слабее.','Перехват','Срывает рывки','Капкан останавливает рывки в том же радиусе и не даёт начать новый до конца замедления.'],
      ['Roundup','Herd speed −40%','Catching a boar slows others within 8 m for 3 s. Half effect against Alpha.','Intercept','Cancel charges','Traps interrupt nearby charges and prevent new ones until the slow ends.']],
    mark:['death',
      ['Верный выстрел','+25% по корпусу','Попадание в голову открывает уязвимое место на 4 с. Со следующего выстрела бейте по корпусу.','Эстафета','Передача метки','При гибели отмеченного зверя метка один раз перейдёт к другому в пределах 10 м на 4 с.'],
      ['Opening shot','Body damage +25%','A headshot exposes the body for 4 s. Applies from the next shot.','Relay','Transfer mark','Killing a marked boar transfers its mark once to another within 10 m for 4 s.']],
    guard:['armor',
      ['Заслон','Удар вдвое слабее','Сдерживает первый удар кабана, включая Альфу. Снова готов через 12 с.','Упор','Без отбрасывания','Защищённый удар больше не отбрасывает. Ещё 2 с можно идти в прицеле без замедления.'],
      ['Guard','Half incoming damage','Halve the first boar hit, including Alpha. Ready again in 12 s.','Stand firm','No knockback','A guarded strike no longer pushes you back. Walk at full speed while aiming for 2 s.']],
    echo:['explode',
      ['Второй заряд','Ещё 35% через 1,5 с','После взрыва «Крота» в том же месте срабатывает второй, более слабый заряд.','Громовой раскат','Радиус 7,2 → 10 м','Второй взрыв задевает больше зверей и замедляет выживших на 25% на 3 с.'],
      ['Second charge','Another 35% in 1.5 s','Each Mole mine triggers one weaker explosion in the same spot.','Thunderclap','Radius 7.2 → 10 m','The second blast reaches further and slows survivors by 25% for 3 s.']],
    bounce:['multi',
      ['Рикошет','Один отскок · 50%','Прицельтесь в валун. Указатель покажет отскок пули в зверя в пределах 8 м от камня.','Мастер углов','50% → 80% урона','Отскок наносит больше урона и оставляет след раненого зверя на 3 с.'],
      ['Ricochet','One bounce · 50%','Aim at a boulder. The indicator predicts a bullet bounce to a boar within 8 m of the rock.','Bank shot','50% → 80% damage','A bounce deals more damage and reveals the wounded boar’s tracks for 3 s.']],
    rush:['hp',
      ['На пределе','+25% к скорости','Когда здоровье падает ниже 35%, вы ускоряетесь на 4 с. Между срабатываниями должно пройти 20 с.','Берсерк','+35% к урону','Пока действует ускорение, пули, дробь и стрелы наносят больше урона.'],
      ['On the brink','Speed +25%','Dropping below 35% health grants a 4 s speed boost. Cooldown 20 s.','Berserker','Damage +35%','Bullets, pellets and arrows deal extra damage during the speed boost.']],
    trail:['instinct',
      ['По следу','Следы видны 6 с','Последний раненый вами зверь оставляет заметные отпечатки в траве.','Звериное чутьё','Силуэт на 2 с','Когда подранок скрывается за препятствием, виден его силуэт. Один раз за метку.'],
      ['Blood trail','Tracks for 6 s','Your last wounded target leaves visible tracks in the grass.','Hunter’s sense','Silhouette for 2 s','Reveal the wounded boar when it disappears behind cover. Once per trail.']],
    pistol:['dmg',
      ['Контрольный выстрел','+75% по корпусу','Пистолет · После попадания в голову за 1,5 с попадите в корпус того же кабана.','Хладнокровие','1,5 → 3 с','Вдвое больше времени, чтобы завершить приём.'],
      ['Follow-up','Body hit +75%','Pistol · After a headshot, hit the same boar in the body within 1.5 s.','Cool head','1.5 → 3 s','Twice as much time to land the follow-up shot.']],
    short:['mag',
      ['Короткая очередь','Третья пуля ×1,7','АКМ · Попадите первыми тремя пулями в одного зверя. Пауза между очередями — 0,5 с.','Тройка','Третья пуля ×2','Заключительная пуля точной короткой очереди наносит двойной урон.'],
      ['Short burst','Third hit ×1.7','AKM · Land the first three rounds on one target. Pause for 0.5 s between bursts.','Triple tap','Third hit ×2','The closing round of an accurate burst deals double damage.']],
    stop:['last',
      ['Отпор','Без рывка 2 с','Дробовик · Попадите 5 из 8 дробин в одного зверя. Повторно через 6 с.','Держать строй','2 → 4 с','Вдвое дольше сдерживайте следующий рывок.'],
      ['Repel','No charge for 2 s','Shotgun · Land 5 of 8 pellets on a single boar. Once per target every 6 s.','Hold the line','2 → 4 s','Prevent the next charge for twice as long.']],
    steady:['adr',
      ['Выдержка','+45% с 25 м','СВД · Держите невредимого зверя в перекрестии секунду и стреляйте с дистанции от 25 м.','Снайпер','+45% → +75%','Первый выстрел по невредимому зверю после выдержки становится ещё сильнее.'],
      ['Steady aim','+45% from 25 m','SVD · Keep an unhurt target in your sights for 1 s and shoot from at least 25 m.','Sharpshooter','+45% → +75%','Deal more damage after steadying your sights on an unhurt target.']],
    quiet:['vamp',
      ['Тихая тетива','Шум до 12 м','Арбалет · Добыча с первого попадания не тревожит кормящихся кабанов дальше 12 м.','Безмолвие','Шум до 5 м','После точного выстрела соседние звери слышат падение лишь в радиусе 5 м.'],
      ['Quiet string','Noise within 12 m','Crossbow · A one-shot kill will not alert feeding boars beyond 12 m.','Silence','Noise within 5 m','Feeding boars only hear the kill within 5 m.']],
    timber:['loot',
      ['Лесоповал','Оглушение на 2 с','Базука · Свалите дерево на тропу. Ствол оглушает задетых зверей, Альфу замедляет на 30%.','Бурелом','2 → 4 с','Вдвое дольше действует оглушение или замедление Альфы.'],
      ['Timber','Stun for 2 s','Launcher · Fell a tree across the path. The trunk stuns boars and slows Alpha by 30%.','Windthrow','2 → 4 s','Stun and Alpha slow last twice as long.']],
    bigGame:['death',['Зверобой','+15% урона','Пули, стрелы и дробь сильнее против особых кабанов и Альфы.'],['Big game','Damage +15%','More bullet, arrow and pellet damage against special boars and Alpha.']],
    tempo:['adr',['Охотничий азарт','Серия дольше на 1,5 с','Между двумя добычами может пройти до 6 секунд.'],['Hunting fever','Streak +1.5 s','Up to 6 seconds between kills.']],
    supply:['mag',['Запас','Два магазина','Боезапас текущего оружия пополняется на два базовых магазина.'],['Resupply','Two magazines','Receive two base magazines for the current weapon.']],
    care:['regen',['Первая помощь','До 35 HP','Сразу восстановить здоровье.'],['First aid','Up to 35 HP','Recover health immediately.']],
    bounty:['loot',['Премия','150 $','Разовая выплата на снаряжение.'],['Bounty','$150','One-time equipment allowance.']],
    respite:['armor',['Передышка','Защита 6 с','Временная неуязвимость после возвращения в лес.'],['Respite','Protection for 6 s','Temporary invulnerability upon returning to the forest.']],
    cache:['last',['Закупка','100 $ и 6 зарядов','Получите взрывные патроны и деньги.'],['Cache','$100 and 6 charges','Receive explosive rounds and cash.']],
    pay:['dmg',['Полевой опыт','300 очков','Разовая прибавка к счёту охоты.'],['Field experience','300 points','A one-time bonus to the hunt score.']],
    award:['loot',['Награда егеря','75 $ и 150 очков','Деньги на покупки и прибавка к счёту охоты.'],['Ranger reward','$75 and 150 points','A bonus to your cash and hunt score.']]
  };
  const entry=(id,en)=>cards[id][en?2:1];
  function card(id,en,master,player){
    const row=entry(id,en),start=master?3:0;
    let value=row[start+1];
    if(id==='burst'&&!master){
      const hp=Math.round(330*(1+.16*(player.level-1))*player.enemyHp);
      const bullet=player.bullet*player.dmgMult,base=Math.ceil(hp/bullet);
      let hits=base;
      while(hits>1&&(hits-1+.6*Math.floor((hits-1)/4))*bullet>=hp)hits--;
      if(hits!==base)value=base+' → '+hits+(en?' body hits':' пуль в корпус');
    }
    return {name:row[start],value,desc:row[start+2],base:row[0],next:row[3],icon:cards[id][0]};
  }
  function log(host,s,en,final,player,prefs){
    host.replaceChildren();
    if(!s.history.length)return;
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent=(final?(en?'Skill results':'Итоги мастерства'):(en?'Hunter skills':'Приёмы охотника'))+' · '+s.history.length;
    details.append(summary);
    const list=document.createElement('div');list.className='hunt-list';
    for(const {id,level,master} of s.history){
      const row=document.createElement('div'),label=document.createElement('b'),data=entry(id,en),stat=s.stats[id];
      row.append(ns.ui.upgradeIcon(cards[id][0]));
      const body=document.createElement('div');row.append(body);
      const unavailable=!rules.active(id,player,prefs);
      label.textContent=(en?'Lv. ':'Ур. ')+level+' · '+(master?data[3]:data[0])+(rules.rare.includes(id)?(en?' · Rare':' · Редкое'):'')+
        (master&&id==='wrap'&&player.lastStandUsed?(en?' · Used':' · Использовано'):unavailable&&!final?(en?' · Inactive':' · Неактивно'):'');
      body.append(label);
      if(!final)body.append(document.createTextNode(data[master?4:1]+' · '+data[master?5:2]));
      if(!master&&stat&&final){
        const values=[(en?'Activations ':'Срабатываний ')+stat.uses];
        for(const [key,ru,eng] of [['healed','Лечение','Healed'],['prevented','Защита','Blocked'],['damage','Доп. урон','Extra damage'],['kills','Добыто','Kills']]){
          if(stat[key])values.push((en?eng:ru)+' '+Math.round(stat[key]));
        }
        body.append(document.createTextNode(values.join(' · ')));
      }else if(final)body.append(document.createTextNode((en?'Enhances ':'Усиливает приём «')+data[0]+(en?'':'»')));
      list.append(row);
    }
    details.append(list);host.append(details);
  }
  function guide(host,en){
    const wrapper=document.createElement('div');
    wrapper.className='hunt-guide';
    function section(name){
      const details=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=name;details.append(summary);wrapper.append(details);
      return details;
    }
    function paragraph(parent,value){
      const p=document.createElement('p');p.textContent=value;parent.append(p);
    }
    const guide=section(en?'How to unlock skills':'Как получать приёмы');guide.open=true;
    paragraph(guide,en?
      'Each level adds 12% of base damage to bullets, pellets and arrows. Choose a skill with 1–3. Defeat Alpha to evolve one learned skill at your next level. You keep the trophy.':
      'Каждый уровень добавляет 12% исходного урона пуль, дроби и стрел. Выберите приём клавишами 1–3. После победы над Альфой на следующем уровне можно усилить изученный приём. Трофей останется у вас.');
    paragraph(guide,en?
      'One contract grants one redraw. Store up to one. The first special trophy you sell grants two extra magazines. Visit the Workshop for a vest, explosive rounds and magazine upgrades.':
      'За контракт можно один раз заменить все три карты. Замены не копятся. Продайте первый особый трофей и получите два магазина патронов. Жилет, взрывные патроны и модули продаются в мастерской.');
    function describe(parent,id){
      const [name,value,desc,master,plus,effect]=entry(id,en);
      const row=document.createElement('article'),title=document.createElement('strong');
      title.textContent=name+' · '+value;row.append(ns.ui.upgradeIcon(cards[id][0]),title);
      paragraph(row,desc);
      if(master)paragraph(row,master+' · '+plus+'. '+effect);
      parent.append(row);
    }
    const names=en?['Marksman','Survivor','Trapper']:['Стрелок','Выживальщик','Ловчий'];
    names.forEach((name,role)=>{
      const group=section(name),ids=Object.keys(rules.roles).filter(id=>rules.roles[id]===role);
      for(const id of ids)describe(group,id);
    });
    const special=section(en?'Rare contract rewards':'Редкие награды за контракты');
    const {kills,headshots,elite,combo}=rules.hardContract;
    paragraph(special,en?
      'Complete a contract requiring at least '+kills+' kills, '+headshots+' headshots, '+elite+' special kills or a streak of '+combo+'. Receive one of these skills in order, once per hunt.':
      'Выполните контракт с целью от '+kills+' кабанов, '+headshots+' попаданий в голову, '+elite+' особых зверей или серии из '+combo+'. Приёмы выдаются по порядку, каждый один раз за охоту.');
    for(const id of rules.rare)describe(special,id);
    host.append(wrapper);
  }
  ns.ui.mastery={cards,card,entry,log,guide};
})(globalThis);

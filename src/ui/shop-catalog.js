/* Counter catalogue. Runtime owns trades, stock, input lock and the hunt.
   No inventory or cash is mutated while browsing or comparing. */
(()=>{
'use strict';
const {WDEFS:W}=ForestHunter.weapons;
const G=ForestHunter.game;
const {icon,artwork,prepare}=ForestHunter.ui.shopArt;
const weaponTypes=Object.keys(G.SHOP_PRICES).filter(t=>t!=='pistol');
const ammoTypes=Object.keys(G.SHOP_AMMO);
const comparison=Object.keys(W).filter(t=>!W[t].melee&&!W[t].deployable&&t!=='bazooka');
const categories=['all','weapon','ammo','health','gear','guards','sell','history'];

function createShopCatalog(api){
  const {player:P,cart,history,text}=api;
  const $=name=>document.getElementById('shop-'+name);
  const root=$('screen'),list=$('items'),grid=$('grid'),panel=$('detail'),drawer=$('drawer');
  const search=$('search'),sort=$('sort'),ledger=$('ledger');
  const narrow=matchMedia('(max-width:990px)');
  const owned=t=>P.weapons.find(w=>w.type===t&&!w.assistanceOnly);
  const english=()=>api.language()==='en';
  const tr=(ru,en)=>english()?en:ru;
  const money=n=>english()?'$'+n:n+' $';
  const dec=n=>Number(n.toFixed(2)).toLocaleString(api.language());
  const sec=n=>dec(n)+tr(' с',' s');
  const units=n=>n+tr(' шт.',' pcs');
  const categoryName=k=>text('shopCategory.'+k);
  const selling=()=>category==='sell';
  let inventory,category,selection,available,comparing,reference,visible=[],receiptTimer;
  let weaponFilter='all';
  const tiers=()=>english()?['Common','Uncommon','Rare','Epic','Legendary']:['Обычное','Улучшенное','Редкое','Эпическое','Легендарное'];
  const slots={
    edge:['Заточка','Sharpening'],grip:['Рукоять','Grip'],groove:['Кромка','Edge'],
    arc:['Взмах','Swing'],trophy:['Украшение','Adornment'],
    module:['Магазин','Magazine'],barrel:['Ствол','Barrel'],action:['Механизм','Action'],
    ammoMod:['Боеприпас','Ammunition'],trigger:['Спуск','Trigger'],perk:['Особенность','Perk'],
    sight:['Прицел','Sight'],accessory:['Оснащение','Accessory'],payload:['Заряд','Payload'],
    guidance:['Наведение','Guidance'],sensor:['Датчик','Sensor'],charge:['Корпус','Casing'],
    link:['Связь','Link'],lureMod:['Приманка','Lure'],jaws:['Захват','Jaws'],frame:['Рама','Frame'],tracking:['Сигнал','Beacon']
  };
  function filters(){
    const bar=$('weapons');
    bar.hidden=category!=='gear';
    if(bar.hidden)return;
    const types=['all','sword','pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine'];
    bar.setAttribute('aria-label',tr('Выбор оружия','Weapon filter'));
    bar.innerHTML=types.map(t=>'<button type="button" data-filter="'+t+'" aria-pressed="'+(t===weaponFilter)+'">'+
      (t==='all'?tr('Все','All'):t==='trap'?tr('Капкан','Trap'):t==='mine'?tr('Мина','Mine'):short(t))+'</button>').join('');
    const button=bar.querySelector('[aria-pressed=true]');
    if(button.offsetLeft<bar.scrollLeft||button.offsetLeft+button.offsetWidth>bar.scrollLeft+bar.clientWidth)
      bar.scrollLeft=button.offsetLeft-(bar.clientWidth-button.offsetWidth)/2;
  }
  const quantities=new Map();
  let labels,ammo,subtitle,notes;

  function localize(){
    const en=english();
    prepare(root.querySelector('.art'),en);
    labels=en?{
      sword:'Cleaver sword',
      pistol:'Sobol pistol',smg:'Bizon SMG',shotgun:'Ranger shotgun',rifle:'AKM',
      sniper:'SVD Taiga',crossbow:'Crossbow',bazooka:'Grom-7',trap:'Track trap',mine:'Mole mine'
    }:{
      sword:'Меч «Секач»',pistol:'Пистолет «Соболь»',smg:'ПП «Бизон»',shotgun:'Дробовик «Егерь»',rifle:'АКМ',
      sniper:'СВД «Тайга»',crossbow:'Арбалет',bazooka:'Базука «Гром-7»',trap:'Капкан «След»',mine:'Мина «Крот»'
    };
    ammo=en?{
      pistol:'9 mm · Sobol',smg:'9 mm · Bizon',shotgun:'Shells · Ranger',rifle:'7.62 mm · AKM',
      sniper:'12.7 mm · SVD',crossbow:'Bolts',bazooka:'Rockets',mine:'Spare mines',trap:'Spare traps'
    }:{
      pistol:'9 мм · Соболь',smg:'9 мм · Бизон',shotgun:'Патроны · Егерь',rifle:'7,62 мм · АКМ',
      sniper:'12,7 мм · СВД',crossbow:'Стрелы',bazooka:'Ракеты',mine:'Запас мин',trap:'Запас капканов'
    };
    subtitle=en?{
      smg:'Submachine gun · 9 mm',shotgun:'Shotgun · Shot',rifle:'Assault rifle · 7.62 mm',
      sniper:'Sniper rifle · 12.7 mm',crossbow:'Crossbow · Raven X1',bazooka:'Launcher · Grom-7',
      trap:'Mechanical trap',mine:'Explosive trap'
    }:{
      smg:'Пистолет-пулемёт · 9 мм',shotgun:'Дробовик · Дробь',rifle:'Автомат · 7,62 мм',
      sniper:'Снайперская винтовка · 12,7 мм',crossbow:'Арбалет · Raven X1',bazooka:'Ракетница · Гром-7',
      trap:'Ловушка · Механическая',mine:'Ловушка · Взрывная'
    };
    notes={
      smg:tr('Можно стрелять от бедра и в прицеле.','Fire from the hip or aim down sights.'),
      shotgun:tr('В залпе восемь дробин. Урон указан за одну дробину.','Each shot fires eight pellets. Damage is per pellet.'),
      rifle:tr('Удерживайте ЛКМ для очереди. Зажмите ПКМ для прицеливания.','Hold LMB for automatic fire. Hold RMB to aim.'),
      sniper:tr('Снайперский прицел для точной стрельбы на расстоянии.','A magnified scope for accurate long-range shots.'),
      crossbow:tr('После каждого выстрела нужна перезарядка.','Reload after every shot.'),
      bazooka:tr('Взрыв поражает цели в радиусе ','Blast radius is ')+dec(W.bazooka.blastRadius)+tr(' м.',' m.'),
      trap:tr('Удерживает кабана на месте. Ставится на землю.','Place on the ground to hold a boar in place.'),
      mine:tr('Взрывается под кабаном. Число установленных мин не ограничено.','Detonates under a boar. No placement limit.')
    };
    const label=(el,s)=>el.setAttribute('aria-label',s);
    $('title').textContent=api.shopName(inventory.id);
    root.querySelector('.balance span').textContent=tr('Баланс','Balance');
    root.querySelector('.basket-label').textContent=categoryName('cart');
    $('close').title=text('shopClose');label($('close'),text('shopClose'));
    $('supply').textContent=tr('Поставка через','Restock in');
    root.querySelector('.drop').title=tr('Отсчёт идёт только во время охоты','Counts down during active hunting only');
    label($('tabs'),tr('Разделы магазина','Shop categories'));
    label($('browse'),tr('Товары','Products'));label(list,tr('Прокрутка каталога','Scroll catalogue'));
    label(grid,tr('Выбор товара','Select a product'));label(panel,tr('Выбранный товар','Selected product'));
    label(drawer,tr('Информация о товаре','Product details'));
    drawer.querySelector('button').innerHTML=icon('back')+tr('К товарам','Back to products');
    root.querySelector('.keys').innerHTML='<span><kbd>←</kbd><kbd>→</kbd> '+tr('Выбор','Select')+'</span><span><kbd>/</kbd> '+tr('Поиск','Search')+'</span><span><kbd>Esc</kbd> '+tr('Закрыть','Close')+'</span>';
    search.placeholder=tr('Поиск товаров','Search products');label(search,text('shopSearch'));
    label($('clear'),tr('Очистить поиск','Clear search'));
    $('affordable').textContent=tr('Могу купить','Can buy');
    $('can').title=tr('Только то, что можно купить сейчас','Only items you can buy now');
    label(sort,tr('Порядок товаров','Sort items'));
    const order=sort.value;
    sort.replaceChildren(...[
      ['stock',tr('По умолчанию','Default order')],['asc',tr('Сначала дешевле','Lowest price')],
      ['desc',tr('Сначала дороже','Highest price')],['name',tr('По названию','Name')]
    ].map(([value,name])=>new Option(name,value)));
    sort.value=order||'stock';
    $('tabs').innerHTML=categories.map(k=>'<button data-go="category" data-category="'+k+'">'+icon(k)+'<span>'+categoryName(k)+'</span></button>').join('');
    $('legend').innerHTML=icon('target')+tr('Урон','Damage')+' '+icon('mag')+tr('Магазин','Capacity');
  }

  function header(){
    const points=P.shopReputation,discount=G.shopReputationDiscount(P);
    $('subtitle').innerHTML=icon('pin')+tr('Репутация ','Reputation: ')+'<b>'+points+'/25</b>'+
      '<span class="rep-track" aria-hidden="true"><i style="width:'+points*4+'%"></i></span><i class="sep"></i>'+
      '<span title="'+tr('Каждые 5 трофеев дают 1% к скидке','Every 5 trophies give 1% off')+'">'+tr('Скидка ','Discount ')+discount+'%</span>';
    $('balance').textContent=money(P.cash);
    $('bag-count').textContent=cart.size;
    $('bag').setAttribute('aria-label',text('shopCartTab',{count:cart.size}));
    for(const b of root.querySelectorAll('[data-category]'))b.setAttribute('aria-pressed',String(b.dataset.category===category));
  }
  function short(t){
    if(['sword','pistol','shotgun','smg','bazooka'].includes(t))return text('hud.model.'+t);
    return text('weapon.'+t);
  }
  function nameOf(kind,t){
    if(kind==='guard')return tr('Охранник','Guard')+' · '+labels[t];
    if(kind==='ammo')return ammo[t];
    if(kind==='weapon')return labels[t];
    if(kind==='trophy')return text('shopTrophy.'+t);
    if(kind==='health')return tr('Аптечка','Medkit');
    const g=G.GEAR[t];
    if(!g.weapon)return text('gear.'+t);
    const label=g.mode==='fast'?tr('Перезарядка','Fast reload'):g.mode==='large'?tr('Магазин','Magazine'):text('gear.'+g.mode);
    return label+' · '+short(g.weapon);
  }
  function offer(it,n=1){
    return selling()?api.currentSaleOffer(it.kind,it.type,n):G.stockOffer(P,inventory,it.kind,it.type,n);
  }
  function rows(){
    const result=[];
    const normalize=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/g,'');
    const q=normalize(search.value);
    function add(kind,type){
      const it={kind,type,key:(selling()?'sell:':'')+kind+':'+type,name:nameOf(kind,type)};
      const base=offer(it);
      if(!base||selling()&&!base.owned)return;
      if(available&&!base.available){
        const w=base.unlocked&&owned(base.weapon);
        if(!w||w.reloading||w.visualReloadLeft)return;
      }
      if(q){
        const weapon=G.GEAR[type]?.weapon||type;
        const aliases=[it.name,categoryName(kind),kind==='trophy'?'':api.shopItemName(kind,type),labels[weapon],subtitle[weapon]];
        if(!normalize(aliases.join(' ')).includes(q))return;
      }
      result.push({...it,base});
    }
    if(selling()){
      for(const type of Object.keys(G.SHOP_TROPHIES))add('trophy',type);
      for(const w of P.weapons)if(!w.assistanceOnly&&!w.melee){
        if(w.type!=='pistol')add('weapon',w.type);
        add('ammo',w.type);
      }
    }else{
      if(['all','weapon'].includes(category))for(const t of weaponTypes)add('weapon',t);
      if(['all','ammo'].includes(category))for(const t of ammoTypes)add('ammo',t);
      if(['all','health'].includes(category))add('health','medkit');
      if(category==='weapon')add('gear','gps');
      if(category==='gear')for(const [t,g] of Object.entries(G.GEAR))if(weaponFilter==='all'||g.weapon===weaponFilter)add('gear',t);
    }
    if(sort.value==='name')result.sort((a,b)=>a.name.localeCompare(b.name,api.language()));
    else if(sort.value!=='stock')result.sort((a,b)=>(a.base.price-b.base.price)*(sort.value==='asc'?1:-1));
    return result;
  }

  function weaponStats(t){
    const base=W[t],gun=owned(t);
    const stats=gun?{...base,mag:gun.magazine,reload:gun.reload,dmg:gun.dmg,rof:gun.rof,blastRadius:gun.blastRadius}:base;
    if(t!=='shotgun')return stats;
    const load=G.shotgunLoad(gun||base);
    return {...stats,dmg:load.damage,load};
  }
  function benefit(gear){
    const base=W[gear.weapon],s=G.moduleStats(base,gear.mode);
    const pct=k=>Math.round(100*Math.abs(1-s[k]/base[k]))+'%';
    switch(gear.mode){
      case 'fast':case 'winch':return ['reset',sec(s.reload),tr('Перезарядка','Reload')];
      case 'large':return ['mag',units(s.magazine),tr('Ёмкость','Capacity')];
      case 'choke':case 'precision':return ['target','−'+pct('spread'),tr('Разброс','Spread')];
      case 'brake':return ['target','−'+Math.round(100*(1-s.recoilScale))+'%',tr('Подброс прицела','Muzzle rise')];
      case 'power':return ['target',base.dmg+' → '+s.dmg,tr('Урон','Damage')];
      case 'rapid':return ['rate','+'+pct('rof'),tr('Темп огня','Fire rate')];
      case 'buck':return ['target','8 → '+s.pellets,tr('Дробин за выстрел','Pellets per shot')];
      case 'string':return ['rate',s.boltSpeed+tr(' м/с',' m/s'),tr('Скорость стрелы','Bolt speed')];
      case 'burst':return ['target',s.blastRadius+tr(' м',' m'),tr('Радиус взрыва','Blast radius')];
      case 'fuse':return ['reset',sec(s.armTime),tr('Взведение','Arming time')];
      default:return ['gear',text('gear.'+gear.mode+'.stat'),tr('Эффект','Effect')];
      case 'spring':return ['reset',sec(s.lifetime),tr('Срок действия','Duration')];
    }
  }
  function fact(it){
    const t=it.type,w=W[t],gear=G.GEAR[t];
    if(selling())return icon('box')+tr('Есть ','Owned ')+it.base.owned;
    if(it.kind==='ammo')return icon('box')+units(it.base.amount||w.mag*2);
    if(it.kind==='health'||t==='vest')return icon('life')+'+'+it.base.amount+' HP';
    if(it.kind==='gear'){
      if(t==='shells')return icon('mag')+gear.amount+tr(' выстрелов',' shots');
      if(t==='gps')return icon('pin')+tr('Карта','Map');
      const [glyph,value]=benefit(gear);
      return icon(glyph)+value;
    }
    if(t==='trap')return icon('target')+tr('Удержание','Restraint');
    const gun=weaponStats(t);
    return icon('target')+gun.dmg+(gun.load?.count>1?' × '+gun.load.count:'')+'<i></i>'+
      (t==='mine'?icon('rate')+dec(w.blastRadius)+tr(' м',' m'):icon('mag')+gun.mag);
  }
  function reasonFor(it,o){
    if(o.available)return '';
    return selling()?o.reason||'shopSaleUnavailable':api.shopOfferReason(it.kind,it.type,o);
  }
  function tile(it){
    const o=it.base,reason=reasonFor(it,o),count=!selling()&&cart.get(it.key)?.quantity;
    const have=reason==='shopOwned'||reason==='gear.installed';
    const mark=count?'<em>'+icon('cart')+count+'</em>':have?'<em class="bought">'+icon('check')+tr('Есть','Owned')+'</em>':
      reason?'<em class="locked" title="'+text(reason)+'">'+icon('lock')+'</em>':'';
    const g=G.GEAR[it.type],tier=g?.rarity;
    const price=o.unlocked?(reason==='gear.installed'?tr('Активно','Fitted'):tr('Есть','Owned')):money(o.price);
    const label=it.name+', '+(tier==null?'':tiers()[tier]+', ')+price+(reason?', '+text(reason):'');
    return '<button class="shop-item tile'+(selling()?' shop-sale-item':'')+'" data-item="'+it.key+'"'+
      (tier==null?'':' data-tier="'+tier+'" title="'+tiers()[tier]+'" ')+
      (reason?' data-unavailable="'+reason+'"':'')+' aria-pressed="'+(selection===it.key)+'" aria-label="'+label+'">'+
      '<span class="tile-name">'+it.name+mark+'</span><span class="photo">'+artwork(it)+'</span>'+
      '<span class="tile-base"><span class="facts">'+fact(it)+'</span><b>'+price+'</b></span></button>';
  }
  function empty(iconName,title,copy,button,action){
    return '<div class="empty shop-empty">'+icon(iconName)+'<h2>'+title+'</h2><p>'+copy+'</p><button class="secondary" data-go="'+action+'">'+button+'</button></div>';
  }
  function draw(keep=true,afterTrade=false){
    header();
    const isLedger=['guards','history','cart'].includes(category);
    ledger.hidden=!isLedger;
    $('browse').hidden=panel.hidden=search.disabled=isLedger;
    if(isLedger){panel.replaceChildren();grid.replaceChildren();if(category==='guards')renderGuards();else renderLedger();return}
    ledger.replaceChildren();
    $('clear').hidden=!search.value;$('can').hidden=selling();$('can').setAttribute('aria-pressed',String(available));
    const top=keep?list.scrollTop:0;
    filters();visible=rows();
    // Never put another live sale or purchase under the pointer when the traded item disappears.
    if(!current())selection=afterTrade?null:visible[0]?.key;
    if(visible.length)grid.innerHTML=visible.map(tile).join('');
    else if(selling()&&!search.value)grid.innerHTML=empty('sell',text('shopSaleUnavailable'),tr('Здесь появятся трофеи и лишние припасы.','Trophies and spare supplies appear here.'),tr('К прилавку','Back to counter'),'home');
    else grid.innerHTML=empty('search',available&&P.cash===0?text('shopBalance',{cash:0}):text('shopEmpty'),
      available&&!P.cash?tr('Продайте припасы или вернитесь к охоте.','Sell supplies or return to the hunt.'):tr('Измените запрос или снимите фильтр.','Change the search or clear the filter.'),
      tr('Сбросить фильтры','Clear filters'),'reset');
    if(!current()&&drawer.open)hideDrawer();
    details();
    list.scrollTop=top;
    updateRange();
  }
  function current(){return visible.find(x=>x.key===selection)}
  function selectedTile(){return grid.querySelector('[aria-pressed=true]')}
  function select(key,open=false){
    selection=key;
    for(const b of grid.children)b.setAttribute('aria-pressed',String(b.dataset.item===key));
    details();panel.scrollTop=0;
    if(open&&narrow.matches&&!drawer.open){
      drawer.append(panel);drawer.showModal();drawer.scrollTop=0;
    }
  }
  function hideDrawer(){
    if(!drawer.open)return;
    drawer.close();$('inside').insertBefore(panel,ledger);
    selectedTile()?.focus({preventScroll:true});
  }
  drawer.addEventListener('cancel',e=>{e.preventDefault();hideDrawer()});
  narrow.addEventListener('change',()=>{if(!narrow.matches)hideDrawer()});
  function updateRange(){
    if(root.hidden||$('browse').hidden)return;
    const bounds=list.getBoundingClientRect(),top=$('tools').getBoundingClientRect().bottom;
    const margin=Math.ceil(top-bounds.top)+'px';
    if(list.style.scrollPaddingTop!==margin)list.style.scrollPaddingTop=margin;
    let first=0,last=0;
    for(let i=0;i<visible.length;i++){
      const rect=grid.children[i].getBoundingClientRect();
      if(rect.bottom>top+1&&rect.top<bounds.bottom-1){first||=i+1;last=i+1}
    }
    const n=visible.length;
    const message=!first?'':first===1&&last===n?tr('Товаров ','Items ')+n:tr('Показано ','Showing ')+first+'–'+last+tr(' из ',' of ')+n;
    $('legend').hidden=selling()||!first||!visible.slice(first-1,last).some(it=>it.kind==='weapon'&&!W[it.type].deployable);
    if($('range').textContent!==message)$('range').textContent=message;
  }
  function reveal(target){
    if(!target)return;
    const rect=target.getBoundingClientRect(),top=$('tools').getBoundingClientRect().bottom,bottom=list.getBoundingClientRect().bottom;
    if(rect.top<top)list.scrollTop-=Math.ceil(top-rect.top);
    else if(rect.bottom>bottom)list.scrollTop+=Math.ceil(rect.bottom-bottom);
    updateRange();
  }
  function fitRows(){
    if(!grid.offsetHeight)return;
    const gap=parseFloat(getComputedStyle(grid).rowGap),min=innerWidth<360?155:131;
    const count=Math.max(1,Math.min(3,Math.floor((grid.clientHeight+gap)/(min+gap))));
    grid.style.setProperty('--lines',count);
    updateRange();
  }
  new ResizeObserver(fitRows).observe(grid);
  list.addEventListener('scroll',updateRange,{passive:true});
  grid.addEventListener('focusin',e=>{if(e.target.matches('.tile:focus-visible'))reveal(e.target)});

  const line=(label,value)=>'<div class="line"><span>'+label+'</span><b>'+value+'</b></div>';
  function stats(w){
    if(reference===w.type)reference='pistol';
    const other=weaponStats(reference);
    const fields=[
      ['target',w.load?.count>1?tr('Урон дробины','Per pellet'):tr('Урон','Damage'),w.dmg,other.dmg,420,''],
      ['mag',tr('Магазин','Capacity'),w.mag,other.mag,30,''],
      ['rate',tr('Темп огня','Fire rate'),w.rof,other.rof,11,tr('/с','/s')],
      ['reset',tr('Перезарядка','Reload'),w.reload,other.reload,3.4,tr(' с',' s')]
    ];
    const canCompare=comparison.includes(w.type),on=canCompare&&comparing;
    const select='<label class="against"><select id="shop-ref" aria-label="'+tr('С чем сравнить','Compare against')+'">'+
      comparison.filter(t=>t!==w.type).map(t=>'<option value="'+t+'" '+(reference===t?'selected':'')+'>'+short(t)+'</option>').join('')+'</select>'+icon('down')+'</label>';
    return '<div class="metrics"><div class="stat-head"><strong>'+(on?tr('Сравнить с','Compare to'):tr('Характеристики','Specifications'))+'</strong>'+
      (on?select:'')+(canCompare?'<button data-go="compare" aria-pressed="'+on+'">'+icon(on?'x':'compare')+
      (on?tr('Скрыть','Hide'):tr('Сравнить','Compare'))+'</button>':'')+'</div>'+
      fields.map(([ic,label,v,old,cap,suffix],i)=>{
        const delta=Number((v-old).toFixed(2)),good=i===3?delta<0:delta>0;
        const diff=delta===0?'=':(delta>0?'+':'−')+dec(Math.abs(delta));
        const mark=on?'<span class="diff '+(delta?(good?'good':'bad'):'')+'">'+diff+'</span>':'';
        const meter='<div class="meter" aria-hidden="true"><div style="width:'+Math.min(100,v*100/cap)+'%"></div></div>';
        return '<div class="stat '+(on?'vs':'')+'">'+icon(ic)+'<span>'+label+'</span>'+
          (on?'<span class="old">'+dec(old)+'</span>':meter)+'<b>'+dec(v)+suffix+'</b>'+mark+'</div>';
      }).join('')+'</div>';
  }
  function description(it,o,qty){
    const {type:t,kind:k}=it,w=W[t],gear=G.GEAR[t];
    if(selling()){
      const note=text(k==='weapon'?'shopSaleWeaponNote':k==='ammo'?'shopSaleAmmoNote':'shopSaleTrophyNote',{count:o.amount});
      return [tr('Из инвентаря','From inventory'),note,line(tr('Можно продать','Available to sell'),o.owned)+line(tr('Цена за единицу','Unit price'),money(o.price))];
    }
    if(k==='weapon'){
      if(!w.deployable){
        const gun=weaponStats(t),load=gun.load;
        if(!load||load.mode==='shot')return [subtitle[t],notes[t],stats(gun)];
        const note=load.mode==='buck'?tr('Дробин за выстрел · ','Pellets per shot · ')+load.count:text('gear.'+load.mode+'.note');
        return [text('gear.'+load.mode),note,stats(gun)];
      }
      const effect=t==='mine'?line(tr('Урон','Damage'),w.dmg)+line(tr('Радиус взрыва','Blast radius'),dec(w.blastRadius)+tr(' м',' m')):line(tr('Действие','Effect'),tr('Удержание','Restraint'));
      const pack=G.stockOffer(P,inventory,'ammo',t);
      return [subtitle[t],notes[t],effect+line(tr('Резерв при покупке','Starting reserve'),w.ammo)+line(tr('Пополнение запаса','Refill'),money(pack.price)+tr(' за ',' for ')+units(w.mag*2))];
    }
    if(k==='ammo'){
      const gun=owned(t),amount=o.amount||w.mag*2;
      const note=t==='pistol'||t==='smg'?tr('Для «Бизона» и «Соболя» нужны разные пачки патронов.','Bizon and Sobol use different ammo packs.'):
        tr('Сразу после покупки боеприпасы попадут в резерв.','Purchased ammunition goes straight into your reserve.');
      return [categoryName(k),note,line(tr('Совместимость','Compatible with'),labels[t])+line(tr('В упаковке','Per pack'),units(amount))+
        line(tr('В резерве','In reserve'),gun?.totalAmmo??tr('Нет оружия','Not owned'))+
        (gun?line(tr('Будет в резерве','New reserve'),gun.totalAmmo+amount*qty):'')];
    }
    if(k==='health'){
      const cap=Math.min(P.maxHp,P.hp+o.amount*qty);
      return [categoryName(k),tr('Сразу восстанавливает до '+o.amount+' единиц здоровья за штуку.','Instantly heals up to '+o.amount+' HP per kit.'),
        line(tr('Сейчас','Now'),Math.ceil(P.hp)+' / '+P.maxHp+' HP')+line(tr('После покупки','After purchase'),Math.ceil(cap)+' / '+P.maxHp+' HP')];
    }
    if(t==='vest')return [categoryName(k),text('gear.vest.info'),line(tr('Здоровье','Health'),Math.ceil(P.hp)+' / '+P.maxHp+' HP')];
    if(t==='shells')return [categoryName(k),text('gear.shells.info',{count:P.hunt.shells}),line(tr('В упаковке','Per pack'),gear.amount)];
    if(t==='gps')return [categoryName(k),tr('Карта местности и компас. После покупки выберите GPS колёсиком в конце списка оружия.','Map and compass. After purchase, scroll to the GPS at the end of the weapon bar.'),
      line(tr('Сменить режим','Switch mode'),tr('ЛКМ','LMB'))+line(tr('Выбрать цель','Select target'),tr('ПКМ','RMB'))];
    const [,value,label]=benefit(gear),gun=owned(gear.weapon),current=gun?.[gear.slot];
    const moduleNotes={
      fast:tr('Быстрее меняет стандартный магазин.','Reload the standard magazine faster.'),
      large:tr('Больше патронов, но перезарядка дольше.','More rounds with a slower reload.'),
      precision:tr('Более кучные попадания на дальней дистанции.','Tighter groups at long range.'),
      choke:tr('Сужает осыпь дроби для дальнего выстрела.','Tightens the pellet pattern at range.'),
      brake:tr('Удерживать цель при повторных выстрелах проще.','Stay on target for follow-up shots.'),
      rapid:tr('Повышает темп стрельбы со штатным уроном.','Fire faster with standard damage.'),
      power:tr('Больше урона, темп стрельбы ниже на 10%.','More damage at a 10% lower fire rate.'),
      buck:tr('Две дополнительные дробины без расхода второго патрона.','Two extra pellets per shell.'),
      string:tr('Стрела летит быстрее, нужно меньше упреждения.','Faster bolts need less lead.'),
      winch:tr('Сокращает время натяжения тетивы.','Draw the string more quickly.'),
      burst:tr('Увеличивает зону поражения ракеты с 7 до 9 м.','Extends the blast radius from 7 to 9 m.'),
      fuse:tr('Новые мины быстрее встают на боевой взвод.','New mines arm faster.'),
      spring:tr('Новые капканы работают вдвое дольше.','New traps last twice as long.')
    };
    let rows=line(categoryName('weapon'),labels[gear.weapon])+line(label,value);
    if(gear.mode==='large'||gear.mode==='fast'){
      const mod=G.magazineStats(W[gear.weapon],gear.mode);
      rows+=gear.mode==='large'?line(tr('Перезарядка','Reload'),sec(mod.reload)):line(tr('Ёмкость','Capacity'),mod.magazine);
    }
    if(current&&current!==gear.mode)rows+=line(tr('Заменит','Replaces'),text('gear.'+current));
    const slot=gear.slot==='module'&&gear.weapon==='crossbow'?tr('Взвод','Cocking'):tr(...slots[gear.slot]);
    const badge='<span class="tier" data-tier="'+gear.rarity+'">'+tiers()[gear.rarity]+'</span>';
    return [badge+' · '+slot,moduleNotes[gear.mode]||text('gear.'+gear.mode+'.note'),rows];
  }
  function stepper(n,max,key=''){
    const button=d=>'<button aria-label="'+text(d<0?'shopLess':'shopMore')+'" data-go="step" data-delta="'+d+'" '+
      (key?'data-cart-delta="'+d+'" data-line="'+key+'" ':'')+((d<0?n<=1:n>=max)?'disabled':'')+'>'+(d<0?'−':'+')+'</button>';
    return '<div class="step shop-quantity">'+button(-1)+'<b>'+n+'</b>'+button(1)+'</div>';
  }
  function unavailableAction(it,reason){
    let target='home',label=tr('К прилавку','Back to counter'),glyph='',dest='';
    if(reason==='shopRequiresWeapon'){
      target='link';dest='weapon:'+(G.GEAR[it.type]?.weapon||it.type);glyph='weapon';label=tr('Показать оружие','View weapon');
    }else if(reason==='shopNoMoney'){
      target='sellTab';glyph='sell';label=tr('Перейти к продаже','Sell items');
    }else if(it.kind==='weapon'&&reason==='shopOwned'){
      target='link';dest='ammo:'+it.type;glyph='ammo';label=tr('Пополнить запас','Refill ammo');
    }
    return '<button class="secondary wide" data-go="'+target+'" data-dest="'+dest+'">'+(glyph?icon(glyph):'')+label+icon('next')+'</button>';
  }
  function actions(it,o,qty,reason){
    if(o.unlocked&&(reason==='gear.installed'||reason==='shopOwned')){
      const remove=reason==='gear.installed';
      return '<button class="'+(remove?'secondary':'primary')+' wide" data-go="'+(remove?'detach':'equip')+'">'+
        (remove?tr('Снять модуль','Unequip'):tr('Установить бесплатно','Equip for free'))+'</button>';
    }
    if(reason)return unavailableAction(it,reason);
    const {kind:k,type:t,key}=it,price=o.price*qty;
    if(selling())return '<button class="primary wide" data-go="sell" data-sale-kind="'+k+'" data-sale-type="'+t+'">'+text('shopSell',{price})+'</button>';
    const existing=cart.get(key);
    const canAdd=G.shopCartAddition(P,inventory,new Map(Array.from(cart.values(),l=>[l.kind+':'+l.type,l])),k,t,qty,o.price);
    const buy='<button class="primary" data-go="buy" data-kind="'+k+'" data-type="'+t+'" data-price="'+o.price+'">'+tr('Купить за ','Buy for ')+money(price)+'</button>';
    if(!canAdd)return buy+'<button class="secondary" data-go="cart">'+icon('cart')+(existing?tr('В корзине','In cart'):tr('К корзине','View cart'))+'</button>';
    return buy+'<button class="secondary" data-go="add" data-cart-add="'+key+'" data-price="'+o.price+'">'+icon('cart')+text('shopCartAdd')+'</button>';
  }
  function details(){
    const it=current();
    if(!it){
      panel.innerHTML='<div class="empty">'+icon('box')+'<h2>'+tr('Выберите товар','Select a product')+'</h2></div>';
      return;
    }
    const {type:t,kind:k,base}=it;
    const qty=Math.max(1,Math.min(quantities.get(it.key)||1,base.max)),o=offer(it,qty);
    const total=o.unlocked?0:o.price*qty,isSale=selling(),stock=isSale?o.owned:o.stock;
    const [cap,note,table]=description(it,o,qty);
    const old=isSale||o.unlocked?0:G.shopOffer(P,k,t).price;
    const reason=reasonFor(it,o),gear=G.GEAR[t];
    const title=k==='gear'&&gear.weapon?text('gear.'+gear.mode):it.name;
    const has=reason==='shopOwned'||reason==='gear.installed'||reason==='shopFullHealth';
    const message=o.unlocked&&reason==='shopOwned'?tr('Можно установить','Ready to fit'):
      reason==='shopNoMoney'?tr('Не хватает '+money(total-P.cash),'Need '+money(total-P.cash)+' more'):
      reason==='shopRequiresWeapon'?tr('Нужно оружие · ','Requires ')+labels[gear?.weapon||t]:reason?text(reason):
      isSale?tr('После продажи','After sale'):tr('После покупки','After purchase');
    const discount=G.shopSpecialtyDiscount(inventory.id,k,t);
    const tag=discount&&!G.shopReputationDiscount(P)?'<em>−'+discount+'%</em>':'';
    const counter=(isSale||k==='ammo'||k==='health')&&base.max>1?stepper(qty,base.max):
      '<span>'+(isSale?tr('Вы получите','You receive'):o.unlocked?tr('Установка','Fitting'):tr('Цена','Price'))+'</span>';
    panel.dataset.selection=it.key;
    panel.innerHTML='<div class="hero"><div class="type"><span>'+cap+'</span><span class="shop-stock '+(stock||o.unlocked?'':'bad')+'"><i></i>'+
      (o.unlocked?tr('Есть','Owned'):(isSale?tr('Есть ','Owned '):tr('В наличии ','In stock '))+stock)+'</span></div><h2>'+title+'</h2>'+
      '<div class="big-photo"><div class="scope"></div>'+artwork(it)+'</div></div>'+
      '<div class="details"><div class="note">'+icon(isSale?'sell':k==='weapon'?'target':k)+'<span>'+note+'</span></div>'+
      '<div class="parameters">'+table+'</div><div class="pricing"><div class="cost">'+counter+'<div>'+
      (old>o.price?'<s>'+money(old*qty)+'</s>'+tag:'')+'<strong>'+money(total)+'</strong></div></div>'+
      '<div class="remain '+(reason?(has?'good':'bad'):'')+'"><span>'+(reason?icon(has?'check':'lock'):'')+message+'</span>'+
      (!reason?'<b>'+money(isSale?P.cash+total:P.cash-total)+'</b>':'')+'</div><div class="buy">'+actions(it,o,qty,reason)+'</div></div></div>';
  }

  function historyRow(entry){
    const sale=entry.operation==='sell';
    const title=text(sale?'shopHistorySell':'shopHistoryBuy',{sequence:entry.sequence,shop:api.shopName(entry.shopId),price:entry.total});
    const lines=entry.lines.map(l=>'<p>'+nameOf(l.kind,l.type)+' · '+text('shopCartLine',{count:l.quantity,price:l.price,total:l.quantity*l.price})+'</p>');
    return '<article class="receipt shop-history-row" data-trade="'+entry.sequence+'">'+icon(sale?'sell':'cart')+
      '<div><b class="'+(sale?'good':'')+'">'+title+'</b>'+lines.join('')+'</div></article>';
  }
  function cartRow(l){
    const key=l.kind+':'+l.type,o=G.stockOffer(P,inventory,l.kind,l.type,l.quantity);
    const reason=o.price!==l.price?'shopCartPriceChanged':reasonFor(l,o);
    return '<article class="receipt shop-cart-row" data-cart-item="'+key+'"><div class="thumbnail">'+artwork(l)+'</div>'+
      '<div class="entry"><b>'+nameOf(l.kind,l.type)+'</b><p class="'+(reason?'bad':'')+'">'+
      (reason?text(reason):l.quantity+' × '+money(l.price))+'</p></div>'+
      (l.kind==='ammo'||l.kind==='health'?stepper(l.quantity,o.max,key):'')+
      '<strong>'+money(l.price*l.quantity)+'</strong><button class="remove" data-go="remove" data-cart-remove="'+key+
      '" aria-label="'+text('shopCartRemove')+' · '+nameOf(l.kind,l.type)+'">'+icon('trash')+'</button></article>';
  }
  function renderGuards(){
    const posts=ForestHunter.ai.shopGuards.posts,n=api.guardCount(),next=posts[n];
    const title=tr('Охрана входа','Entrance guards');
    const onDuty=tr('На посту','On duty');
    const cards=posts.map(p=>{
      const active=p.index<n,selected=p===next;
      return '<div class="guard-post '+(active?'filled':selected?'next':'')+'">'+
        '<span class="guard-number">'+(active?icon('check'):'0'+(p.index+1))+'</span>'+
        artwork({kind:'weapon',type:p.type})+'<b>'+short(p.type)+'</b>'+
        '<span>'+p.range+tr(' м · ',' m · ')+p.damage+tr(' урона',' damage')+'</span>'+
        '<strong>'+(active?onDuty:money(p.price))+'</strong></div>';
    }).join('');
    const cost=next&&next.price-P.cash;
    const label=next?tr('Нанять за ','Hire for ')+money(next.price):tr('Охрана укомплектована','Fully staffed');
    const hiring=next?
      '<div><b>'+tr('Пост № ','Post ')+(n+1)+' · '+labels[next.type]+'</b>'+
      '<p class="'+(cost>0?'bad':'')+'">'+(cost>0?tr('Не хватает ','Short by ')+money(cost):
        tr('После найма останется ','Balance after hire ')+money(-cost))+'</p></div>':
      '<b>'+tr('Все пять постов заняты','All five posts are manned')+'</b>';
    ledger.innerHTML='<div class="guard-board">'+
      '<div class="guard-banner"><img alt="" src="src/assets/guard-post.webp">'+
        '<div><h2>'+title+'</h2><strong>'+icon('guards')+onDuty+' · '+n+' / '+posts.length+'</strong></div></div>'+
      '<div class="guard-order">'+hiring+'<button class="primary" data-go="hire" data-index="'+n+'" data-price="'+(next?.price||0)+'" '+
        (!next||cost>0?'disabled':'')+'>'+label+'</button></div>'+
      '<div class="guard-line">'+cards+'</div>'+
      '<p class="guard-note">'+tr('Бойцы бессмертны и охраняют вход до конца охоты или разрушения магазина. За их добычу вы получаете 20% денег. Нанесите хотя бы 20% урона или добейте кабана для полной награды.',
        'Invincible guards watch the entrance until the hunt ends or the shop is destroyed. Guard kills pay 20% cash. Deal at least 20% damage or land the final hit to earn full credit.')+'</p></div>';
  }
  function renderLedger(){
    const log=category==='history',back=tr('К прилавку','Back to counter');
    let body='<div class="strip"><h2>'+(log?tr('История сделок','Trade history'):categoryName('cart'))+'</h2>'+
      '<button class="secondary" data-go="home">'+icon('back')+back+'</button></div>';
    if(log){
      body+=history.length?[...history].reverse().map(historyRow).join(''):
        empty('history',text('shopHistoryEmpty'),tr('Здесь появятся покупки и продажи.','Purchases and sales will appear here.'),back,'home');
    }else if(!cart.size){
      body+=empty('cart',text('shopCartEmpty'),tr('Добавьте оружие, боеприпасы или снаряжение.','Add weapons, ammo or supplies.'),back,'home');
    }else{
      const entries=[...cart.values()],plan=api.quote(entries,inventory.id);
      const total=entries.reduce((s,l)=>s+l.price*l.quantity,0);
      const changed=entries.some(l=>G.stockOffer(P,inventory,l.kind,l.type).price!==l.price);
      const label=plan.ok?tr('После покупки останется ','Remaining balance ')+money(plan.cash):
        plan.reason==='shopNoMoney'?tr('Не хватает '+money(total-P.cash),'Need '+money(total-P.cash)+' more'):text(plan.reason);
      body+=entries.map(cartRow).join('')+'<div class="checkout shop-cart-summary">'+
        '<button class="secondary" data-go="empty" data-cart-clear>'+text('shopCartClear')+'</button>'+
        (changed?'<button class="secondary" data-go="reprice" data-cart-reprice>'+text('shopCartReprice')+'</button>':'')+
        '<div class="'+(plan.ok?'':'bad')+'">'+label+'</div>'+
        '<button class="primary" data-go="pay" data-cart-confirm data-version="'+cart.version+'" data-shop="'+inventory.id+'" data-total="'+total+
        '" '+(plan.ok?'':'disabled')+'>'+tr('Купить за ','Buy for ')+money(total)+'</button></div>';
    }
    ledger.innerHTML=body;
  }
  function toast(message=''){
    clearTimeout(receiptTimer);
    const el=$('receipt');el.textContent=message;el.hidden=!message;
    if(message)receiptTimer=setTimeout(()=>{el.hidden=true;el.textContent=''},3400);
  }
  function navigate(next,key){
    if(drawer.open&&!key)hideDrawer();
    weaponFilter='all';category=next;selection=key;available=false;search.value='';sort.value='stock';
    draw(false);
    if(key&&(!narrow.matches||drawer.open))reveal(selectedTile());
    panel.scrollTop=ledger.scrollTop=drawer.scrollTop=0;
  }
  function focus(...selectors){
    for(const s of selectors){
      const t=typeof s==='string'?root.querySelector(s):s;
      if(t&&!t.disabled&&t.getClientRects().length){t.focus({preventScroll:true});return}
    }
    (drawer.open?drawer.querySelector('.dismiss'):$('close')).focus({preventScroll:true});
  }
  function step(b){
    const change=Number(b.dataset.delta),key=b.dataset.line;
    let group;
    if(key){
      const row=cart.get(key);
      if(!row)return;
      const n=row.quantity+change,o=G.stockOffer(P,inventory,row.kind,row.type,n);
      if(n<1||change>0&&n>o.max)return;
      cart.adjust(row,change);renderLedger();
      group='[data-cart-item="'+key+'"] ';
    }else{
      const it=current();
      if(!it)return;
      const n=Math.max(1,Math.min(quantities.get(selection)||1,it.base.max))+change;
      if(n<1||n>it.base.max)return;
      quantities.set(selection,n);details();group='#shop-detail ';
    }
    focus(group+'[data-delta="'+change+'"]',group+'[data-delta="'+(-change)+'"]',group+'button:not(:disabled)');
  }
  function trade(action,b){
    const it=current();
    if(!it||panel.dataset.selection!==it.key)return;
    const {kind,type,name}=it,n=Math.max(1,Math.min(quantities.get(it.key)||1,it.base.max));
    const ok=action==='sell'?api.sell(kind,type,n):action==='buy'?api.buy(kind,type,n,Number(b.dataset.price)):api.add(kind,type,n,Number(b.dataset.price));
    if(ok){
      toast(text(action==='sell'?'shopSold':action==='buy'?'shopPurchased':'shopCartAdded',
        {name,count:action==='add'?cart.get(it.key).quantity:n,price:it.base.price*n}));
      if(action!=='add')quantities.delete(it.key);
    }else toast(text('shopUnavailable'));
    draw(true,true);
    // Keep a repeated activation on the same operation or a safe navigation target.
    focus(selection===it.key&&'.buy [data-go="'+action+'"]',action==='add'&&'.buy [data-go=cart]',
      drawer.open?drawer.querySelector('.dismiss'):selectedTile(),'[data-go=reset]','#shop-items');
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||!api.allowed())return;
    if(b.dataset.item){select(b.dataset.item,true);return}
    if(b.dataset.filter){
      weaponFilter=b.dataset.filter;selection=null;draw(false);
      focus('#shop-weapons [aria-pressed=true]');return;
    }
    if(b.dataset.category){
      navigate(b.dataset.category);focus(b);return;
    }
    const action=b.dataset.go;
    switch(action){
      case 'hire':{
        if(category!=='guards'||e.detail>1)break;
        const index=Number(b.dataset.index);
        if(api.hire(index,Number(b.dataset.price))){
          toast(tr('Охранник занял пост № ','Guard on duty at post ')+(index+1));
          draw();focus('[data-category=guards]');
        }else toast(text('shopUnavailable'));
        break;
      }
      case 'equip':case 'detach':{
        const it=current();
        if(!it||panel.dataset.selection!==it.key||it.kind!=='gear')return;
        const ok=api.refit(it.type,action==='detach');
        toast(!ok?text('shopUnavailable'):action==='detach'?tr('Модуль снят','Module removed'):text('gear.installed'));
        draw();focus(drawer.open?drawer.querySelector('.dismiss'):selectedTile());break;
      }
      case 'compare':comparing=!comparing;details();focus('[data-go=compare]');break;
      case 'step':step(b);break;
      case 'hide':hideDrawer();break;
      case 'home':navigate('all');focus(selectedTile());break;
      case 'reset':navigate(category);focus(selectedTile());break;
      case 'sellTab':navigate('sell');focus(selectedTile(),'#shop-tabs [aria-pressed=true]');break;
      case 'cart':navigate('cart');focus($('bag'));break;
      case 'link':
        navigate(b.dataset.dest.split(':')[0],b.dataset.dest);
        focus(drawer.open?drawer.querySelector('.dismiss'):selectedTile());break;
      case 'buy':case 'add':case 'sell':trade(action,b);break;
      case 'pay':{
        const ok=api.checkout(Number(b.dataset.version),Number(b.dataset.shop));
        toast(text(ok?'shopCartPurchased':'shopCartInvalid',{price:Number(b.dataset.total)}));
        draw();focus($('bag'));break;
      }
      case 'remove':cart.remove(b.dataset.cartRemove);draw();focus('[data-cart-confirm]',$('bag'));break;
      case 'empty':cart.clear();draw();focus($('bag'));break;
      case 'reprice':cart.reprice(P,inventory);draw();focus('[data-cart-confirm]',$('bag'));break;
    }
  });
  search.addEventListener('input',()=>{selection=null;draw(false)});
  $('clear').addEventListener('click',()=>{search.value='';selection=null;draw(false);search.focus()});
  sort.addEventListener('change',()=>{selection=null;draw(false)});
  $('can').addEventListener('click',()=>{available=!available;selection=null;draw(false)});
  panel.addEventListener('change',e=>{
    if(e.target.id==='shop-ref'){reference=e.target.value;details();focus($('ref'))}
  });
  function keydown(e){
    if(e.repeat&&(e.key==='Enter'||e.code==='Space')&&e.target.closest?.('.buy button,[data-cart-confirm],[data-go=hire]')){
      e.preventDefault();return;
    }
    if(e.key==='Escape'){
      e.preventDefault();
      if(!e.repeat){if(drawer.open)hideDrawer();else api.close()}
      return;
    }
    if(e.key==='Tab'){
      const scope=drawer.open?drawer:root;
      const controls=[...scope.querySelectorAll('button,input,select,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
      const i=controls.indexOf(document.activeElement);
      if(i<0||e.shiftKey&&i===0||!e.shiftKey&&i===controls.length-1){
        e.preventDefault();(e.shiftKey?controls.at(-1):controls[0])?.focus();
      }
      return;
    }
    if(drawer.open||!ledger.hidden||e.altKey||e.ctrlKey||e.metaKey||e.target.matches?.('input,select'))return;
    if(e.code==='Slash'){e.preventDefault();search.focus();return}
    if(e.target.dataset?.filter&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();
      (e.key==='ArrowRight'?e.target.nextElementSibling:e.target.previousElementSibling)?.focus();return;
    }
    if(!visible.length)return;
    if(['PageUp','PageDown','Home','End'].includes(e.key)){
      e.preventDefault();
      const step=list.clientHeight-$('tools').offsetHeight;
      list.scrollTop=e.key==='Home'?0:e.key==='End'?list.scrollHeight:list.scrollTop+(e.key==='PageUp'?-1:1)*step;
      return;
    }
    if(e.target===list&&['ArrowUp','ArrowDown'].includes(e.key))return;
    if(!e.key.startsWith('Arrow'))return;
    const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const shift={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
    if(shift){
      e.preventDefault();
      const index=Math.max(0,Math.min(visible.length-1,visible.indexOf(current())+shift));
      select(visible[index].key);focus(selectedTile());reveal(selectedTile());
    }
  }
  function show(stock,seconds,reset){
    inventory=stock;
    const left=Math.max(0,Math.ceil(stock.nextRestock-seconds));
    $('restock').textContent=[Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':');
    if(reset||root.lang!==api.language()){
      root.lang=api.language();localize();
    }
    if(reset){
      comparing=false;reference='pistol';quantities.clear();toast();
      navigate('all','weapon:rifle');
    }else draw();
    fitRows();
  }
  function close(){
    hideDrawer();toast();quantities.clear();visible=[];inventory=null;
    grid.replaceChildren();panel.replaceChildren();ledger.replaceChildren();
  }
  return {show,close,keydown};
}
ForestHunter.ui.createShopCatalog=createShopCatalog;
})();

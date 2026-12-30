(()=>{
'use strict';
const ui=globalThis.ForestHunter.ui;
const {readJson,writeJson}=globalThis.ForestHunter.core;
const $=id=>document.getElementById(id);
const fmt=n=>Number(n||0).toLocaleString(prefs.language==='en'?'en-US':'ru-RU');
const climateOptions={
  weatherSeason:['Время года',{spring:'Весна',summer:'Лето',autumn:'Осень',winter:'Зима',random:'Случайный сезон'}],
  weatherType:['Погода',{auto:'Динамическая',clear:'Ясно',cloudy:'Переменная облачность',overcast:'Пасмурно',drizzle:'Морось',
    rain:'Дождь',storm:'Гроза',fog:'Туман',snow:'Снегопад',blizzard:'Метель'}],
  weatherTime:['Время суток',{auto:'Смена дня и ночи',dawn:'Рассвет',morning:'Утро',day:'День',evening:'Вечер',sunset:'Закат',dusk:'Сумерки',night:'Ночь'}],
  weatherPace:['Смена погоды',{slow:'Медленная',normal:'Обычная',fast:'Быстрая'}],
  weatherQuality:['Детализация погоды',{auto:'Как в графике',low:'Низкое',medium:'Среднее',high:'Высокое',ultra:'ULTRA'}]
};
const defaults={weatherSeason:'random',weatherType:'auto',weatherTime:'auto',weatherPace:'normal',weatherQuality:'auto',
  weatherReflections:true,weatherLightning:true,natureVolume:55,fps:false,reduced:false,uiSound:true,effects:true,invulnerable:false,unlimitedArsenal:false,sobolAutoReload:true,stopBoars:false,language:'ru',effectVolume:100,interfaceVolume:55,musicVolume:0,keys:{up:'KeyW',down:'KeyS',left:'KeyA',right:'KeyD',run:'ShiftLeft',jump:'Space',reload:'KeyR'}};
const raw=readJson('forestHunterUi2',{})||{};
const prefs={...defaults,keys:{...defaults.keys}};
const validKey=code=>typeof code==='string'&&/^(Key[A-Z]|ShiftLeft|ShiftRight|Space|ControlLeft|ControlRight|AltLeft|AltRight)$/.test(code);
for(const k of ['weatherReflections','weatherLightning','fps','reduced','uiSound','effects','invulnerable','unlimitedArsenal','sobolAutoReload','stopBoars'])if(typeof raw[k]==='boolean')prefs[k]=raw[k];
for(const k of ['natureVolume','effectVolume','interfaceVolume','musicVolume'])if(Number.isFinite(raw[k]))prefs[k]=Math.max(0,Math.min(100,raw[k]));
for(const [key,[,list]] of Object.entries(climateOptions)){
  if(typeof raw[key]==='string'&&Object.hasOwn(list,raw[key]))prefs[key]=raw[key];
}
function alignWeather(changed){
  const frozen=['snow','blizzard'].includes(prefs.weatherType);
  const wet=['drizzle','rain','storm'].includes(prefs.weatherType);
  if(changed==='weatherSeason'){
    if((frozen&&prefs.weatherSeason!=='winter')||(wet&&['winter','random'].includes(prefs.weatherSeason)))prefs.weatherType='auto';
  }else if(frozen)prefs.weatherSeason='winter';
  else if(wet&&['winter','random'].includes(prefs.weatherSeason))prefs.weatherSeason='summer';
}
alignWeather();
if(raw.language==='en')prefs.language='en';
const assigned=new Set();
for(const k of Object.keys(defaults.keys)){
 const code=raw.keys?.[k];
 if(validKey(code)&&!assigned.has(code)&&!Object.entries(defaults.keys).some(([other,v])=>other!==k&&v===code&&!validKey(raw.keys?.[other]))){prefs.keys[k]=code;assigned.add(code);}
 else assigned.add(prefs.keys[k]);
}
if(new Set(Object.values(prefs.keys)).size!==Object.keys(defaults.keys).length)prefs.keys={...defaults.keys};
const difficulty={easy:'Лёгкая',normal:'Нормальная',hard:'Тяжёлая'};
const keyNames={up:'Вперёд',down:'Назад',left:'Влево',right:'Вправо',run:'Бег',jump:'Прыжок',reload:'Перезарядка'};
const keyText=code=>code.replace(/^Key/,'').replace(/^Digit/,'').replace('ShiftLeft','Shift L').replace('ShiftRight','Shift R').replace('ControlLeft','Ctrl L').replace('ControlRight','Ctrl R').replace('AltLeft','Alt L').replace('AltRight','Alt R').replace('Space','Пробел');
const btn=(label,action,icon='',kind='')=>'<button type="button" class="menu-btn '+kind+'" data-action="'+action+'">'+(icon?ui.icon(icon):'')+'<span>'+label+'</span><span class="arrow">›</span></button>';
const checkbox=(key,label,asSwitch=false)=>'<label class="setting check"><input type="checkbox" '+(asSwitch?'role="switch" ':'')+'data-pref="'+key+'" '+(prefs[key]?'checked':'')+'>'+label+'</label>';
const stat=(label,id)=>'<div class="menu-stat"><span>'+label+'</span><strong id="'+id+'">—</strong></div>';
const text=(id,value)=>{const el=$(id);if(el)el.textContent=value;};
const contacts=[['Сайт','https://dkoles.com/'],['GitHub','https://github.com/zeter1'],['Email','mailto:zeter11@gmail.com'],['Telegram','https://t.me/zeter1'],['Telegram-группа','https://t.me/zeterchat'],['LinkedIn','https://www.linkedin.com/in/zeter/'],['VK','https://vk.ru/zeter1'],['Facebook','https://www.facebook.com/zeter1'],['Instagram','https://www.instagram.com/zeter1992/'],['TenChat','https://tenchat.ru/zeter'],['X','https://x.com/zeter1'],['Threads','https://www.threads.net/@zeter1992'],['Одноклассники','https://ok.ru/zeter1']];
let dialog,body,title,settings,api,returnFocus,view='',captureKey='',toastTimer;
function savePrefs(){writeJson('forestHunterUi2',prefs);applyPrefs();}
function chooseLanguage(value){
  const next=value==='en'?'en':'ru';
  if(next===prefs.language)return;
  prefs.language=next;savePrefs();refreshRecords();
}
function applyPrefs(){
document.body.classList.toggle('ui-reduced',Boolean(prefs.reduced));
document.body.classList.toggle('ui-no-effects',!prefs.effects);
ui.locale.set(prefs.language);
for(const button of $('start-language').querySelectorAll('button')){
  button.setAttribute('aria-pressed',String(button.lang===prefs.language));
}
const selector=document.querySelector('[data-language]');
if(selector)selector.value=prefs.language;
api?.preferencesChanged?.(prefs);
const fps=$('fps-indicator');if(fps)fps.hidden=!prefs.fps;
}
function toast(message){const el=$('menu-toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4200);}
function init(callbacks){
api=callbacks;
dialog=$('menu-dialog');body=$('menu-dialog-body');title=$('menu-dialog-title');settings=$('start-settings');
$('start-language').addEventListener('click',e=>{
  const button=e.target.closest('button');
  if(button)chooseLanguage(button.lang);
});
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',ui.icon(el.dataset.icon)));
dialog.addEventListener('close',()=>{captureKey='';view='';if(settings.parentElement===body)$('settings-storage').append(settings);if(returnFocus?.isConnected&&!returnFocus.closest('[style*="display: none"]'))returnFocus.focus();});
dialog.addEventListener('cancel',e=>{if(captureKey){e.preventDefault();captureKey='';renderControls();}});
document.addEventListener('click',e=>{const target=e.target.closest('[data-action]');if(!target)return;const a=target.dataset.action;if(a==='close'){dialog.close();return;}if(a==='reset'){api.resetSettings();Object.assign(prefs,defaults,{keys:{...defaults.keys}});savePrefs();renderSettings();toast('Настройки сброшены');return;}
if(a==='confirm-reload'){if(view==='restart'){try{sessionStorage.setItem('forestHunterOpenHunt','1');}catch(e){}}dialog.close();location.reload();return;}
if(a==='resume-opera'){dialog.close();$('resume-btn').click();return;}
if(a==='choose-start'){dialog.close();$('start-btn').click();return;}
if(a==='reset-keys'){prefs.keys={...defaults.keys};savePrefs();renderControls();return;}
if(a.startsWith('bind:')){captureKey=a.slice(5);text('capture-status','Нажмите новую клавишу; Esc — отмена');target.focus();return;}
if(['hunt','settings','controls','records','about','contacts','restart','home'].includes(a)){open(a,target);}});
document.addEventListener('change',e=>{
if(e.target.matches('[data-climate]')){
  const key=e.target.dataset.climate;
  if(!Object.hasOwn(climateOptions,key)||!Object.hasOwn(climateOptions[key][1],e.target.value))return;
  prefs[key]=e.target.value;alignWeather(key);syncWeather();savePrefs();
}
if(e.target.matches('[data-pref]')){prefs[e.target.dataset.pref]=e.target.checked;savePrefs();}
if(e.target.matches('[data-language]'))chooseLanguage(e.target.value);
if(e.target.matches('[name="hunt-difficulty"]')){const select=$('start-settings').querySelector('.difficulty-select');select.value=e.target.value;select.dispatchEvent(new Event('change',{bubbles:true}));}
});
document.addEventListener('input',e=>{
if(e.target.matches('.setting input[type=range]'))updateRangeFill(e.target);
if(e.target.matches('[data-volume]')){const k=e.target.dataset.volume;prefs[k]=Number(e.target.value);e.target.closest('label').querySelector('output').textContent=prefs[k]+'%';savePrefs();if(k==='musicVolume')api.resumeAudio?.();}});
document.addEventListener('keydown',e=>{
if(!dialog.open)return;
if(captureKey){
e.preventDefault();e.stopImmediatePropagation();
if(e.code==='Escape'){captureKey='';renderControls();return;}
if(!validKey(e.code)||Object.entries(prefs.keys).some(([k,v])=>k!==captureKey&&v===e.code)){text('capture-status','Недоступная или уже занятая клавиша. Попробуйте другую.');return;}
const assignedKey=captureKey;prefs.keys[assignedKey]=e.code;captureKey='';savePrefs();renderControls();body.querySelector('[data-action="bind:'+assignedKey+'"]')?.focus();return;}
if(view==='about'&&e.key==='Tab'){
  const items=[...dialog.querySelectorAll('button,input,select,summary,[tabindex="0"]')].filter(el=>el.getClientRects().length);
  if(e.shiftKey&&e.target===items[0]){e.preventDefault();items.at(-1)?.focus();}
  else if(!e.shiftKey&&e.target===items.at(-1)){e.preventDefault();items[0]?.focus();}
}
if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();dialog.close();}
},true);
document.addEventListener('click',e=>{if(!prefs.uiSound||!e.target.closest('.menu-btn,.dialog-close,.ucard'))return;api.sound?.();});
applyPrefs();refreshRecords();
}
function isOpera(){
  return /\bOPR\//i.test(navigator.userAgent)||!!navigator.userAgentData?.brands?.some(b=>/^Opera(?: |$)/i.test(b.brand));
}
function showOperaNotice(before){
  if(!isOpera())return;
  const en=prefs.language==='en';
  const address='opera://settings/shortcuts';
  const note=document.createElement('aside');
  note.className='opera-notice';
  note.innerHTML='<strong><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 2v9h7" fill="currentColor"/></svg>'+
    (en?'Opera mouse gestures can close the tab':'Жест мышью в Opera может закрыть вкладку')+'</strong>'+
    '<p>'+(en?'This can happen when you hold RMB and move down, then right. Press <kbd>Alt + P</kbd>, search for “mouse gestures” and turn them off.':
      'Так бывает, если зажать ПКМ и провести мышью вниз, затем вправо. Нажмите <kbd>Alt + P</kbd>, найдите «Жесты мышью» и отключите их.')+'</p>'+
    '<div class="opera-links"><a class="opera-copy" href="'+address+'"><code>'+address+'</code><span>'+
      (en?'Copy link':'Копировать ссылку')+'</span></a>'+
      '<a href="https://help.opera.com/'+(en?'en':'ru')+'/latest/shortcuts/" target="_blank" rel="noopener noreferrer">'+
      (en?'Opera help ↗':'Справка Opera ↗')+'</a></div><div role="status"></div>'+
    '<details><summary>'+(en?'How to turn gestures off':'Как отключить жесты')+'</summary>'+
    '<p>'+(en?'In a regular Opera window, search for “gestures” in settings. Turn off the first switch, “Enable mouse gestures”. If pressing both buttons navigates back, turn off “Enable rocker gestures” too.':
      'В обычном окне Opera введите «жесты» в поиске настроек. Переведите первый переключатель «Включить жесты мышью» влево, как на снимке. Если две кнопки мыши вместе возвращают на предыдущую страницу, выключите и второй.')+'</p>'+
    '<a href="src/assets/opera-gestures.png" target="_blank" rel="noopener noreferrer"><img width="950" height="423" alt="'+
      (en?'Enlarge the Opera settings screenshot. The first switch is off.':'Увеличить снимок настроек Opera. Первый переключатель выключен.')+'"></a></details>';
  const link=note.querySelector('.opera-copy'),status=note.querySelector('[role=status]');
  const details=note.querySelector('details');
  details.addEventListener('toggle',()=>{
    if(!details.open)return;
    // Opera can discard image loads started during beforeunload. The user
    // opens this section after dismissing the browser prompt.
    const image=details.querySelector('img');
    if(!image.hasAttribute('src'))image.src=image.parentElement.href;
    details.scrollIntoView({block:'nearest'});
  });
  // Opera blocks page navigation to internal settings. Copy only on explicit click.
  link.addEventListener('click',async event=>{
    event.preventDefault();
    if(captureKey){captureKey='';text('capture-status','');}
    try{
      await navigator.clipboard.writeText(address);
      status.textContent=en?'Copied. Paste into the address bar of a new tab and press Enter.':
        'Ссылка скопирована. Вставьте её в адресную строку новой вкладки и нажмите Enter.';
    }catch{
      const range=document.createRange(),selection=window.getSelection();
      range.selectNodeContents(link.querySelector('code'));
      selection.removeAllRanges();selection.addRange(range);
      status.textContent=en?'Press Ctrl+C and paste the address into a new tab.':
        'Нажмите Ctrl+C и вставьте адрес в адресную строку новой вкладки.';
    }
  });
  before.before(note);
}
function open(name,trigger){
if(!dialog.open)returnFocus=trigger||document.activeElement;
if(settings.parentElement===body)$('settings-storage').append(settings);
view=name;body.replaceChildren();
const names={hunt:'Новая охота',settings:'Настройки',controls:'Управление',records:'Журнал охот',about:'Об игре и обучение',contacts:'Контакты разработчика',restart:'Начать охоту заново?',home:'Завершить текущую охоту?'};
title.textContent=names[name]||'';
if(name==='opera'){
  const en=prefs.language==='en';
  title.textContent=en?'Hunt paused':'Охота приостановлена';
  body.innerHTML='<p>'+(en?'Opera may have intercepted your mouse input. Turn off mouse gestures before continuing.':
    'Похоже, Opera перехватила движение мыши. Курсор свободен. Отключите жесты и вернитесь к охоте.')+'</p>'+
    btn(en?'Resume hunt':'Продолжить охоту','resume-opera','play','primary');
  showOperaNotice(body.lastElementChild);
}
if(name==='hunt'){
const selected=$('start-settings').querySelector('.difficulty-select').value;
const desc={easy:'Меньше урона и здоровья противников · очки ×0,85',normal:'Сбалансированная охота · очки ×1,00',hard:'Больше противников и выше их урон · очки ×1,25'};
body.innerHTML='<p>Выберите сложность. Она останется неизменной до конца охоты.</p><div class="difficulty-choice">'+Object.keys(difficulty).map(id=>'<label><input type="radio" name="hunt-difficulty" value="'+id+'" '+(selected===id?'checked':'')+'><span><strong>'+difficulty[id]+'</strong><small>'+desc[id]+'</small></span></label>').join('')+'</div>'+btn('Выйти на охоту','choose-start','play','primary');
showOperaNotice(body.lastElementChild);
}
if(name==='settings')renderSettings();
if(name==='controls')renderControls();
if(name==='records')renderRecords();
if(name==='about'){
  ui.fieldGuide(body,Boolean(trigger?.closest('#start-screen')));
}
if(name==='contacts')body.innerHTML='<p>Автор проекта — Дмитрий Колесниченко (zeter1). Связь, обратная связь и исходный код.</p><div class="contact-grid">'+contacts.map(([label,href])=>'<a href="'+href+'" target="_blank" rel="noopener noreferrer">'+label+'</a>').join('')+'</div>';
if(name==='restart'||name==='home')body.innerHTML='<p>Прогресс текущей охоты будет потерян. Сохранённые рекорды и настройки останутся.</p><div class="dialog-actions">'+btn('Отмена','close','','primary')+btn(name==='home'?'В главное меню':'Начать заново','confirm-reload',name==='home'?'home':'restart','danger')+'</div>';
if(!dialog.open)dialog.showModal();
dialog.scrollTop=0;
if(name==='about'){dialog.querySelector('.dialog-close').focus();return;}
const first=body.querySelector('input:checked,button,input,select,a,summary');(name==='restart'||name==='home'?body.querySelector('[data-action="close"]'):first||dialog.querySelector('.dialog-close'))?.focus();
}
function updateRangeFill(input){
  const min=Number(input.min),max=Number(input.max);
  input.style.setProperty('--range-fill',(input.valueAsNumber-min)*100/(max-min)+'%');
}
function syncWeather(){
  for(const select of body.querySelectorAll('[data-climate]')){
    const name=select.dataset.climate;
    select.value=prefs[name];
    select.disabled=name==='weatherPace'&&prefs.weatherType!=='auto';
  }
}
function weatherSettings(){
  const fields=Object.entries(climateOptions).map(([name,[label,items]])=>
    '<label class="setting">'+label+'<select data-climate="'+name+'">'+
    Object.entries(items).map(([value,text])=>'<option value="'+value+'">'+text+'</option>').join('')+'</select></label>');
  fields.push('<label class="setting"><span>Звуки природы <output class="setting-value">'+prefs.natureVolume+
    '%</output></span><input type="range" min="0" max="100" step="5" value="'+prefs.natureVolume+'" data-volume="natureVolume"></label>',
    checkbox('weatherReflections','Отражения в лужах',true),checkbox('weatherLightning','Вспышки молний',true));
  return '<fieldset class="weather-settings"><legend>Погода и окружение</legend><div>'+fields.join('')+'</div></fieldset>';
}
function renderSettings(){
if(settings.parentElement===body)$('settings-storage').append(settings);
body.innerHTML='<p>Изменения применяются сразу и сохраняются в браузере.</p>';
body.insertAdjacentHTML('beforeend','<fieldset class="hunt-assistance"><legend>Помощь в охоте</legend>'+
 checkbox('invulnerable','Бессмертие (кроме утопления)')+
 checkbox('stopBoars','Остановить кабанов')+
 checkbox('unlimitedArsenal','Всё оружие с бесконечными патронами')+
 checkbox('sobolAutoReload','Автоперезарядка пистолета при ∞',true)+'</fieldset>');
body.append(settings);
body.insertAdjacentHTML('beforeend',weatherSettings());
syncWeather();
body.insertAdjacentHTML('beforeend','<label class="setting">Язык игры<select data-language><option value="ru" '+(prefs.language==='ru'?'selected':'')+'>Русский</option><option value="en" '+(prefs.language==='en'?'selected':'')+'>English</option></select></label>'+Object.entries({effectVolume:'Громкость эффектов',interfaceVolume:'Громкость интерфейса',musicVolume:'Фоновая музыка'}).map(([k,label])=>'<label class="setting">'+label+' <output class="setting-value">'+prefs[k]+'%</output><input type="range" min="0" max="100" step="5" value="'+prefs[k]+'" data-volume="'+k+'"></label>').join(''));
body.querySelectorAll('.setting input[type=range]').forEach(updateRangeFill);
settings.querySelector('.difficulty-select').disabled=api.isStarted();
const note=$('difficulty-note');note.hidden=!api.isStarted();
body.insertAdjacentHTML('beforeend',Object.entries({fps:'Показывать FPS',reduced:'Уменьшить анимации',uiSound:'Звуки интерфейса',effects:'Дополнительные визуальные эффекты'}).map(([k,label])=>checkbox(k,label)).join('')+'<div class="dialog-actions"><button type="button" class="menu-btn fullscreen-btn">Полный экран</button>'+btn('По умолчанию','reset')+btn('Готово','close','','primary')+'</div>');
body.querySelector('.fullscreen-btn').addEventListener('click',api.fullscreen);
api.updateFullscreen();
}
function renderControls(){
body.innerHTML='<p>Нажмите на клавишу, чтобы назначить новую. Стрелки остаются дополнительным управлением.</p><div id="capture-status" role="status"></div>'+Object.entries(keyNames).map(([k,label])=>'<div class="control-row"><span>'+label+'</span><button type="button" class="menu-btn" style="width:auto;min-width:110px" data-action="bind:'+k+'">'+keyText(prefs.keys[k])+'</button></div>').join('')+[['Стрельба','ЛКМ'],['Прицеливание','Удерживать ПКМ'],['Смена оружия','1–9, 0 / колесо'],['Меч · быстрый удар','ЛКМ'],['Меч · тяжёлый удар','ПКМ'],['Дверь / торговля',keyAction('KeyE')?'F4':'E'],['Купленный GPS','Колесо'],['GPS · карта / компас','ЛКМ'],['GPS · сменить цель','ПКМ'],['Пауза','Esc'],['Продолжить охоту','Esc / Enter'],['Выбор улучшения','1–3 / Enter']].map(([k,v])=>'<div class="control-row"><span>'+k+'</span><kbd>'+v+'</kbd></div>').join('')+btn('Сбросить клавиши','reset-keys');
showOperaNotice(body.firstElementChild);
}
function history(){const h=readJson('forestHunterHistoryV2',[]);return Array.isArray(h)?h.filter(x=>x&&Number.isFinite(x.score)).slice(0,10):[];}
function records(){const r=readJson('forestHunterDifficultyRecordsV2',{});return r&&typeof r==='object'?r:{};}
function saveRun(run,retry=null){
  const bestKey='forestHunterBest',difficultyKey='forestHunterDifficultyRecordsV2',historyKey='forestHunterHistoryV2';
  // A retry must not append the same hunt twice or overwrite a better score saved meanwhile.
  const failed=[],pending=key=>!retry||retry.failed.includes(key);
  let {best=null,newRecord=false,newDifficultyRecord=false}=retry||{};
  if(pending(bestKey)){
    const old=readJson(bestKey,{score:0,kills:0,level:1},null);
    if(!Number.isFinite(old?.score))failed.push(bestKey);
    else{
      best=old;
      if(run.score>old.score){
        const {score,kills,level}=run;
        const next={score,kills,level};
        if(writeJson(bestKey,next)){best=next;newRecord=true;}
        else failed.push(bestKey);
      }
    }
  }
  if(pending(difficultyKey)){
    const previous=readJson(difficultyKey,{},null);
    if(!previous||typeof previous!=='object'||Array.isArray(previous))failed.push(difficultyKey);
    else{
      const old=previous[run.difficulty];
      if(old!=null&&!Number.isFinite(old.score))failed.push(difficultyKey);
      else if(!old||run.score>old.score){
        previous[run.difficulty]=run;
        if(writeJson(difficultyKey,previous))newDifficultyRecord=run.score>(old?.score||0);
        else failed.push(difficultyKey);
      }
    }
  }
  if(pending(historyKey)){
    const entries=readJson(historyKey,[],null);
    if(!Array.isArray(entries)||!writeJson(historyKey,[run,...entries.filter(x=>Number.isFinite(x?.score)).slice(0,9)]))failed.push(historyKey);
  }
  return {best,newRecord,newDifficultyRecord,failed};
}
function refreshRecords(){
const best=readJson('forestHunterBest',null)||{};
text('start-record',best.score>0?fmt(best.score):'—');
const empty=$('best-empty');if(empty)empty.hidden=best.score>0;
text('best-kills',best.score>0?fmt(best.kills):'—');text('best-level',best.score>0?fmt(best.level):'—');
}
function renderRecords(){const r=records(),h=history();body.innerHTML='<p>Локальные рекорды по сложности</p>'+Object.entries(difficulty).map(([k,label])=>'<div class="control-row"><span>'+label+'</span><strong>'+ (r[k]?fmt(r[k].score):'—')+'</strong></div>').join('')+'<h3>Последние охоты</h3>';
if(!h.length){body.insertAdjacentHTML('beforeend','<p>Пока нет завершённых охот.</p>');return;}
h.forEach(run=>{const row=document.createElement('div');row.className='control-row';const l=document.createElement('span');l.textContent=(difficulty[run.difficulty]||'—')+' · '+fmt(run.kills)+' кабанов';const score=document.createElement('strong');score.textContent=fmt(run.score);const time=document.createElement('small');time.textContent=' · '+duration(run.seconds||0);l.append(time);row.append(l,score);body.append(row);});}
function pauseStats(p,diff,elapsed,contracts){text('pause-score',fmt(p.score));text('pause-kills',fmt(p.kills));text('pause-level',p.level);text('pause-hp',Math.ceil(p.hp)+' / '+p.maxHp);text('pause-difficulty',difficulty[diff]);text('pause-time',duration(elapsed));text('pause-contracts',contracts);}
function duration(s){return String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');}
function focus(id){requestAnimationFrame(()=>$(id)?.focus({preventScroll:true}));}
function keyAction(code){const entry=Object.entries(prefs.keys).find(([,v])=>v===code);return entry?.[0]||null;}
ui.menu={init,open,isOpera,toast,refreshRecords,saveRun,pauseStats,duration,focus,keyAction,keyText,prefs,dialogOpen:()=>Boolean(dialog?.open),close:()=>dialog?.open&&dialog.close()};
})();

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const load=p=>readFileSync(p,'utf8');
const storage=new Map([['forestHunterBest',{score:500,kills:5,level:2}],['forestHunterUi2',{weatherTime:'invalid',weatherType:'blizzard',weatherSeason:'summer',natureVolume:-10,effectVolume:200,language:'en',liveBackground:false,keys:{up:42,down:'Digit9'}}]]);
let blockedKey=null,unreadableKey=null;
const localStorage={
  getItem(key){
    if(key===unreadableKey)throw new Error('test read failure');
    return storage.has(key)?JSON.stringify(storage.get(key)):null;
  },
  setItem(key,value){
    if(key===blockedKey)throw new Error('test write failure');
    storage.set(key,JSON.parse(value));
  }
};
const context=vm.createContext({console,localStorage,ForestHunter:{ui:{}}});
for (const path of ['src/core/storage.js','src/game/progression.js', 'src/game/mastery.js', 'src/ui/menu-icons.js', 'src/ui/mastery.js', 'src/ui/menu-locale.js', 'src/ui/menu-controller.js']) {
  const sourceUrl = new URL('../' + path, import.meta.url);
  vm.runInContext(load(sourceUrl), context, {filename: sourceUrl.href});
}
const {ui,game}=context.ForestHunter;
const catalog=Object.keys(game.mastery.roles).map(id=>ui.mastery.cards[id]);
assert.equal(catalog.length,18);
const icons=catalog.map(row=>ui.icon(row[0],true));
assert.equal(new Set(icons).size,18);
assert.ok(icons.every(s=>s.includes('aria-hidden="true"')&&s.includes('class="perk-icon"')));
assert.equal(ui.locale.translate('Настройки'),'Settings');
assert.equal(ui.locale.translate('Язык игры'),'Game language');
for(const id of [...Object.keys(game.mastery.roles),...game.mastery.rare,...game.mastery.bonuses]){
  const [,ru,en]=ui.mastery.cards[id];
  assert.equal(ru.length,Object.hasOwn(game.mastery.roles,id)?6:3,id);
  assert.equal(en.length,ru.length,id);
  assert.ok([...ru,...en].every(v=>v.trim().length),id);
  assert.doesNotMatch(en.join(' '),/[А-Яа-яЁё]/u,id);
}
assert.equal(ui.locale.translate('Уровень 7 · выберите одно улучшение'),'Level 7 · choose one upgrade');
assert.equal(ui.menu.prefs.effectVolume,100);assert.equal(ui.menu.keyAction('KeyW'),'up');assert.equal(ui.menu.keyAction('KeyS'),'down');
assert.equal(ui.menu.prefs.language,'en');
assert.equal(ui.menu.prefs.stopBoars,false);
assert.equal(ui.menu.prefs.natureVolume,0);
assert.equal(ui.menu.prefs.weatherTime,'auto');
for(const legacy of [{},{fps:true,musicVolume:45,keys:{up:'KeyW'}}]){
  const sandbox=vm.createContext({ForestHunter:{ui:{},core:{readJson:()=>legacy,writeJson:()=>true}}});
  vm.runInContext(load(new URL('../src/ui/menu-controller.js',import.meta.url)),sandbox);
  const p=sandbox.ForestHunter.ui.menu.prefs;
  assert.deepEqual([p.weatherSeason,p.weatherType,p.weatherTime,p.weatherPace,p.weatherQuality,p.natureVolume,p.weatherReflections,p.weatherLightning],
    ['random','auto','auto','normal','auto',55,true,true]);
  assert.equal(p.fps,legacy.fps??false);
}
assert.equal(ui.menu.prefs.weatherSeason,'winter');
assert.equal(ui.menu.prefs.weatherType,'blizzard');
assert.equal(ui.menu.prefs.weatherLightning,true);
assert.equal(ui.locale.translate('Погода и окружение'),'Weather and environment');
assert.ok(!('liveBackground' in ui.menu.prefs),'obsolete background toggle ignored');
assert.equal(ui.menu.prefs.sobolAutoReload,true);
assert.equal(ui.locale.translate('Автоперезарядка пистолета при ∞'),'Auto-reload pistol with unlimited ammo');
assert.equal(ui.locale.translate('Остановить кабанов'),'Stop boars');
const run=(score,difficulty='normal')=>({score,difficulty,kills:2,level:3,seconds:30,contracts:1});
assert.equal(ui.menu.saveRun(run(600)).newRecord,true);
assert.equal(ui.menu.saveRun(run(100)).newDifficultyRecord,false);
assert.equal(ui.menu.saveRun(run(200,'hard')).newDifficultyRecord,true);
for(let i=0;i<15;i++)ui.menu.saveRun(run(i));
assert.equal(storage.get('forestHunterHistoryV2').length,10);
assert.equal(storage.get('forestHunterDifficultyRecordsV2').normal.score,600);
assert.equal(storage.get('forestHunterDifficultyRecordsV2').hard.score,200);
assert.equal(storage.get('forestHunterBest').score,600);
// Partial failures must be retryable without duplicating history or clobbering later scores.
for(const read of [true,false])for(const blocked of ['forestHunterBest','forestHunterHistoryV2','forestHunterDifficultyRecordsV2']){
  const current=run(storage.get('forestHunterBest').score+1);
  if(read)unreadableKey=blocked;else blockedKey=blocked;
  const original=structuredClone(storage.get(blocked));
  const result=ui.menu.saveRun(current);
  blockedKey=unreadableKey=null;
  assert.deepEqual(storage.get(blocked),original);
  assert.deepEqual([...result.failed],[blocked]);
  assert.equal(result.newRecord,blocked!=='forestHunterBest');
  const retry=ui.menu.saveRun(current,result);
  assert.equal(retry.failed.length,0);
  assert.equal(storage.get('forestHunterBest').score,current.score);
  assert.equal(storage.get('forestHunterDifficultyRecordsV2').normal.score,current.score);
  assert.equal(storage.get('forestHunterHistoryV2').filter(x=>x.score===current.score).length,1);
}
const difficultyKey='forestHunterDifficultyRecordsV2';
const byLevel=storage.get(difficultyKey);
storage.set(difficultyKey,{...byLevel,normal:{}});
const pendingRun=run(782);
const partial=ui.menu.saveRun(pendingRun);
assert.deepEqual([...partial.failed],[difficultyKey]);
assert.deepEqual(storage.get(difficultyKey).normal,{});
storage.set(difficultyKey,{...byLevel,normal:run(900)});
assert.equal(ui.menu.saveRun(pendingRun,partial).failed.length,0);
assert.equal(storage.get(difficultyKey).normal.score,900);
assert.equal(storage.get('forestHunterHistoryV2').filter(x=>x.score===782).length,1);
const html=load('index.html');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
assert.equal((html.match(/class="difficulty-select"/g)||[]).length,1);
assert.ok(html.includes('src/styles/menu.css'));
assert.ok(html.includes('<dialog id="menu-dialog"'));
assert.ok(!load('src/game/runtime.js').includes('getBoarCap()'));
console.log('Forest Hunter menu contracts passed: 18 icons, locale, preference normalization, history cap, difficulty records, unique IDs and shared settings.');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const load=p=>readFileSync(p,'utf8');
const storage=new Map([['forestHunterBest',{score:500,kills:5,level:2}],['forestHunterUi2',{effectVolume:200,language:'en',liveBackground:false,keys:{up:42,down:'Digit9'}}]]);
const context=vm.createContext({console,ForestHunter:{ui:{},core:{readJson:(k,f)=>storage.has(k)?structuredClone(storage.get(k)):f,writeJson:(k,v)=>(storage.set(k,structuredClone(v)),true)}}});
for (const path of ['src/game/progression.js', 'src/ui/menu-icons.js', 'src/ui/menu-locale.js', 'src/ui/menu-controller.js']) {
  const sourceUrl = new URL('../' + path, import.meta.url);
  vm.runInContext(load(sourceUrl), context, {filename: sourceUrl.href});
}
const {ui,game}=context.ForestHunter;
const catalog=Object.values(game.createUpgradeCatalog({getPlayer:()=>({}),getConfig:()=>({})})).flat();
assert.equal(catalog.length,18);
const icons=catalog.map(up=>ui.icon(up.id,true));
assert.equal(new Set(icons).size,18);
assert.ok(icons.every(s=>s.includes('aria-hidden="true"')&&s.includes('class="perk-icon"')));
assert.equal(ui.locale.translate('Настройки'),'Settings');
assert.equal(ui.locale.translate('Язык игры'),'Game language');
for(const up of catalog){
  const name=up.name.replace(/^[^А-Яа-яЁёA-Za-z]+/u,'');
  assert.doesNotMatch(ui.locale.translate(name),/[А-Яа-яЁё]/u,up.id+' name');
  assert.doesNotMatch(ui.locale.translate(up.desc.replace('каждый kill','каждое убийство')),/[А-Яа-яЁё]/u,up.id+' description');
}
assert.equal(ui.locale.translate('Уровень 7 · выберите одно улучшение'),'Level 7 · choose one upgrade');
assert.equal(ui.menu.prefs.effectVolume,100);assert.equal(ui.menu.keyAction('KeyW'),'up');assert.equal(ui.menu.keyAction('KeyS'),'down');
assert.equal(ui.menu.prefs.language,'en');
assert.equal(ui.menu.prefs.stopBoars,false);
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
assert.equal(storage.get('forestHunterBest').score,500);
const html=load('index.html');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
assert.equal((html.match(/class="difficulty-select"/g)||[]).length,1);
assert.ok(html.includes('src/styles/menu.css'));
assert.ok(html.includes('<dialog id="menu-dialog"'));
assert.ok(!load('src/game/runtime.js').includes('getBoarCap()'));
console.log('Forest Hunter menu contracts passed: 18 icons, locale, preference normalization, history cap, difficulty records, unique IDs and shared settings.');

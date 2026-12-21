import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const runtime=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8');
const locale=readFileSync(new URL('../src/ui/game-locale.js',import.meta.url),'utf8');
const markup=html.match(/<div id="shop-guide"[^\n]*<\/div>/)[0];
const styles=html.split(/\r?\n/).filter(x=>x.startsWith('#shop-guide')||(x.startsWith('@media')&&x.includes('#shop-guide'))).join('\n');
const fn=runtime.slice(runtime.indexOf('function updateShopGuide(){'),runtime.indexOf('function updateShopkeepers('));
const strings=Object.fromEntries([...locale.matchAll(/"(shopGuide\w+)":(\["[^"\n]*","[^"\n]*"\])/g)].map(m=>[m[1],JSON.parse(m[2])]));
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();
 await page.setContent('<style>body{margin:0}'+styles+'</style>'+markup+'<div id="shop-interact" style="position:absolute"></div>');
 await page.evaluate(({fn,strings})=>{
   window.guideState={lang:'ru',key:'KeyE',visible:true};
   const menu={prefs:{get language(){return guideState.lang}}};
   const shopInteractKey=()=>guideState.key;
   const gameText=k=>strings[k][guideState.lang==='ru'?0:1];
   const shopGuide={isVisible:()=>guideState.visible},shops=[],gameStarted=true,gamePaused=false,gameOver=false,insideShop=()=>true;
   window.refreshGuide=eval('('+fn+')');
 },{fn,strings});
 for(const [lang,key,expected] of [
 ['ru','KeyE','У торговца: подойдите к стойке и нажмите E / У.'],
 ['ru','F4','У торговца: подойдите к стойке и нажмите F4.'],
 ['en','KeyE','At the counter: approach the merchant and press E / У.'],
 ['en','F4','At the counter: approach the merchant and press F4.']
 ]) {
  for(const size of [{width:1920,height:1080},{width:1280,height:720},{width:960,height:540},{width:480,height:480}]){
   await page.setViewportSize(size);
   const result=await page.evaluate(({lang,key})=>{Object.assign(guideState,{lang,key});refreshGuide();const g=document.querySelector('#shop-guide'),r=g.getBoundingClientRect();return {text:g.lastElementChild.textContent,count:g.children.length,overflow:g.scrollWidth>g.clientWidth,top:r.top,bottom:r.bottom,center:(r.top+r.bottom)/2,lines:[...g.children].map(e=>{const range=document.createRange();range.selectNodeContents(e);return range.getClientRects().length;})}},{lang,key});
   assert.equal(result.count,4);
   assert.equal(result.text,expected);
   assert.ok(!result.overflow&&result.top>=0&&result.bottom<=size.height,JSON.stringify(result));
   if(size.width>=850)assert.ok(result.lines.every(n=>n===1),JSON.stringify(result));
  }
 }
 await page.evaluate(()=>{guideState.visible=false;refreshGuide()});
 assert.ok(await page.locator('#shop-guide').isHidden());
 console.log('PASS: RU/EN, E/У/F4, 16 viewport/language/key combinations, hide state (isolated real DOM)');
}finally{await browser.close();}

import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio']});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
try{
 const context=await browser.newContext({viewport:{width:1000,height:650}});
 await installSafePointerLock(context,true);
 // Observe actual Web Audio calls, without replacing the audio implementation.
 await context.addInitScript(()=>{
   const starts=[],contexts=new Set(),original=OscillatorNode.prototype.start;
   OscillatorNode.prototype.start=function(...args){
     const result=Reflect.apply(original,this,args);
     contexts.add(this.context);starts.push({type:this.type,state:this.context.state});return result;
   };
   window.__audioQA=()=>({starts:[...starts],contexts:[...contexts].map(c=>c.state)});
 });
 const page=await context.newPage(),errors=[];observePage(page,errors);
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();
 await page.getByRole('button',{name:'Выйти на охоту'}).click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 const before=await page.evaluate(()=>({ammo:Number(document.querySelector('#cur-ammo').textContent),audio:window.__audioQA()}));
 await page.mouse.down({button:'right'});await page.mouse.click(500,325);await page.mouse.up({button:'right'});
 await page.waitForFunction(({ammo,n})=>Number(document.querySelector('#cur-ammo').textContent)<ammo&&window.__audioQA().starts.slice(n).filter(s=>s.type==='triangle').length>=3&&window.__audioQA().contexts.includes('running'),{ammo:before.ammo,n:before.audio.starts.length});
 const after=await page.evaluate(()=>({ammo:Number(document.querySelector('#cur-ammo').textContent),audio:window.__audioQA()}));
 assert.deepEqual(errors,[]);
 const result={browser:browser.version(),pointerLock:'simulated',audibleOutput:'muted, not assessed',before,after};
 writeFileSync(join(out,'audio-result.json'),JSON.stringify(result,null,2));
 console.log('Web Audio oscillator and running context PASS',JSON.stringify(result));
}catch(error){await captureBrowserFailure(browser,'audio');throw error;}
finally{await browser.close();}

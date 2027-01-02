import { mkdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import coast from './coast-browser.cjs';
import hipFire from './hip-fire.cjs';
import sword from './sword.cjs';
import world from './expanded-world.cjs';
import regressions from './hunt-regressions.cjs';
import guards from './shop-guards.cjs';
import shopHunt from './shop-hunt.cjs';
import alpha from './guard-alpha.cjs';
import stashes from './stashes-browser.cjs';

export async function runField(helpers,base){
  mkdirSync(base,{recursive:true});
  for(const [name,scenario] of Object.entries({regressions,hipFire,sword,world,shopHunt,guards,stashes,alpha,coast:null})){
    const out=mkdtempSync(join(base,name+'-'));
    console.log('Checking',name,out);
    await coast(helpers,{out,scenario});
    console.log('PASS',name);
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {chromium}=await import('playwright');
  await runField({
    launchBrowser:(_,options)=>chromium.launch({...options,args:[...options.args,'--enable-unsafe-swiftshader']}),
    getContextOptionsWithHeaders:options=>options
  },resolve(process.env.QA_OUTPUT||'qa-output/browser'));
}

// Usage: node tests/offline-browser.mjs qa-output/ucoz/r<revision>-<id>
// Only the manifest-listed game files are served on an ephemeral loopback port.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {installSafePointerLock} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=process.argv[2]||process.env.FOREST_PACKAGE;
const {id,hashes}=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
const original=new Map();
for(const [file,hash] of Object.entries(hashes)){
  assert.match(file,/^(?:index\.html|fh-sw\.js|v[a-f0-9]{12}\/[\w.-]+)$/);
  const bytes=readFileSync(join(dir,'site',file));
  assert.equal(sha(bytes),hash);
  original.set(file,bytes);
}
// A second release with a different address and content, entirely in memory.
const next=sha('test'+id).slice(0,12),upgrade=new Map();
for(const [file,data] of original){
  if(file==='fh-sw.js')continue;
  const bytes=/\.(js|css|html)$/.test(file)?Buffer.from(data.toString().replaceAll(id,next)+'\n'):data;
  upgrade.set(file.replace(id,next),bytes);
}
const listing=Object.fromEntries([...upgrade].map(([key,data])=>[key,sha(data)]));
const worker=original.get('fh-sw.js').toString().replace(
  /^const BUILD=.*$/m,"const BUILD='"+next+"', FILES="+JSON.stringify(listing)+";");
upgrade.set('fh-sw.js',Buffer.from(worker));
const prefix='/Games/ForestHunter/',types={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',webp:'image/webp'};
for(const file of original.keys())assert.ok(types[file.split('.').at(-1)],'Missing test MIME type for '+file);
let release=original,broken=false,blocked=false,requests=[];
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  const file=path.startsWith(prefix)?path.slice(prefix.length)||'index.html':'';
  if(path==='/outside'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<title>QA</title>');return;}
  requests.push(file);
  if(blocked||!release.has(file)){res.writeHead(blocked?503:404);res.end();return;}
  res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)],'Cache-Control':file==='fh-sw.js'||file==='index.html'?'no-store':'public,max-age=3600'});
  res.end(broken&&file.endsWith('/game.js')?'<html>interrupted update</html>':release.get(file));
});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,
  chromiumSandbox:true,args:process.env.FOREST_GPU_HARDWARE==='1'?['--use-angle=d3d11','--disable-software-rasterizer']:['--enable-unsafe-swiftshader']});
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const scope='http://127.0.0.1:'+server.address().port+prefix;
  const ctx=await browser.newContext({viewport:{width:1000,height:650}});
  await installSafePointerLock(ctx,true);
  const errors=[];
  const open=async(expected,query='')=>{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    const r=await p.goto(scope+'index.html'+query);
    assert.equal(r.status(),200);
    await p.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
    assert.equal(await p.locator('meta[name="game-version"]').getAttribute('data-build'),expected);
    if(blocked)assert.ok(r.fromServiceWorker());
    return p;
  };
  const page=await open(id);
  await page.evaluate(async()=>{
    const signal=AbortSignal.timeout(30000);
    await Promise.race([navigator.serviceWorker.ready,
      new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))]);
  });
  const cacheKey='forest-hunter:offline:'+scope;
  const count=await page.evaluate(async key=>{
    await caches.open('forest-hunter-other-app');
    localStorage.setItem('test-preserved','yes');
    return (await (await caches.open(key)).keys()).length;
  },cacheKey+':'+id);
  assert.equal(count,original.size-1);
  console.log('Initial snapshot',id,count);
  await page.close();
  blocked=true;requests=[];
  await ctx.setOffline(true);
  const hunt=await open(id,'?perf=1');
  // Opening the guide also loads the emblem used by the heading pseudo-element.
  await hunt.locator('#start-screen [data-action=about]').click();
  await hunt.locator('.forest-guide').waitFor({state:'visible'});
  const emblem=await hunt.locator('#menu-dialog-title').evaluate(async el=>{
    const src=getComputedStyle(el,'::before').backgroundImage.match(/^url\("([^"]+)"\)$/)?.[1];
    if(!src)throw Error('Missing guide emblem');
    const image=new Image();
    image.src=src;
    await image.decode();
    return image.src;
  });
  assert.equal(emblem,scope+'v'+id+'/forest-mark.svg');
  await hunt.keyboard.press('Escape');
  await hunt.locator('#hunt-btn').click();
  await hunt.getByRole('button',{name:'Выйти на охоту'}).click();
  await hunt.waitForFunction(()=>!!document.pointerLockElement);
  assert.deepEqual(requests.filter(f=>f!=='fh-sw.js'),[]);
  console.log('Offline launch and hunt passed');
  blocked=false;
  await ctx.setOffline(false);
  const tab=await open(id);
  const advance=async p=>p.evaluate(async()=>{
    const reg=await navigator.serviceWorker.ready;
    const finished=new Promise(resolve=>{
      reg.addEventListener('updatefound',()=>{
        const w=reg.installing;
        w.addEventListener('statechange',()=>{
          if(['redundant','installed'].includes(w.state))resolve(w.state);
        });
      },{once:true});
    });
    if(document.hidden)throw Error('Update fixture must be visible');
    const now=Date.now;
    try{
      window.__advanceMs=(window.__advanceMs||0)+16*60*1000;
      Date.now=()=>now()+window.__advanceMs;
      window.dispatchEvent(new Event('online'));
    }finally{Date.now=now;}
    const abort=AbortSignal.timeout(30000);
    return Promise.race([finished,new Promise((_,reject)=>abort.addEventListener('abort',()=>reject(abort.reason)))]);
  });
  release=upgrade;broken=true;
  assert.equal(await advance(tab),'redundant');
  assert.equal(await tab.evaluate(key=>caches.has(key),cacheKey+':'+next),false);
  assert.ok(requests.includes('v'+next+'/game.js'));
  blocked=true;
  const retained=await open(id);
  await retained.close();
  console.log('Rejected damaged HTTP 200 response and retained offline A');
  blocked=false;broken=false;await tab.bringToFront();
  assert.equal(await advance(tab),'installed');
  assert.ok(await hunt.evaluate(()=>!!document.pointerLockElement));
  assert.equal(await tab.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting),true);
  await tab.close();
  assert.ok(await hunt.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting));
  // Observe activation from a page outside the worker scope.
  const observer=await ctx.newPage();
  await observer.goto(new URL('/outside',scope).href);
  await hunt.close();
  await observer.evaluate(async scope=>{
    const reg=await navigator.serviceWorker.getRegistration(scope);
    const worker=reg.waiting||reg.active;
    if(worker.state!=='activated')await new Promise((resolve,reject)=>{
      const signal=AbortSignal.timeout(30000);
      signal.addEventListener('abort',()=>reject(signal.reason));
      worker.addEventListener('statechange',()=>{if(worker.state==='activated')resolve();});
    });
  },scope);
  blocked=true;requests=[];
  await ctx.setOffline(true);
  const updated=await open(next,'?v='+id);
  assert.deepEqual(requests.filter(f=>f!=='fh-sw.js'),[]);
  assert.deepEqual(await updated.evaluate(async()=>[localStorage.getItem('test-preserved'),(await caches.keys()).sort()]),
    ['yes',['forest-hunter-other-app',cacheKey+':'+next].sort()]);
  assert.deepEqual(errors,[]);
  console.log('Automatic activation after both tabs close, offline B, scoped cleanup and storage PASS');
}finally{
  await browser.close();server.close();
}

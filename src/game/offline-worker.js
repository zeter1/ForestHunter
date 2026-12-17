// BUILD and FILES are generated from the packaged bytes by build-ucoz.cjs.
const scope=self.registration.scope;
const prefix='forest-hunter:offline:'+scope+':';
const name=prefix+BUILD;
const entry=new URL('index.html',scope).href;
const urls=new Map(Object.entries(FILES).map(([file,hash])=>[new URL(file,scope).href,hash]));
async function install(){
  if(new URL(scope).pathname==='/'||new URL('fh-sw.js',scope).href!==self.location.href)
    throw Error('Unexpected game scope');
  // A rollback may target the still-active build while another waits.
  // Never remove that working snapshot on a failed reinstall.
  const existed=await caches.has(name);
  const cache=await caches.open(name);
  const items=urls.entries();
  async function copy(){
    for(const [url,hash] of items){
      const response=await fetch(url,{credentials:'omit',mode:'same-origin',redirect:'error',
        cache:'no-cache'});
      if(response.status!==200||response.url!==url)throw Error('Missing game file');
      const digest=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
      const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      if(actual!==hash)throw Error('Unexpected game file');
      await cache.put(url,response);
    }
  }
  const copies=await Promise.allSettled(Array.from({length:4},copy));
  const error=copies.find(result=>result.status==='rejected');
  if(error){
    if(!existed)await caches.delete(name);
    throw error.reason;
  }
}
// Leave the current worker in charge until its last tab closes. No
// skipWaiting or clients.claim: live games keep their own complete build.
self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key!==name&&key.startsWith(prefix)&&/^[a-f0-9]{12}$/.test(key.slice(prefix.length)))
      await caches.delete(key);
  }
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.headers.has('range')||request.headers.has('authorization'))return;
  const url=new URL(request.url);
  let key=url.href;
  if(request.mode==='navigate'){
    if(url.origin+url.pathname!==entry&&url.origin+url.pathname!==scope)return;
    for(const [param,value] of url.searchParams){
      if(param==='perf'&&value==='1')continue;
      if(param==='v'&&/^[a-f0-9]{12}$/.test(value))continue;
      return;
    }
    key=entry;
  }else if(!urls.has(key)||key===entry)return;
  event.respondWith(caches.match(key,{cacheName:name}).then(
    hit=>hit||fetch(request),()=>fetch(request)));
});

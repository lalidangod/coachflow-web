const CACHE='coachflow-web-24-v1';
const ASSETS=['./','./index.html','./styles.css?v=24','./app.js?v=24','./model.js?v=24','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('coachflow-web-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(self.registration.scope))return;
if(r.mode==='navigate'){event.respondWith(fetch(r,{cache:'no-cache'}).then(response=>{if(!response.ok)throw Error('offline');return response}).catch(()=>caches.match('./index.html')));return}
event.respondWith(caches.match(r).then(hit=>hit||fetch(r)));});

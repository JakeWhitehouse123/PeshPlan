const cache='peshplan-v21-life-r30';
const shell=['./','./index.html','./life-sync.js?v=1','./life-finance.js?v=27','./life-nutrition.js?v=24','./life-assistant.js?v=21','./life-reminders.js?v=2','./life-hub.js?v=1','./manifest.json','./cat-icon-192.webp','./cat-icon-512.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==cache&&k.startsWith('peshplan-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url),scope=new URL(self.registration.scope);if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;if(e.request.mode==='navigate'){const isHome=u.pathname===scope.pathname||u.pathname===scope.pathname+'index.html';if(!isHome){e.respondWith(fetch(e.request).catch(()=>new Response('Connect to the internet to open this page.',{status:503,headers:{'Content-Type':'text/plain'}})));return}e.respondWith(fetch(e.request).then(async r=>{if(r.ok){const c=await caches.open(cache);await c.put('./index.html',r.clone())}return r}).catch(async()=>await caches.match('./index.html')||new Response('PeshPlan is not cached yet.',{status:503})));return}e.respondWith(caches.match(e.request).then(async r=>{if(r)return r;const response=await fetch(e.request);if(response.ok&&u.pathname.startsWith(scope.pathname+'wallpapers/')){try{const c=await caches.open(cache);await c.put(e.request,response.clone())}catch{}}return response}))});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const alerts=e.notification.data?.notifications;
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  for(const c of clients)if(c.url.startsWith(self.registration.scope)&&'focus' in c){
   await c.focus();
   if(alerts)c.postMessage({openAlerts:true});
   return;
  }
  return self.clients.openWindow('./index.html'+(alerts?'#notifications':''));
 }));
});

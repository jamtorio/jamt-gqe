// App files only. Question files live in the phone's own storage and never pass through here.
const V='quizsheet-6',F=['./','index.html','style.css','app.js','sync.js','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png'],
  X=['literata.woff2','literata-ext.woff2','atkinson.woff2','atkinson-ext.woff2']; // fonts: nice to have, never block an update
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>Promise.all([c.addAll(F.map(f=>new Request(f,{cache:'reload'}))),...X.map(f=>c.add(new Request(f,{cache:'reload'})).catch(()=>{}))])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('quizsheet-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(caches.open(V).then(async c=>{const hit=await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'?await c.match('index.html'):null);
    return hit||fetch(e.request);}));});

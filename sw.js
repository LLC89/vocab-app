const VER = 'vb-909ba02651';
const ASSETS = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "data/index.json", "data/kgram.json", "data/d01.json", "data/d02.json", "data/d03.json", "data/d04.json", "data/d05.json", "data/d06.json", "data/d07.json", "data/d08.json", "data/d09.json", "data/d10.json", "data/d11.json", "data/d12.json", "data/d13.json", "data/d14.json", "data/d15.json", "data/d16.json", "data/d17.json", "data/d18.json", "data/d19.json", "data/d20.json", "data/d21.json", "data/d22.json", "data/d23.json", "data/d24.json", "data/d25.json", "data/d26.json", "data/d27.json", "data/d28.json", "data/d29.json", "data/d30.json", "data/d31.json", "data/d32.json", "data/d33.json", "data/d34.json", "data/d35.json", "data/d36.json", "data/d37.json", "data/d38.json", "data/d39.json", "data/d40.json", "data/ielts/u001.json", "data/ielts/u002.json", "data/ielts/u003.json", "data/ielts/u004.json", "data/ielts/u005.json", "data/ielts/u006.json", "data/ielts/u007.json", "data/ielts/u008.json", "data/ielts/u009.json", "data/ielts/u010.json", "data/ielts/u011.json", "data/ielts/u012.json", "data/ielts/u013.json", "data/ielts/u014.json", "data/ielts/u015.json", "data/ielts/u016.json", "data/ielts/u017.json", "data/ielts/u018.json", "data/ielts/u019.json", "data/ielts/u020.json", "data/ielts/u021.json", "data/ielts/u022.json", "data/ielts/u023.json", "data/ielts/u024.json", "data/ielts/u025.json", "data/ielts/u026.json", "data/ielts/u027.json", "data/ielts/u028.json", "data/ielts/u029.json", "data/ielts/u030.json", "data/ielts/u031.json", "data/ielts/u032.json", "data/ielts/u033.json", "data/ielts/u034.json", "data/ielts/u035.json", "data/ielts/u036.json", "data/ielts/u037.json", "data/ielts/u038.json", "data/ielts/u039.json", "data/ielts/u040.json", "data/ielts/u041.json", "data/ielts/u042.json", "data/ielts/u043.json", "data/ielts/u044.json", "data/ielts/u045.json", "data/ielts/u046.json", "data/ielts/u047.json", "data/ielts/u048.json", "data/ielts/u049.json", "data/ielts/u050.json", "data/ielts/u051.json", "data/ielts/u052.json", "data/ielts/u053.json", "data/ielts/u054.json", "data/ielts/u055.json", "data/ielts/u056.json", "data/ielts/u057.json", "data/ielts/u058.json", "data/ielts/u059.json", "data/ielts/u060.json", "data/ielts/u061.json", "data/ielts/u062.json", "data/ielts/u063.json", "data/ielts/u064.json", "data/ielts/u065.json", "data/ielts/u066.json", "data/ielts/u067.json", "data/ielts/u068.json", "data/ielts/u069.json", "data/ielts/u070.json", "data/ielts/u071.json", "data/ielts/u072.json", "data/ielts/u073.json", "data/ielts/u074.json", "data/ielts/u075.json", "data/ielts/u076.json", "data/ielts/u077.json", "data/ielts/u078.json", "data/ielts/u079.json", "data/ielts/index.json"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // 网络优先（拿到最新内容），断网时用缓存
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(VER).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});

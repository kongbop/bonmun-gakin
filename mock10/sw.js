// 10월 모의고사 학습 페이지 오프라인 지원.
// 처음 열 때 페이지와 아이콘을 저장해 두고, 인터넷이 없으면 저장본을 보여 준다.
// 인터넷이 있으면 새 버전을 먼저 받아 와서(4초 안에 안 오면 저장본) 고친 내용이 바로 보인다.
const VERSION = 'v1';
const APP_CACHE = 'mock10-app-' + VERSION;
const FONT_CACHE = 'mock10-fonts';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@500;700&family=Noto+Sans+KR:wght@400;500;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&display=swap';
const APP_FILES = [
  './',
  './manifest.webmanifest',
  '../icons/icon-192.png',
  '../icons/icon-512.png',
  '../icons/icon-maskable-512.png',
  '../icons/apple-touch-icon.png',
  '../icons/favicon-64.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await cache.addAll(APP_FILES);
    // 글꼴 목록도 미리 받아 둔다 (실패해도 설치는 계속. 글꼴이 없으면 기기 기본 글꼴로 보인다)
    try{ const fc = await caches.open(FONT_CACHE); const res = await fetch(FONT_CSS); if(res.ok) await fc.put(FONT_CSS, res); }catch(e){}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('mock10-app-') && k !== APP_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// 저장 열쇠: 주소 끝의 index.html과 ?… 는 떼고 같은 페이지로 본다
const keyOf = url => { const u = new URL(url); u.search = ''; u.hash = ''; if(u.pathname.endsWith('/index.html')) u.pathname = u.pathname.slice(0, -10); return u.href; };

self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);

  // 글꼴: 한 번 받은 것은 저장본을 쓴다
  if(url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com'){
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE);
      const hit = await cache.match(req, {ignoreVary: true}) || await cache.match(req.url, {ignoreVary: true});
      if(hit) return hit;
      try{
        const res = await fetch(req);
        if(res.ok || res.type === 'opaque') cache.put(req, res.clone());
        return res;
      }catch(e){ return new Response('', {status: 503}); }
    })());
    return;
  }
  if(url.origin !== self.location.origin) return;
  const scope = new URL('./', self.location.href).href;
  if(!url.href.startsWith(scope) && !url.pathname.includes('/icons/')) return;

  const isPage = req.mode === 'navigate' || keyOf(req.url) === scope;
  event.respondWith((async () => {
    const cache = await caches.open(APP_CACHE);
    const key = isPage ? scope : keyOf(req.url);
    if(isPage){
      // 페이지: 새 버전 먼저 (느리면 저장본), 인터넷이 없으면 저장본
      const net = fetch(req.url, {cache: 'no-cache', credentials: 'same-origin'}).then(res => { if(res.ok){ const c = res.clone(); cache.put(key, c); } return res; });
      const hit = await cache.match(key);
      if(!hit) { try{ return await net; }catch(e){ return new Response('인터넷에 연결한 뒤 한 번 열어 주세요.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}); } }
      event.waitUntil(net.catch(() => {}));
      const timeout = new Promise(r => setTimeout(() => r(null), 4000));
      try{ const res = await Promise.race([net, timeout]); return (res && res.ok) ? res : hit; }catch(e){ return hit; }
    }
    // 아이콘·설정 파일: 저장본 먼저, 없으면 받아서 저장
    const hit = await cache.match(key);
    if(hit) return hit;
    try{ const res = await fetch(req); if(res.ok) cache.put(key, res.clone()); return res; }
    catch(e){ return new Response('', {status: 504}); }
  })());
});

// 앱 설치 조건용 최소 서비스 워커: 항상 네트워크에서 최신 파일을 받고, 오프라인일 때만 캐시를 씀
const CACHE = 'posture-test-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then(res => {   // 파일이 여러 개라 새 버전과 옛 버전이 섞이지 않게 매번 서버에 새 파일이 있는지 확인
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req))
  );
});

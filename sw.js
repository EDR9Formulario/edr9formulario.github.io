/* Funcionamento offline – RDO MCA / EDR-9
   Ao publicar uma atualização, aumente o número da VERSAO. */
const VERSAO = 'edr9-v2';
const ARQUIVOS = [
  './', 'index.html', 'pluviometria.html', 'manifest-pluviometria.json', 'intro.js', 'jspdf.umd.min.js',
  'icone.png', 'icone-192.png', 'icone-512.png', 'manifest.json'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const proprio = url.origin === self.location.origin;
  const fonte = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!proprio && !fonte) return; // WhatsApp e outros sites passam direto

  // Páginas: tenta a internet primeiro (para pegar atualizações) e usa a cópia salva sem sinal
  if (req.mode === 'navigate' || (proprio && url.pathname.endsWith('.html'))) {
    e.respondWith(
      fetch(req).then(r => {
        if (r.ok) { const cp = r.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); }
        return r;
      }).catch(() => caches.match(req, { ignoreSearch: true })
        .then(r => r || caches.match(url.pathname.endsWith('pluviometria.html') ? 'pluviometria.html' : 'index.html')))
    );
    return;
  }

  // Demais arquivos: usa a cópia salva e atualiza em segundo plano
  e.respondWith(
    caches.match(req).then(salvo => {
      const rede = fetch(req).then(r => {
        if (r && (r.ok || r.type === 'opaque')) { const cp = r.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); }
        return r;
      }).catch(() => salvo);
      return salvo || rede;
    })
  );
});

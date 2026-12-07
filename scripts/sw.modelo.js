/* Service worker do GutKids (gerado no build a partir de scripts/sw.modelo.js).
   Deixa o jogo abrir sem internet depois da primeira visita e serve a narração baixada na área dos responsáveis. */
const VERSAO = '__VERSAO__';
const AUDIO = 'gutkids-audio-__AUDIO__';
const CASCA = 'gutkids-casca-' + VERSAO;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CASCA).then((c) => c.addAll(['./', './index.html'])).catch(() => { }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith('gutkids-') && n !== CASCA && n !== AUDIO).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  /* Narração: primeiro o que já foi baixado; senão a rede, guardando para a próxima vez. */
  if (/\/audio\/[\w-]+\.mp3$/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(AUDIO);
      const tem = await c.match(url.pathname.replace(/^.*\/audio\//, 'audio/')) || await c.match(req, { ignoreSearch: true });
      if (tem) return tem;
      const r = await fetch(req);
      if (r.ok && r.status === 200) c.put(req, r.clone()).catch(() => { });
      return r;
    })());
    return;
  }

  /* Página: rede primeiro (para receber as atualizações), com a cópia guardada quando não há internet. */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CASCA);
      try { const r = await fetch(req); if (r.ok) c.put('./index.html', r.clone()).catch(() => { }); return r; }
      catch (_) { return (await c.match('./index.html')) || (await c.match('./')) || Response.error(); }
    })());
    return;
  }

  /* Demais arquivos (motor, figuras, animações, fontes): cópia guardada primeiro, atualizando em segundo plano. */
  e.respondWith((async () => {
    const c = await caches.open(CASCA);
    const tem = await c.match(req);
    const rede = fetch(req).then((r) => { if (r.ok && r.status === 200) c.put(req, r.clone()).catch(() => { }); return r; });
    if (tem) { rede.catch(() => { }); return tem; }
    return rede;
  })());
});

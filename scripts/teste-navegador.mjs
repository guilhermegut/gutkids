// Abre o jogo gerado (dist/) num Chrome sem janela, com tela de iPad na horizontal, e passa por todas as
// atividades e rodadas conferindo que cada uma monta sem erro. Opcional: fotos das telas.
//   node scripts/teste-navegador.mjs                 todas as atividades
//   node scripts/teste-navegador.mjs log             só as que começam com "log"
//   FOTOS=1 node scripts/teste-navegador.mjs log-8   salva fotos em capturas/
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { RAIZ } from './dados.mjs';

const DIST = join(RAIZ, 'dist');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

export async function servir() {
  const srv = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(DIST, p)); res.writeHead(200, { 'Content-Type': TIPOS[extname(p)] || 'application/octet-stream' }); res.end(b); }
    catch { res.writeHead(404); res.end('não encontrado'); }
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${srv.address().port}/`, fechar: () => srv.close() };
}

export async function abrirChrome() {
  const caminho = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
  return chromium.launch(caminho ? { executablePath: caminho, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] } : { channel: 'chrome' });
}

async function principal() {
  const filtro = process.argv[2] || '';
  const fotos = !!process.env.FOTOS;
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('Rode "npm run build" antes.');
  const site = await servir();
  const nav = await abrirChrome();
  const pg = await nav.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: fotos ? 1.5 : 1, serviceWorkers: 'block' });
  const erros = [];
  let onde = 'abertura';
  pg.on('pageerror', (e) => erros.push(`${onde}: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|speechSynthesis/.test(m.text())) erros.push(`${onde}: ${m.text()}`); });
  await pg.goto(site.url);
  await pg.waitForSelector('.btn-primario');
  if (fotos) { await mkdir(join(RAIZ, 'capturas'), { recursive: true }); await pg.waitForTimeout(1500); await pg.screenshot({ path: join(RAIZ, 'capturas/00-abertura.png') }); }
  await pg.evaluate(() => document.querySelector('.btn-primario').click());
  await pg.waitForTimeout(400);
  const ids = await pg.evaluate((f) => CONTEUDO.todas.filter((a) => a.id.startsWith(f)).map((a) => [a.id, a.rodadas.length]), filtro);
  let rodadas = 0;
  for (const [id, n] of ids) {
    for (let r = 0; r < n; r++) {
      onde = `${id} rodada ${r + 1}`;
      const ok = await pg.evaluate(([i, k]) => {
        try { const a = CONTEUDO.porId[i]; window.GUTKIDS_SEM_AULA = true; if (Jogo.atv !== a || k === 0) Jogo.iniciar(a); Jogo.pos = k; Jogo.rodada(); return !!document.querySelector('.palco-in'); }
        catch (e) { return 'erro: ' + e.message; }
      }, [id, r]);
      if (ok !== true) erros.push(`${onde}: ${ok}`);
      await pg.waitForTimeout(fotos ? 500 : 30);
      const vazio = await pg.evaluate(() => [...document.querySelectorAll('.el')].filter((e) => !e.firstChild || (e.firstChild.nodeType === 1 && e.firstChild.tagName === 'svg' && !e.firstChild.childNodes.length)).length);
      if (vazio) erros.push(`${onde}: ${vazio} figura(s) vazia(s)`);
      if (fotos) await pg.screenshot({ path: join(RAIZ, `capturas/${id}-${r + 1}.png`) });
      rodadas++;
    }
  }
  await nav.close(); site.fechar();
  console.log(`${ids.length} atividades, ${rodadas} rodadas abertas, ${erros.length} problema(s).`);
  erros.slice(0, 60).forEach((e) => console.log(' - ' + e));
  process.exit(erros.length ? 1 : 0);
}

if (process.argv[1] && process.argv[1].endsWith('teste-navegador.mjs')) principal().catch((e) => { console.error(e); process.exit(1); });

// Fotografa uma grade de figuras (para conferir os desenhos): node scripts/galeria.mjs saida.png "spec" "spec" ...
import { join } from 'node:path';
import { RAIZ } from './dados.mjs';
import { servir, abrirChrome } from './teste-navegador.mjs';
const [saida, ...specs] = process.argv.slice(2);
const site = await servir(); const nav = await abrirChrome();
const pg = await nav.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
await pg.goto(site.url); await pg.waitForSelector('.btn-primario');
const lado = +(process.env.LADO || 170);
await pg.evaluate(([lista, L]) => {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#F2F2F7;display:flex;flex-wrap:wrap;gap:14px;padding:18px;align-content:flex-start;overflow:auto';
  lista.forEach((s) => {
    const c = document.createElement('div');
    c.style.cssText = `background:#fff;border-radius:22px;box-shadow:0 2px 12px rgba(0,0,0,.08);padding:10px;display:grid;place-items:center;height:${L}px;min-width:${L}px`;
    const el = El(s); el.style.cssText = `height:${L - 20}px;${el.classList.contains('largo') ? '' : `width:${L - 20}px`}`;
    c.appendChild(el); d.appendChild(c);
  });
  document.body.appendChild(d);
}, [specs, lado]);
await pg.waitForTimeout(400);
await pg.screenshot({ path: join(RAIZ, saida) });
await nav.close(); site.fechar();
if (erros.length) { console.log(erros); process.exit(1); }

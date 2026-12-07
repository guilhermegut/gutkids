// Gera os ícones do app (public/icone-*.png) a partir do desenho do Léo que está no jogo.
import { join } from 'node:path';
import { RAIZ } from './dados.mjs';
import { servir, abrirChrome } from './teste-navegador.mjs';
const site = await servir(); const nav = await abrirChrome();
for (const lado of [512, 192, 180]) {
  const pg = await nav.newPage({ viewport: { width: lado, height: lado }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await pg.goto(site.url); await pg.waitForSelector('.btn-primario');
  await pg.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:linear-gradient(160deg,#FF9466,#FF6B4A 55%,#E0452A);display:grid;place-items:center;--cat:#FF6B4A';
    d.innerHTML = GutFiguras.leo();
    d.firstElementChild.style.cssText = 'width:78%;height:78%;filter:drop-shadow(0 6px 10px rgba(0,0,0,.25))';
    document.body.appendChild(d);
  });
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: join(RAIZ, `public/icone-${lado}.png`) });
  await pg.close();
}
await nav.close(); site.fechar();

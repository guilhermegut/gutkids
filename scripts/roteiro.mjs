// Lista todas as falas do jogo, com o texto exato e o nome de arquivo de cada uma, perguntando ao próprio jogo
// (função roteiroGravacao do motor). Grava narracao/roteiro.json. Precisa de "npm run build" antes.
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { RAIZ } from './dados.mjs';
import { servir, abrirChrome } from './teste-navegador.mjs';

export async function lerRoteiro() {
  const site = await servir(); const nav = await abrirChrome();
  try {
    const pg = await nav.newPage({ serviceWorkers: 'block' });
    await pg.goto(site.url); await pg.waitForSelector('.btn-primario');
    return await pg.evaluate(() => roteiroGravacao().map((f) => ({ arquivo: f.arquivo, idioma: f.idioma, tipo: f.tipo, texto: f.texto, ondes: f.ondes })));
  } finally { await nav.close(); site.fechar(); }
}

if (process.argv[1] && process.argv[1].endsWith('roteiro.mjs')) {
  const falas = await lerRoteiro();
  await mkdir(join(RAIZ, 'narracao'), { recursive: true });
  await writeFile(join(RAIZ, 'narracao/roteiro.json'), JSON.stringify(falas, null, 1));
  const letras = falas.reduce((n, f) => n + f.texto.length, 0);
  const en = falas.filter((f) => f.idioma === 'en-US').length;
  console.log(`${falas.length} falas (${en} em inglês), ${letras} caracteres. Gravado em narracao/roteiro.json`);
}

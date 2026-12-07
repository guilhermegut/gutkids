// Monta o que o motor do jogo lê na página: o bloco de conteúdo (conteudo/*.json), o índice da narração e os
// pacotes de áudio (um MP3 por conjunto de atividades, feito das falas soltas de narracao/clips/).
// Usado pelo Vite (vite.config.ts) e pelos scripts de conferência.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CATEGORIAS = ['alfabetizacao', 'matematica', 'animais', 'portugues', 'logica', 'astronomia', 'mundo', 'brasil', 'ingles'];
/** Uma fala usada em tantos conjuntos assim vai para o pacote comum (baixado na abertura) em vez de se repetir. */
const LIMITE_COMUM = 6;

const json = async (p) => JSON.parse(await readFile(p, 'utf8'));
const resumo = (...partes) => { const h = createHash('sha1'); partes.forEach((p) => h.update(p)); return h.digest('hex').slice(0, 10); };

export async function lerConteudo() {
  const guia = await json(join(RAIZ, 'conteudo/_guia.json'));
  const atividades = [];
  for (const c of CATEGORIAS) atividades.push(...(await json(join(RAIZ, `conteudo/${c}.json`))));
  return { _guia: guia, versao: 'gutkids 2', atividades };
}

/** Em qual pacote cada fala entra: "comum" ou o conjunto da atividade (ex.: "log-45"). */
export function pacotesDaFala(item) {
  const conjuntos = [...new Set((item.ondes || []).map((o) => (/^[a-z]{3}-(45|67|8)-\d+$/.test(o) ? o.split('-').slice(0, 2).join('-') : 'comum')))];
  if (item.tipo === 'fixa' || item.tipo === 'número' || !conjuntos.length || conjuntos.includes('comum') || conjuntos.length >= LIMITE_COMUM) return ['comum'];
  return conjuntos;
}

/** Lê narracao/manifesto.json e os clipes; devolve o índice no formato do motor e os bytes de cada pacote. */
export async function montarNarracao() {
  const pasta = join(RAIZ, 'narracao/clips');
  const manifesto = existsSync(join(RAIZ, 'narracao/manifesto.json')) ? await json(join(RAIZ, 'narracao/manifesto.json')) : { falas: {} };
  const arquivos = existsSync(pasta) ? new Set((await readdir(pasta)).filter((f) => f.endsWith('.mp3'))) : new Set();
  const partes = new Map(); // pacote -> [{ k, bytes }]
  for (const [k, item] of Object.entries(manifesto.falas || {})) {
    if (!arquivos.has(k + '.mp3')) continue;
    const bytes = await readFile(join(pasta, k + '.mp3'));
    for (const p of item.p || ['comum']) { if (!partes.has(p)) partes.set(p, []); partes.get(p).push({ k, bytes }); }
  }
  const nomes = [...partes.keys()].sort((a, b) => (a === 'comum' ? -1 : b === 'comum' ? 1 : a.localeCompare(b)));
  const indice = { pasta: 'audio/', p: nomes, k: {} };
  const pacotes = new Map();
  nomes.forEach((nome, i) => {
    let pos = 0;
    const blocos = [];
    for (const { k, bytes } of partes.get(nome)) {
      (indice.k[k] = indice.k[k] || []).push([i, pos, bytes.length]);
      blocos.push(bytes); pos += bytes.length;
    }
    pacotes.set(nome, Buffer.concat(blocos));
  });
  return { indice, pacotes, total: Object.keys(indice.k).length };
}

/** Fotos reais já baixadas (fotos/creditos.json + public/fotos/): no formato que o motor espera no bloco "fotos". */
export async function montarFotos() {
  const arq = join(RAIZ, 'fotos/creditos.json');
  if (!existsSync(arq)) return {};
  const creditos = await json(arq), mapa = {};
  let n = 0;
  for (const [chave, c] of Object.entries(creditos)) {
    if (!existsSync(join(RAIZ, 'public/fotos', c.arquivo))) continue;
    mapa[chave] = { id: 'g' + (++n), src: 'fotos/' + c.arquivo, titulo: c.titulo, autor: c.autor, licenca: c.licenca, fonte: c.fonte, disco: c.recorte === 'disco' };
  }
  return mapa;
}

const bloco = (id, obj) => `<script type="application/json" id="${id}">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

export async function montarDados() {
  const conteudo = await lerConteudo();
  const { indice, pacotes, total } = await montarNarracao();
  const motor = await readFile(join(RAIZ, 'public/motor.js'));
  const figuras = existsSync(join(RAIZ, 'public/figuras.js')) ? await readFile(join(RAIZ, 'public/figuras.js')) : '';
  const versao = resumo(JSON.stringify(conteudo), motor, figuras);
  const audio = total ? resumo(JSON.stringify(indice)) : 'sem-narracao';
  const fotos = await montarFotos();
  const blocos = bloco('conteudo', conteudo) + (total ? '\n' + bloco('gravacoes-indice', indice) : '') + (Object.keys(fotos).length ? '\n' + bloco('fotos', fotos) : '');
  const sw = (await readFile(join(RAIZ, 'scripts/sw.modelo.js'), 'utf8')).replaceAll('__VERSAO__', versao).replaceAll('__AUDIO__', audio);
  return { conteudo, blocos, pacotes, versao, audio, sw, falasGravadas: total, fotos: Object.keys(fotos).length };
}

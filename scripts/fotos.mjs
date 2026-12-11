// Baixa as fotos reais listadas em fotos/fontes.json, conferindo a licença de cada uma no Wikimedia Commons.
// Precisa de internet aberta (roda no GitHub, workflow "Baixar fotos", ou no seu computador): npm run fotos
// Para cada item: acha a imagem principal (Wikidata P18 ou imagem do artigo da Wikipédia), lê a ficha do Commons
// (autor, licença), recusa o que não for domínio público ou Creative Commons livre, recorta e grava:
//   public/fotos/<nome>.webp   a foto, 512 px
//   fotos/creditos.json         título, autor, licença e fonte de cada foto (aparece na área dos responsáveis)
//   public/fotos/conferencia.html   página para uma pessoa conferir se cada foto é mesmo do que deveria ser
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { RAIZ } from './dados.mjs';

const AGENTE = 'GutKids/2.0 (jogo educativo; https://github.com/guilhermegut/gutkids)';
const LIVRE = /^(public domain|pd\b|cc0|cc[ -]by([ -]sa)?[ -]\d)/i;
const semAcento = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const semHtml = (t) => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const nomeArq = (chave) => 'f-' + semAcento(chave).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + ([...chave].some((c) => c.codePointAt(0) > 0x2000) ? '-' + [...chave].map((c) => c.codePointAt(0).toString(16)).join('') : '');

async function api(base, params) {
  const url = base + '?' + new URLSearchParams({ format: 'json', ...params });
  const r = await fetch(url, { headers: { 'User-Agent': AGENTE } });
  if (!r.ok) throw new Error(`${r.status} em ${url}`);
  return r.json();
}

async function acharArquivo(item) {
  if (item.arquivo) return item.arquivo.replace(/^File:/i, '');
  if (item.wikidata) {
    const d = await api('https://www.wikidata.org/w/api.php', { action: 'wbgetentities', ids: item.wikidata, props: 'claims|labels', languages: 'pt|pt-br' });
    const e = d.entities?.[item.wikidata];
    const rotulos = [e?.labels?.['pt-br']?.value, e?.labels?.pt?.value].filter(Boolean).map(semAcento);
    const esperado = semAcento(item.rotulo || item.titulo);
    if (!rotulos.some((r) => r === esperado || r.startsWith(esperado) || esperado.startsWith(r))) throw new Error(`o item ${item.wikidata} se chama "${rotulos.join(' / ')}", não "${item.rotulo || item.titulo}"`);
    const arq = e?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!arq) throw new Error(`o item ${item.wikidata} não tem imagem (P18)`);
    return arq;
  }
  if (item.wikipedia) {
    const d = await api('https://pt.wikipedia.org/w/api.php', { action: 'query', titles: item.wikipedia, prop: 'pageimages', piprop: 'name', redirects: '1' });
    const pg = Object.values(d.query?.pages || {})[0];
    if (!pg || pg.missing !== undefined) throw new Error(`o artigo "${item.wikipedia}" não existe na Wikipédia em português`);
    if (!pg.pageimage) throw new Error(`o artigo "${item.wikipedia}" não tem imagem principal`);
    return pg.pageimage.replace(/_/g, ' ');
  }
  throw new Error('item sem wikidata, wikipedia ou arquivo');
}

async function ficha(arquivo) {
  const d = await api('https://commons.wikimedia.org/w/api.php', { action: 'query', titles: 'File:' + arquivo, prop: 'imageinfo', iiprop: 'url|extmetadata|mime', iiurlwidth: '1024' });
  const pg = Object.values(d.query?.pages || {})[0];
  const ii = pg?.imageinfo?.[0];
  if (!ii) throw new Error(`"${arquivo}" não está no Wikimedia Commons (pode ser imagem de uso restrito)`);
  const m = ii.extmetadata || {};
  const licenca = semHtml(m.LicenseShortName?.value);
  if (!LIVRE.test(licenca)) throw new Error(`licença não aceita em "${arquivo}": ${licenca || 'sem licença informada'}`);
  if (!/^image\/(jpeg|png|webp|tiff)$/.test(ii.mime || '')) throw new Error(`"${arquivo}" não é foto (${ii.mime})`);
  return { url: ii.thumburl || ii.url, fonte: ii.descriptionurl, licenca, autor: semHtml(m.Artist?.value) || semHtml(m.Credit?.value) || 'autor não informado' };
}

const POSICOES = { esquerda: 'left', direita: 'right', cima: 'top', baixo: 'bottom', centro: 'centre' };

async function recortar(bytes, modo, posicao) {
  let img = sharp(bytes).rotate();
  if (modo === 'disco') {
    // tira o fundo preto em volta do astro e devolve um quadrado com o astro encostado nas bordas
    const cortada = await img.trim({ background: '#000000', threshold: 28 }).toBuffer({ resolveWithObject: true });
    const lado = Math.max(cortada.info.width, cortada.info.height);
    img = sharp(cortada.data).resize(lado, lado, { fit: 'contain', background: '#000000' });
    return img.resize(512, 512).webp({ quality: 84 }).toBuffer();
  }
  // mapa-múndi em projeção equirretangular: mantém as proporções 2 por 1 da foto inteira
  if (modo === 'mapa') return img.resize(1024, 512, { fit: 'fill' }).webp({ quality: 80 }).toBuffer();
  return img.resize(512, 512, { fit: 'cover', position: POSICOES[posicao] || 'attention' }).webp({ quality: 82 }).toBuffer();
}

const fontes = JSON.parse(await readFile(join(RAIZ, 'fotos/fontes.json'), 'utf8')).fotos;
const arqCreditos = join(RAIZ, 'fotos/creditos.json');
const creditos = existsSync(arqCreditos) ? JSON.parse(await readFile(arqCreditos, 'utf8')) : {};
await mkdir(join(RAIZ, 'public/fotos'), { recursive: true });
const falhas = [];
let novas = 0;
for (const item of fontes) {
  const nome = nomeArq(item.chave) + '.webp';
  // refaz só o que mudou em fontes.json (arquivo fixado ou lado do recorte), o que falta, ou tudo com REFAZER
  const antes = creditos[item.chave];
  const igual = antes && (antes.versao || 0) === (item.versao || 0) && (antes.posicao || '') === (item.posicao || '') && (!item.arquivo || antes.original === item.arquivo.replace(/^File:/i, ''));
  if (igual && existsSync(join(RAIZ, 'public/fotos', nome)) && !process.env.REFAZER) continue;
  try {
    // "wikipedia" pode ser uma lista de artigos: vale o primeiro com foto de licença livre que não esteja em "evitar"
    const tentativas = Array.isArray(item.wikipedia) ? item.wikipedia.map((w) => ({ ...item, wikipedia: w })) : [item];
    let arquivo = null, f = null; const erros = [];
    for (const t of tentativas) {
      try {
        const a = await acharArquivo(t);
        if ((item.evitar || []).includes(a)) throw new Error(`"${a}" está na lista a evitar`);
        f = await ficha(a); arquivo = a; break;
      } catch (e) { erros.push(e.message); }
    }
    if (!f) throw new Error(erros.join(' | '));
    const r = await fetch(f.url, { headers: { 'User-Agent': AGENTE } });
    if (!r.ok) throw new Error(`${r.status} ao baixar ${f.url}`);
    await writeFile(join(RAIZ, 'public/fotos', nome), await recortar(Buffer.from(await r.arrayBuffer()), item.recorte || 'quadro', item.posicao));
    creditos[item.chave] = { arquivo: nome, titulo: item.titulo, autor: f.autor.slice(0, 160), licenca: f.licenca, fonte: f.fonte, original: arquivo, recorte: item.recorte || 'quadro', ...(item.versao ? { versao: item.versao } : {}), ...(item.posicao ? { posicao: item.posicao } : {}) };
    novas++;
    console.log(`ok   ${item.chave}  <-  ${arquivo}  (${f.licenca})`);
  } catch (e) {
    falhas.push(`${item.chave}: ${e.message}`);
    console.log(`FALHOU ${item.chave}: ${e.message}`);
  }
  await new Promise((ok) => setTimeout(ok, 400));
}
await writeFile(arqCreditos, JSON.stringify(creditos, null, 1) + '\n');
const linhas = Object.entries(creditos).map(([chave, c]) => `<tr><td><img src="${c.arquivo}" width="160" height="160" style="border-radius:16px;background:#000" alt=""></td><td><b>${c.titulo}</b><br><code>${chave}</code></td><td>${c.autor}<br>${c.licenca}<br><a href="${c.fonte}">ficha no Commons</a></td></tr>`).join('\n');
await writeFile(join(RAIZ, 'public/fotos/conferencia.html'), `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>GutKids — conferência das fotos</title><body style="font:16px system-ui;max-width:860px;margin:24px auto;padding:0 16px"><h1>Conferência das fotos</h1><p>Confira se cada foto mostra mesmo o que o título diz. Para trocar uma foto, edite <code>fotos/fontes.json</code> (campo <code>arquivo</code>) e rode de novo "Baixar fotos".</p><table cellpadding="10">${linhas}</table>${falhas.length ? `<h2>Não baixadas</h2><ul>${falhas.map((f) => `<li>${f}</li>`).join('')}</ul>` : ''}</body></html>\n`);
console.log(`\n${novas} foto(s) nova(s), ${Object.keys(creditos).length} no total, ${falhas.length} falha(s).`);

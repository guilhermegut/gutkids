// Grava a narração do jogo na voz clonada "Guilherme" (ElevenLabs), uma fala por arquivo, sem repetir o que já
// foi gravado. Precisa da chave da ElevenLabs na variável ELEVENLABS_API_KEY (no GitHub: Settings → Secrets and
// variables → Actions). A chave nunca fica no repositório.
//
//   npm run build && npm run narrar            grava o que falta
//   ESTIMAR=1 npm run narrar                   só mostra quantas falas e caracteres faltam (não gasta créditos)
//   FILTRO=log npm run narrar                  só as falas das atividades que começam com "log" (e as comuns)
//   LIMITE=200 npm run narrar                  no máximo 200 falas nesta rodada
//
// Cada fala vira narracao/clips/<nome>.mp3; narracao/manifesto.json guarda o texto, a voz e o pacote de cada uma.
// O build (scripts/dados.mjs) junta os clipes nos pacotes que o jogo baixa aos poucos (audio/log-45.mp3 etc.).
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ, pacotesDaFala } from './dados.mjs';
import { lerRoteiro } from './roteiro.mjs';

const VOZ = process.env.ELEVEN_VOZ || 'UdO55llQoVM5PnzWhAjN'; // clone "Guilherme" (pt-BR) da conta do autor
const MODELO = process.env.ELEVEN_MODELO || 'eleven_multilingual_v2';
const FORMATO = process.env.ELEVEN_FORMATO || 'mp3_44100_64';
const CHAVE = process.env.ELEVENLABS_API_KEY;
const ESTIMAR = !!process.env.ESTIMAR;
const FILTRO = process.env.FILTRO || '';
const LIMITE = +process.env.LIMITE || Infinity;
const JUNTAS = Math.max(1, Math.min(5, +process.env.JUNTAS || 3));
const AJUSTES = { stability: 0.5, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true };

const pasta = join(RAIZ, 'narracao/clips');
const arqManifesto = join(RAIZ, 'narracao/manifesto.json');
await mkdir(pasta, { recursive: true });
const manifesto = existsSync(arqManifesto) ? JSON.parse(await readFile(arqManifesto, 'utf8')) : { falas: {} };
manifesto.falas = manifesto.falas || {};
const assinatura = `${VOZ}|${MODELO}`;

const roteiro = await lerRoteiro();
const noRoteiro = new Map(roteiro.map((f) => [f.arquivo, f]));
const gravados = new Set((await readdir(pasta)).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)));

/* Falas que saíram do jogo (texto mudou ou atividade removida) não são apagadas: vão para narracao/arquivo, fora do
   site, e voltam sozinhas, sem gastar créditos, se a mesma frase reaparecer. Só estimar não mexe em nenhum arquivo. */
const guardado = join(RAIZ, 'narracao/arquivo');
manifesto.arquivadas = manifesto.arquivadas || {};
const noArquivo = new Set(existsSync(guardado) ? (await readdir(guardado)).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)) : []);
let apagadas = 0, voltaram = 0;
for (const f of roteiro) {
  const k = f.arquivo;
  if (gravados.has(k) || !noArquivo.has(k) || !manifesto.arquivadas[k]) continue;
  if (!ESTIMAR) { await rename(join(guardado, k + '.mp3'), join(pasta, k + '.mp3')); manifesto.falas[k] = manifesto.arquivadas[k]; delete manifesto.arquivadas[k]; }
  else manifesto.falas[k] = manifesto.arquivadas[k];
  gravados.add(k); voltaram++;
}
for (const k of [...gravados]) if (!noRoteiro.has(k)) {
  apagadas++;
  if (ESTIMAR) continue;
  await mkdir(guardado, { recursive: true });
  await rename(join(pasta, k + '.mp3'), join(guardado, k + '.mp3'));
  if (manifesto.falas[k]) manifesto.arquivadas[k] = manifesto.falas[k];
  gravados.delete(k); delete manifesto.falas[k];
}
if (!ESTIMAR) for (const k of Object.keys(manifesto.falas)) if (!noRoteiro.has(k)) delete manifesto.falas[k];

/* O pacote de cada fala acompanha o roteiro atual, mesmo sem regravar. */
for (const f of roteiro) if (manifesto.falas[f.arquivo]) manifesto.falas[f.arquivo].p = pacotesDaFala(f);

const FILTROS = FILTRO.split(',').map((x) => x.trim()).filter(Boolean);   // aceita vários prefixos: FILTRO=ast,por
const noFiltro = (f) => !FILTROS.length || f.ondes.some((o) => FILTROS.some((p) => o.startsWith(p))) || pacotesDaFala(f).includes('comum');
const faltam = roteiro.filter((f) => noFiltro(f) && (!gravados.has(f.arquivo) || (manifesto.falas[f.arquivo] || {}).voz !== assinatura));
const agora = faltam.slice(0, LIMITE);
const letras = (l) => l.reduce((n, f) => n + f.texto.length, 0);
console.log(`Roteiro: ${roteiro.length} falas. Já gravadas nesta voz: ${roteiro.length - roteiro.filter((f) => !gravados.has(f.arquivo) || (manifesto.falas[f.arquivo] || {}).voz !== assinatura).length}. Fora de uso, guardadas no arquivo: ${apagadas}. Recuperadas do arquivo: ${voltaram}.`);
console.log(`A gravar agora: ${agora.length} falas, ${letras(agora)} caracteres${faltam.length > agora.length ? ` (ficam ${faltam.length - agora.length} para a próxima rodada)` : ''}.`);
if (ESTIMAR) process.exit(0);
if (!agora.length) { await writeFile(arqManifesto, JSON.stringify(manifesto, null, 0) + '\n'); process.exit(0); }
if (!CHAVE) { console.error('Falta a chave: defina ELEVENLABS_API_KEY.'); process.exit(1); }

/* Só para a voz: o nome do jogo é dito "Gúti kids", como no motor. */
const dito = (f) => (f.idioma === 'en-US' ? f.texto : f.texto.replace(/GutKids/g, 'Gúti kids'));

async function gravar(f) {
  for (let tentativa = 1; ; tentativa++) {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOZ}?output_format=${FORMATO}`, {
      method: 'POST',
      headers: { 'xi-api-key': CHAVE, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      // language_code é ignorado pelos modelos que não o aceitam (caso do multilingual_v2), segundo a documentação.
      body: JSON.stringify({ text: dito(f), model_id: MODELO, language_code: f.idioma === 'en-US' ? 'en' : 'pt', voice_settings: AJUSTES }),
    });
    if (r.ok) {
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length < 400) throw new Error('áudio vazio');
      await writeFile(join(pasta, f.arquivo + '.mp3'), bytes);
      manifesto.falas[f.arquivo] = { t: f.texto, i: f.idioma, voz: assinatura, p: pacotesDaFala(f) };
      return;
    }
    const corpo = (await r.text()).slice(0, 300);
    if ((r.status === 429 || r.status >= 500) && tentativa < 6) { await new Promise((ok) => setTimeout(ok, 1500 * 2 ** tentativa)); continue; }
    const erro = new Error(`${r.status}: ${corpo}`);
    erro.fatal = r.status === 401 || /quota|credits/i.test(corpo);
    throw erro;
  }
}

let feitas = 0, falhas = 0, parar = false;
const fila = agora.slice();
async function operario() {
  while (fila.length && !parar) {
    const f = fila.shift();
    try { await gravar(f); feitas++; if (feitas % 50 === 0) { console.log(`  ${feitas}/${agora.length}`); await writeFile(arqManifesto, JSON.stringify(manifesto, null, 0) + '\n'); } }
    catch (e) { falhas++; console.error(`  falhou ${f.arquivo} ("${f.texto.slice(0, 40)}"): ${e.message}`); if (e.fatal) parar = true; }
  }
}
await Promise.all(Array.from({ length: JUNTAS }, operario));
await writeFile(arqManifesto, JSON.stringify(manifesto, null, 0) + '\n');
console.log(`Gravadas: ${feitas}. Falhas: ${falhas}.${parar ? ' Interrompido: chave inválida ou créditos esgotados. O que já foi gravado fica guardado; rode de novo para continuar.' : ''}`);
process.exit(falhas && !feitas ? 1 : 0);

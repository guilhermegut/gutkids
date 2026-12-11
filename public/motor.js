'use strict';
/* =====================================================================
   BASE — configuração, utilidades e armazenamento local
   ===================================================================== */
const CONFIG = {
  nome: 'Aprender brincando', versao: '0.5 · etapa 3', chave: 'jogo_educativo_v1',
  duracaoPadrao: 15, maxCriancas: 4, descansoMin: 60,
  faixas: { '4-5': '4–5 anos', '6-7': '6–7 anos', '8': '8 anos' }
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* Cria elementos: h('div', {class:'x', onclick:fn}, filhos...) */
function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false) continue;
    el.appendChild(typeof f === 'string' || typeof f === 'number' ? document.createTextNode(String(f)) : f);
  }
  return el;
}
function deSvg(markup) { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstElementChild; }
function embaralhar(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function sortear(a) { return a[Math.floor(Math.random() * a.length)]; }
const esperar = ms => new Promise(r => setTimeout(r, ms));
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const movimentoReduzido = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

/* ---------- Armazenamento: falha silenciosa, o jogo segue em memória ---------- */
const Armazem = {
  ok: true,
  carregar() {
    try { const s = localStorage.getItem(CONFIG.chave); this.ok = true; return s ? JSON.parse(s) : null; }
    catch (e) { this.ok = false; return null; }
  },
  salvar(d) {
    try { localStorage.setItem(CONFIG.chave, JSON.stringify(d)); this.ok = true; }
    catch (e) { this.ok = false; }
  },
  apagar() { try { localStorage.removeItem(CONFIG.chave); } catch (e) { this.ok = false; } }
};

const AVATARES = ['🦊', '🐢', '🐼', '🦁', '🐙', '🦉', '🐝', '🐳'];
const CORES_AVATAR = ['#FFB4A2', '#A8D8FF', '#B9F0C9', '#E3CCFF', '#FFE08A', '#FFC9E4'];

function novaCrianca(i) {
  return {
    id: 'c' + Date.now().toString(36) + i, avatar: AVATARES[i % AVATARES.length], cor: CORES_AVATAR[i % CORES_AVATAR.length],
    faixa: '4-5', categorias: {}, nivel: {}, feitas: {}, figurinhas: {}, tempo: {}, erros: {}
  };
}
function estadoPadrao() {
  return { v: 1, config: { duracao: CONFIG.duracaoPadrao, sons: true, voz: true, vozNome: '', vozRitmo: 'normal', modoTeste: false, aulas: true }, criancas: [novaCrianca(0)], ativa: 0, teste: [],
           sessao: { usadoMs: 0, ultimo: 0, encerradaEm: 0 } };
}
function normalizarEstado(d) {
  const p = estadoPadrao();
  if (!d || typeof d !== 'object') return p;
  const e = Object.assign({}, p, d);
  e.config = Object.assign({}, p.config, d.config || {});
  e.sessao = Object.assign({}, p.sessao, d.sessao || {});
  e.criancas = Array.isArray(d.criancas) && d.criancas.length ? d.criancas.map((c, i) => Object.assign(novaCrianca(i), c)) : p.criancas;
  if (!(e.ativa >= 0 && e.ativa < e.criancas.length)) e.ativa = 0;
  e.teste = Array.isArray(d.teste) ? d.teste : [];
  return e;
}
let EST = normalizarEstado(Armazem.carregar());
let _salvarTimer = null;
function salvar(agora) {
  clearTimeout(_salvarTimer);
  if (agora) Armazem.salvar(EST); else _salvarTimer = setTimeout(() => Armazem.salvar(EST), 300);
}
const criancaAtiva = () => EST.criancas[EST.ativa];
function categoriaLigada(c, cat) { return c.categorias[cat] !== false; }

/* =====================================================================
   CONTEÚDO — leitura e validação do bloco JSON
   ===================================================================== */
const CONTEUDO = (() => {
  let dados = { atividades: [] };
  try { dados = JSON.parse(document.getElementById('conteudo').textContent); } catch (e) { console.error('Conteúdo inválido', e); }
  const obrig = ['id', 'categoria', 'perfil', 'mecanica', 'titulo', 'instrucao', 'dica', 'rodadas'];
  const lista = (dados.atividades || []).filter(a => {
    const falta = obrig.filter(k => a[k] == null);
    if (falta.length || !Array.isArray(a.rodadas) || !a.rodadas.length) { console.warn('Atividade ignorada', a.id, falta); return false; }
    return true;
  });
  const porId = {}; lista.forEach(a => { porId[a.id] = a; });
  return {
    todas: lista, porId,
    de(cat, perfil) { return lista.filter(a => a.categoria === cat && a.perfil === perfil); }
  };
})();

/* =====================================================================
   APRESENTAÇÃO — ÁUDIO: efeitos sintetizados, narração gravada (opcional) e voz do sistema
   ===================================================================== */
const Som = {
  ctx: null,
  get ligado() { return EST.config.sons; },
  destravar() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource();
      s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    } catch (e) { /* sem áudio: segue sem som */ }
    this.liberarSilencioso();
  },
  /* iPhone e iPad no modo silencioso calam todo som feito pelo WebAudio (efeitos e narração gravada), embora a voz
     do aparelho continue saindo. Dois remédios, sempre dentro de um toque: pedir a categoria "playback" (iOS 16.4+)
     e manter um <audio> mudo em laço, que leva o som da página para o canal de mídia nos iOS mais antigos. */
  mudo: null,
  ehIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); },
  liberarSilencioso() {
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { }
    if (!this.ehIOS()) return;
    try {
      if (!this.mudo) {
        const n = 4410, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
        const t = (o, x) => { for (let i = 0; i < x.length; i++) b[o + i] = x.charCodeAt(i); };
        t(0, 'RIFF'); v.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 22050, true); v.setUint32(28, 22050, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); t(36, 'data'); v.setUint32(40, n, true);
        b.fill(128, 44);
        const a = document.createElement('audio');
        a.setAttribute('playsinline', ''); a.setAttribute('x-webkit-airplay', 'deny'); a.loop = true; a.preload = 'auto';
        a.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
        this.mudo = a;
      }
      if (this.mudo.paused && !document.hidden) { const p = this.mudo.play(); if (p && p.catch) p.catch(() => { }); }
    } catch (e) { }
  },
  /* A cada toque: se o sistema suspendeu o áudio (troca de app, ligação, tela bloqueada), acorda de novo. */
  acordar() {
    try {
      if (!this.ctx) return this.destravar();
      if (this.ctx.state !== 'running') this.ctx.resume();
      this.liberarSilencioso();
    } catch (e) { }
  },
  nota(f, ini, dur, tipo, vol) {
    const c = this.ctx, t0 = c.currentTime + ini;
    const o = c.createOscillator(), g = c.createGain();
    o.type = tipo || 'sine'; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  },
  tocar(nome) {
    if (!this.ligado || !this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const n = (f, i, d, t, v) => this.nota(f, i, d, t, v);
      switch (nome) {
        case 'acerto': [523, 659, 784, 1047].forEach((f, i) => n(f, i * 0.08, 0.28, 'triangle', 0.16)); break;
        case 'passo': n(784, 0, 0.12, 'triangle', 0.13); n(1047, 0.07, 0.16, 'triangle', 0.11); break;
        case 'tente': n(392, 0, 0.16, 'sine', 0.12); n(330, 0.12, 0.24, 'sine', 0.1); break;
        case 'toque': n(660, 0, 0.07, 'sine', 0.07); break;
        case 'virar': n(520, 0, 0.08, 'sine', 0.06); break;
        case 'andar': n(440, 0, 0.08, 'square', 0.04); break;
        case 'figurinha': [523, 659, 784, 659, 784, 1047].forEach((f, i) => n(f, i * 0.11, 0.3, 'triangle', 0.15)); break;
      }
    } catch (e) { }
  }
};

/* ---------- Trechos de fala por idioma ----------
   Na categoria Inglês, as palavras em inglês vêm entre chaves dentro da frase em português:
   "Toque no {cat}." → "Toque no" (pt-BR) + "cat" (en-US). Cada trecho é falado (ou gravado) no seu idioma. */
function segmentosFala(texto, lang) {
  const out = [];
  String(texto).split(/(\{[^}]*\})/).forEach(p => {
    if (!p) return;
    const en = p.charAt(0) === '{' && p.charAt(p.length - 1) === '}';
    const t = (en ? p.slice(1, -1) : p).trim();
    if (!t || /^[\s.,;:!?…]+$/.test(t)) return;
    out.push({ t, lang: en ? 'en-US' : (lang || 'pt-BR') });
  });
  return out;
}
const semMarcas = t => String(t).replace(/[{}]/g, '');
function base64ParaBytes(b64) {
  const bin = atob(String(b64).replace(/\s+/g, '')), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
const comPrazo = (p, ms) => Promise.race([p, new Promise((_, falha) => setTimeout(() => falha(new Error('prazo')), ms))]);
/* Só para a voz sintetizada do aparelho: como ler o nome do jogo. */
const pronuncia = (t, lang) => /^pt/i.test(lang || 'pt') ? String(t).replace(/GutKids/g, 'Gúti kids') : t;

/* ---------- Narração gravada ----------
   Duas formas de levar as gravações, ambas opcionais (sem elas, o jogo usa a voz do aparelho):
   1) Pacotes: o índice (bloco JSON "gravacoes-indice") diz em qual pacote e em que posição está cada frase.
      Cada pacote é um MP3 com as frases de um conjunto de atividades emendadas (ex.: "ani-45") ou as frases
      comuns ("comum"). O pacote vem embutido na página (bloco "pacote-NOME", em base64) ou como arquivo ao lado
      da página (audio/NOME.mp3), baixado só quando a criança chega naquele conjunto.
   2) Arquivos soltos embutidos (bloco JSON "gravacoes": chave → base64), o formato antigo.
   A chave de cada frase é o idioma + um resumo (FNV-1a) do texto normalizado: o mesmo nome de arquivo do roteiro. */
const Gravacoes = {
  mapa: {}, indice: null, pacotes: new Map(), prontos: new Map(), buffers: new Map(), fonte: null, total: 0, atual: null,
  iniciar() {
    try { const el = document.getElementById('gravacoes'); this.mapa = el ? (JSON.parse(el.textContent || '{}') || {}) : {}; }
    catch (e) { this.mapa = {}; }
    try { const el = document.getElementById('gravacoes-indice'); this.indice = el ? JSON.parse(el.textContent) : null; }
    catch (e) { this.indice = null; }
    this.total = Object.keys(this.mapa).length + (this.indice ? Object.keys(this.indice.k).length : 0);
    if (this.indice) this.preparar('comum');
  },
  normalizar(t) { return String(t).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase(); },
  chave(t, lang) {
    let x = 0x811c9dc5;
    for (const ch of this.normalizar(t)) { x ^= ch.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; }
    return ((lang || 'pt').toLowerCase().startsWith('en') ? 'en' : 'pt') + '-' + x.toString(16).padStart(8, '0');
  },
  tem(t, lang) { const k = this.chave(t, lang); return !!(this.mapa[k] || (this.indice && this.indice.k[k])); },
  /* Lê um pacote (embutido ou arquivo). Guarda poucos na memória: o comum e os três últimos usados. */
  carregar(nome) {
    if (this.pacotes.has(nome)) { const p = this.pacotes.get(nome); this.pacotes.delete(nome); this.pacotes.set(nome, p); return p; }
    const p = (async () => {
      const el = document.getElementById('pacote-' + nome);
      let ab;
      if (el) ab = base64ParaBytes(el.textContent).buffer;
      else {
        const r = await fetch((this.indice.pasta || 'audio/') + nome + '.mp3');
        if (!r.ok) throw new Error('pacote ' + nome + ': ' + r.status);
        ab = await r.arrayBuffer();
      }
      this.prontos.set(nome, ab);
      return ab;
    })();
    p.catch(() => { this.pacotes.delete(nome); this.prontos.delete(nome); });
    this.pacotes.set(nome, p);
    const extras = [...this.pacotes.keys()].filter(n => n !== 'comum' && n !== nome);
    while (extras.length > 3) { const n = extras.shift(); this.pacotes.delete(n); this.prontos.delete(n); }
    return p;
  },
  /* Começa a buscar o pacote de uma atividade (ex.: "ani-45-03" → "ani-45") antes da primeira fala. */
  preparar(id) {
    if (!this.indice) return;
    const nome = id === 'comum' ? 'comum' : String(id).split('-').slice(0, 2).join('-');
    if (!this.indice.p.includes(nome)) return;
    if (nome !== 'comum') this.atual = nome;
    this.carregar(nome).catch(() => { });
  },
  async bytes(k) {
    if (this.mapa[k]) return base64ParaBytes(this.mapa[k]).buffer;
    const locais = this.indice && this.indice.k[k];
    if (!locais) throw new Error('sem gravação');
    const P = this.indice.p;
    const loc = locais.find(l => this.prontos.has(P[l[0]])) || locais.find(l => P[l[0]] === this.atual)
      || locais.find(l => P[l[0]] === 'comum') || locais[0];
    /* Se o pacote demorar (internet lenta), esta fala sai na voz do aparelho; o download continua. */
    const ab = await comPrazo(this.carregar(P[loc[0]]), 4000);
    return ab.slice(loc[1], loc[1] + loc[2]);
  },
  async buffer(k) {
    if (this.buffers.has(k)) return this.buffers.get(k);
    const ctx = Som.ctx; if (!ctx) throw new Error('sem áudio');
    const dados = await this.bytes(k);
    const buf = await new Promise((ok, falha) => { const p = ctx.decodeAudioData(dados, ok, falha); if (p && p.catch) p.catch(falha); });
    this.buffers.set(k, buf);
    if (this.buffers.size > 60) this.buffers.delete(this.buffers.keys().next().value);
    return buf;
  },
  /* Toca as partes em sequência; devolve false se não deu para tocar (para cair na síntese). */
  async tocar(segs, vivo) {
    try {
      const ctx = Som.ctx;
      if (!ctx) return false;
      /* Fora de um toque o iOS pode não acordar o áudio: espera pouco e, se não acordar, a fala sai na voz do aparelho. */
      if (ctx.state !== 'running') await comPrazo(ctx.resume(), 1200);
      if (ctx.state !== 'running') return false;
      const bufs = [];
      for (const sg of segs) bufs.push(await this.buffer(this.chave(sg.t, sg.lang)));
      for (const b of bufs) {
        if (!vivo()) return true;
        await new Promise(fim => {
          const f = ctx.createBufferSource(); f.buffer = b; f.connect(ctx.destination);
          let feito = false; const acabar = () => { if (!feito) { feito = true; clearTimeout(reserva); fim(); } };
          const reserva = setTimeout(acabar, b.duration * 1000 + 400);
          f.onended = acabar; this.fonte = f; f._acabar = acabar; f.start(0);
        });
        if (vivo()) await esperar(120);
      }
      return true;
    } catch (e) { return false; }
  },
  parar() { const f = this.fonte; this.fonte = null; if (f) { try { f.stop(); } catch (e) { } if (f._acabar) f._acabar(); } },
  /* Registro das frases faladas (para conferir o roteiro de gravação nos testes). */
  ouvidas: new Map(),
  anotar(segs) { segs.forEach(sg => this.ouvidas.set(this.chave(sg.t, sg.lang), { texto: sg.t, lang: sg.lang })); }
};

/* ---------- Voz sintetizada do aparelho ----------
   O Safari só oferece as vozes pré-instaladas, e em alguns aparelhos lista primeiro vozes caricatas
   (Eddy, Flo, Vovó, Rocko, Shelley...). Elas nunca são escolhidas automaticamente.
   Sem uma voz natural na lista, o jogo deixa o aparelho usar a voz padrão do idioma. */
const VOZES_CARICATAS = /^(eddy|flo|grandma|grandpa|vov[óô]|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|kathy|fred|deranged|hysterical|princess|pipe organ)\b/i;
const URI_CARICATA = /eloquence|speech\.synthesis\.voice\.(albert|bahh|bells|boing|bubbles|cellos|deranged|goodnews|badnews|hysterical|organ|princess|trinoids|whisper|zarvox|superstar|jester|wobble|junior|ralph|kathy|fred)/i;
const NOMES_NATURAIS = /luciana|felipe|fernanda|francisca|thalita|antonio|ant[ôo]nio|brenda|leila|let[íi]cia|manuela|yara|giovanna|google portugu[eê]s|samantha|ava|allison|susan|karen|moira|tessa|zoe|evan|nathan|joelle|google us english|aria|jenny|guy/i;

const Voz = {
  vozPt: null, vozEn: null, temSintese: !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function', vozesCarregadas: false, seq: 0,
  lista: [],
  get ligada() { return EST.config.voz; },
  caricata(v) { return VOZES_CARICATAS.test((v.name || '').trim()) || URI_CARICATA.test(v.voiceURI || ''); },
  nota(v) {
    if (this.caricata(v)) return -100;
    const n = (v.name || '') + ' ' + (v.voiceURI || '');
    let p = 0;
    if (/premium|enhanced|aprimorad|melhorad|natural|neural|online|siri/i.test(n)) p += 6;
    if (NOMES_NATURAIS.test(v.name || '')) p += 4;
    if (/luciana|francisca|thalita|fernanda|samantha|ava|aria|jenny/i.test(v.name || '')) p += 1;
    if (v.localService) p += 1;
    return p;
  },
  doIdioma(pref) {
    return this.lista.filter(v => (v.lang || '').replace('_', '-').toLowerCase().startsWith(pref));
  },
  /* Vozes aceitáveis de um idioma, da melhor para a pior (sem as caricatas). */
  opcoes(lang) {
    const pref = lang && lang.startsWith('en') ? 'en' : 'pt';
    let l = this.doIdioma(pref === 'pt' ? 'pt-br' : 'en-us');
    if (!l.length) l = this.doIdioma(pref);
    return l.filter(v => !this.caricata(v)).sort((a, b) => this.nota(b) - this.nota(a));
  },
  escolher() {
    const pedida = EST.config.vozNome;
    const pt = this.opcoes('pt-BR');
    this.vozPt = (pedida && pt.find(v => (v.voiceURI || v.name) === pedida)) || pt[0] || null;
    this.vozEn = this.opcoes('en-US')[0] || null;
  },
  iniciar() {
    Gravacoes.iniciar();
    if (!this.temSintese) return;
    const carregar = () => {
      try { this.lista = speechSynthesis.getVoices() || []; } catch (e) { this.lista = []; }
      if (this.lista.length) this.vozesCarregadas = true;
      this.escolher();
    };
    carregar();
    try { speechSynthesis.addEventListener('voiceschanged', carregar); } catch (e) { try { speechSynthesis.onvoiceschanged = carregar; } catch (_) { } }
  },
  /* Dentro do primeiro toque: o Safari só libera a fala depois de uma interação. */
  destravar() {
    if (!this.temSintese) return;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch (e) { }
  },
  /* Há voz utilizável? Sem voz, o jogo mostra a instrução escrita para o adulto ler. */
  disponivel(lang) {
    if (!this.ligada) return false;
    if (Gravacoes.total) return true;
    if (!this.temSintese) return false;
    /* Lista já carregada e nenhuma voz do idioma: melhor mostrar a instrução escrita. */
    if (this.vozesCarregadas) return this.doIdioma(lang && lang.startsWith('en') ? 'en' : 'pt').length > 0;
    return true;
  },
  /* Velocidade e tom: um pouco mais devagar e um pouco mais agudo que o padrão soa mais acolhedor sem virar caricatura. */
  ritmo() { return EST.config.vozRitmo === 'devagar' ? 0.8 : 0.94; },
  /* texto pode ser uma frase ou uma lista de partes; cada parte vira trechos por idioma (cada trecho é uma gravação). */
  falar(texto, lang) {
    lang = lang || 'pt-BR';
    const segs = (Array.isArray(texto) ? texto : [texto]).filter(t => t != null && String(t).trim())
      .flatMap(t => segmentosFala(t, lang));
    const id = ++this.seq;
    const vivo = () => id === this.seq;
    Gravacoes.parar();
    return new Promise(resolve => {
      const fim = () => { if (vivo()) Mascote.calar(); resolve(); };
      if (!segs.length || !this.disponivel(lang)) { setTimeout(fim, 30); return; }
      Gravacoes.anotar(segs);
      if (Gravacoes.total && segs.every(sg => Gravacoes.tem(sg.t, sg.lang))) {
        try { if (this.temSintese) speechSynthesis.cancel(); } catch (e) { }
        Mascote.falar();
        Gravacoes.tocar(segs, vivo).then(ok => { if (ok || !vivo()) fim(); else this.sintetizar(segs, id, fim); });
        return;
      }
      this.sintetizar(segs, id, fim);
    });
  },
  /* Junta trechos seguidos do mesmo idioma e fala em fila (uma fala por idioma). */
  sintetizar(segs, id, fim) {
    if (!this.temSintese) { setTimeout(fim, 30); return; }
    try {
      const blocos = [];
      segs.forEach(sg => { const u = blocos[blocos.length - 1]; if (u && u.lang === sg.lang) u.t += ' ' + sg.t; else blocos.push({ t: sg.t, lang: sg.lang }); });
      const ocupada = speechSynthesis.speaking || speechSynthesis.pending;
      speechSynthesis.cancel();
      let feito = false;
      const total = blocos.reduce((n, b) => n + b.t.length, 0);
      const acabar = () => { if (!feito) { feito = true; clearTimeout(reserva); fim(); } };
      /* O Safari às vezes não dispara onend: um tempo de reserva evita travar. */
      const reserva = setTimeout(acabar, 1500 + total * 100 + blocos.length * 400);
      const falas = blocos.map((b, k) => {
        const u = new SpeechSynthesisUtterance(pronuncia(b.t, b.lang));
        u.lang = b.lang;
        const v = b.lang.startsWith('en') ? this.vozEn : this.vozPt;
        if (v) u.voice = v;
        u.rate = this.ritmo() * (b.lang.startsWith('en') ? 0.95 : 1); u.pitch = 1.08;
        if (k === blocos.length - 1) { u.onend = acabar; u.onerror = acabar; }
        if (k === 0) u.onstart = () => { if (id === this.seq) Mascote.falar(); };
        return u;
      });
      const falarTudo = () => { if (id === this.seq) falas.forEach(u => speechSynthesis.speak(u)); };
      /* No Safari, falar logo depois de cancelar às vezes perde a fala: espera um instante. */
      if (ocupada) setTimeout(falarTudo, 70); else falarTudo();
      Mascote.falar();
    } catch (e) { fim(); }
  },
  parar() { this.seq++; Gravacoes.parar(); try { if (this.temSintese) speechSynthesis.cancel(); } catch (e) { } Mascote.calar(); }
};

/* =====================================================================
   APRESENTAÇÃO — PERSONAGEM-GUIA, ÍCONES E CATEGORIAS
   Mascote: o coelho Léo (original: pelo branco, orelha direita com a ponta dobrada), de corpo inteiro, esguio, de orelhas grandes, acenando.
   A bandana usa a cor da categoria. Os degradês r-coelho-* e r-leo-* ficam nas definições globais (33e).
   ===================================================================== */
const LEO_T = '#9A8D82';            // traço do pelo
const LEO_PELO = 'url(#r-coelho-pelo)';
const LEO_OE = 'M49 45 C41 36 32 16 35 6 C37 -0.5 46 -0.5 49.5 6 C54 17 57 32 57 43Z';
const LEO_OE_D = 'M49.6 39 C44 31 38.5 17 40 9.6 C41 6 45 6 46.5 9.6 C49.5 18 52.5 31 53 38.5Z';
const LEO_OD = 'M63 43 C63 32 67 18 74 8 C77.5 3 84.5 2.5 87.5 7 C90.5 12.5 87.5 25 82.5 34 C79 40 75.5 44 73 45.5Z';
const LEO_OD_D = 'M67.5 39 C67.5 30 71 19.5 76 12 C78.2 9 81.8 9 83 12.5 C84 18 81 26.5 77.6 33.5 C75.5 37.5 73.5 40.5 71.5 42Z';
const LEO_OD_P = 'M76 8.5 C80.5 1.5 91 0.8 96.5 6.5 C100.5 10.5 101 18 98 23.5 C96.3 25.8 93.5 24.6 93 21.8 C91.5 16.5 87.5 13 82 13.6Z';
const LEO_CAB = 'M60 40 C76 40 86 49 87 61 C88 64.5 90.5 65.5 92 68 C89.5 68.8 89 70.2 89.8 72.6 C87 72.4 86 73.8 85.8 76 C80.5 83 71 86.5 60 86.5 C49 86.5 39.5 83 34.2 76 C34 73.8 33 72.4 30.2 72.6 C31 70.2 30.5 68.8 28 68 C29.5 65.5 32 64.5 33 61 C34 49 44 40 60 40Z';
const LEO_CORPO = 'M60 83 C69.5 83 75 91 75 101 C75 111 69 116.5 60 116.5 C51 116.5 45 111 45 101 C45 91 50.5 83 60 83Z';
const LEO_BANDA = 'M43.5 86 C50 91 70 91 76.5 86 L77.6 90.4 C70 95.6 50 95.6 42.4 90.4Z';
const LEO_PONTA = 'M50.5 92.6 C56 94.6 64 94.6 69.5 92.6 L60.6 104.6 C60.3 105 59.7 105 59.4 104.6Z';
const LEO_olho = (x) => `<ellipse cx="${x}" cy="62" rx="6.3" ry="7.4" fill="#fff" stroke="rgba(110,98,88,.5)" stroke-width=".8"/><circle cx="${x + .5}" cy="63" r="4.7" fill="url(#r-leo-iris)"/><circle cx="${x + .5}" cy="63" r="2.4" fill="#10162B"/><circle cx="${x + 2.2}" cy="60.6" r="1.6" fill="#fff"/>`;
const LEO_pe = (x, s) => `<ellipse cx="${x}" cy="114.4" rx="8.6" ry="4.9" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.1"/><path d="M${x + s * 3.2} 111.4 v3.2 M${x + s * 5.6} 112.2 v2.8" stroke="${LEO_T}" stroke-width="1" stroke-linecap="round" opacity=".7"/>`;
const Mascote = {
  svg(classe) {
  return `<svg class="mascote ${classe || ''}" viewBox="0 0 120 120" aria-hidden="true">
<g class="rabo"><circle cx="42" cy="109.5" r="5.2" fill="#fff" stroke="${LEO_T}" stroke-width="2"/></g>
<g class="orelha-e">
 <path d="${LEO_OE}" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.2" stroke-linejoin="round"/>
 <path d="${LEO_OE_D}" fill="url(#r-leo-orelha)"/>
 <path d="M45 35 C42 27 40.4 18 41.2 12" stroke="rgba(255,255,255,.7)" stroke-width="1.6" fill="none" stroke-linecap="round"/>
 <path d="${LEO_OE}" fill="url(#r-coelho-orelha)"/>
</g>
<g class="orelha-d">
 <path d="${LEO_OD}" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.2" stroke-linejoin="round"/>
 <path d="${LEO_OD_D}" fill="url(#r-leo-orelha)"/>
 <path d="${LEO_OD}" fill="url(#r-coelho-orelha)"/>
 <path d="${LEO_OD_P}" fill="#F1ECE7" stroke="${LEO_T}" stroke-width="2.2" stroke-linejoin="round"/>
 <path d="M82.5 7.6 C86.8 5.4 92 6.6 94.8 10" stroke="rgba(255,255,255,.8)" stroke-width="1.5" fill="none" stroke-linecap="round"/>
</g>
<path d="${LEO_CORPO}" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.2"/>
<ellipse cx="60" cy="103.5" rx="8.6" ry="9.4" fill="#fff"/>
<path d="${LEO_CORPO}" fill="url(#r-coelho-vol)"/>
<g class="pe">${LEO_pe(50.4, -1)}${LEO_pe(69.6, 1)}</g>
<g class="braco-e"><path d="M49.6 90.6 C44.6 92.2 41.6 98.4 42.6 104 C43.3 107.6 47.6 108 49.2 105 C50.9 101.6 51.7 96 51.5 91.8Z" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.1" stroke-linejoin="round"/><path d="M45 104.2 v2.2 M47.4 104.6 v2.2" stroke="${LEO_T}" stroke-width="1" stroke-linecap="round" opacity=".7"/></g>
<g class="braco-d"><path d="M70.2 92.6 C73.8 89.2 78.4 85.8 82.4 83.5 C86.3 81.7 90.2 85.1 88.6 89 C86 93.5 80 97.3 73.8 99.3Z" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.1" stroke-linejoin="round"/><path d="M84.2 83.5 l1.5 2 M86.8 84.4 l.9 2.2" stroke="${LEO_T}" stroke-width="1" stroke-linecap="round" opacity=".7"/></g>
<g class="lenco">
 <path d="${LEO_PONTA}" style="fill:var(--cat,#FF6B4A)" stroke="rgba(0,0,0,.3)" stroke-width="1.2" stroke-linejoin="round"/><path d="${LEO_PONTA}" fill="#000" opacity=".1"/>
 <path d="M54.4 96.4 L65.6 96.4" stroke="rgba(255,255,255,.75)" stroke-width="1.2" stroke-linecap="round"/><path d="M57 99.8 L63 99.8" stroke="rgba(255,255,255,.75)" stroke-width="1.2" stroke-linecap="round"/>
 <path d="${LEO_BANDA}" style="fill:var(--cat,#FF6B4A)" stroke="rgba(0,0,0,.3)" stroke-width="1.2" stroke-linejoin="round"/><path d="${LEO_BANDA}" fill="url(#r-leo-pano)"/>
</g>
<ellipse cx="60" cy="87.4" rx="14.5" ry="3" fill="#3a2a1a" opacity=".16"/>
<path d="${LEO_CAB}" fill="${LEO_PELO}" stroke="${LEO_T}" stroke-width="2.3" stroke-linejoin="round"/>
<path d="M51.6 43.4 Q51.6 35.6 56.6 40.2 Q57.6 32.4 62.6 39.6 Q66 34.4 68.6 42.8 Q60 46.4 51.6 43.4Z" fill="#fff" stroke="${LEO_T}" stroke-width="1.6" stroke-linejoin="round"/>
<path d="${LEO_CAB}" fill="url(#r-coelho-vol)"/>
<ellipse cx="43.5" cy="50.5" rx="6.6" ry="3.2" fill="rgba(255,255,255,.85)" transform="rotate(-34 43.5 50.5)"/>
<g stroke="#7A6D62" stroke-width="2.4" fill="none" stroke-linecap="round"><path d="M43.6 52.6 Q49.4 50 55.4 52.8"/><path d="M64.6 52.8 Q70.6 50 76.4 52.6"/></g>
<g class="olho-aberto">${LEO_olho(50)}${LEO_olho(70)}
 <g stroke="#1E2A4A" stroke-width="1.7" fill="none" stroke-linecap="round"><path d="M43.8 59.6 Q50 53.8 56.2 59.6"/><path d="M63.8 59.6 Q70 53.8 76.2 59.6"/></g></g>
<g class="olho-fechado" stroke="#1E2A4A" stroke-width="2.8" fill="none" stroke-linecap="round"><path d="M44 63.4 Q50 68 56 63.4"/><path d="M64 63.4 Q70 68 76 63.4"/></g>
<ellipse cx="54.7" cy="76" rx="6.4" ry="4.8" fill="#fff" stroke="rgba(150,138,126,.4)" stroke-width=".9"/><ellipse cx="65.3" cy="76" rx="6.4" ry="4.8" fill="#fff" stroke="rgba(150,138,126,.4)" stroke-width=".9"/>
<g fill="${LEO_T}" opacity=".75"><circle cx="51.6" cy="75" r=".6"/><circle cx="53.4" cy="77" r=".6"/><circle cx="50.8" cy="77.4" r=".6"/><circle cx="68.4" cy="75" r=".6"/><circle cx="66.6" cy="77" r=".6"/><circle cx="69.2" cy="77.4" r=".6"/></g>
<g stroke="${LEO_T}" stroke-width="1.1" stroke-linecap="round" opacity=".75"><path d="M47.4 74.6 L36.6 72.2 M47.4 77.4 L36.6 79.2"/><path d="M72.6 74.6 L83.4 72.2 M72.6 77.4 L83.4 79.2"/></g>
<path d="M56.6 70.2 Q60 68.4 63.4 70.2 Q62.4 73.6 60 74.4 Q57.6 73.6 56.6 70.2Z" fill="#D9808A" stroke="#A85561" stroke-width="1"/><ellipse cx="58.9" cy="70.7" rx="1.3" ry=".65" fill="#fff" opacity=".7"/>
<g class="boca-fechada"><path d="M58 77.6 h4 v2.7 a.9 .9 0 0 1 -.9 .9 h-2.2 a.9 .9 0 0 1 -.9 -.9Z" fill="#fff" stroke="rgba(110,98,88,.7)" stroke-width=".7"/><path d="M60 77.8 v3.2" stroke="rgba(110,98,88,.6)" stroke-width=".6"/><g stroke="#1E2A4A" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M60 74.4 V77"/><path d="M55.2 77.4 Q57.6 80.4 60 77 Q63.2 81 67.8 76"/></g></g>
<g class="boca-aberta"><path d="M60 74.4 V76.6" stroke="#1E2A4A" stroke-width="2" stroke-linecap="round"/><path d="M54.6 77.2 Q60 86.6 65.4 77.2 Q60 78.8 54.6 77.2Z" fill="#7A2E2E" stroke="#1E2A4A" stroke-width="1" stroke-linejoin="round"/><rect x="58" y="77.8" width="1.9" height="2.7" rx=".5" fill="#fff"/><rect x="60.1" y="77.8" width="1.9" height="2.7" rx=".5" fill="#fff"/><path d="M57.6 82 Q60 83.8 62.4 82 Q60 80.8 57.6 82Z" fill="#F08A8A"/></g>
</svg>`;
  },
  el(classe) { return deSvg(this.svg(classe)); },
  falar() { $$('.mascote').forEach(b => b.classList.add('falando')); },
  calar() { $$('.mascote').forEach(b => b.classList.remove('falando')); },
  festejar() { $$('.mascote').forEach(b => { b.classList.remove('feliz'); b.getBoundingClientRect(); b.classList.add('feliz'); }); }
};

const TINTA = '#1C1C1E';
/* Ícones no estilo de símbolos do sistema: traço arredondado; cor padrão = cor do texto (currentColor). */
function icone(nome, c) {
  c = c || 'currentColor';
  const st = (w) => `stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const seta = r => `<g transform="rotate(${r} 32 32)"><path d="M32 52 V14" ${st(8)}/><path d="M15 30 L32 12 L49 30" ${st(8)}/></g>`;
  const p = {
    casa: `<path d="M9 30 L32 10 L55 30" ${st(6)}/><path d="M15 26 V52 a3 3 0 0 0 3 3 H27 V40 H37 V55 H46 a3 3 0 0 0 3 -3 V26" fill="${c}"/>`,
    voltar: `<path d="M39 12 L19 32 L39 52" ${st(7)}/>`,
    som: `<path d="M8 25 H18 L32 13 V51 L18 39 H8 Z" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><path d="M41 23 Q47 32 41 41 M48 16 Q60 32 48 48" ${st(5)}/>`,
    album: `<rect x="12" y="7" width="40" height="50" rx="8" fill="${c}"/><path d="M32 18 L35.2 25 L42.6 25.6 L37 30.5 L38.8 38 L32 34 L25.2 38 L27 30.5 L21.4 25.6 L28.8 25Z" fill="#fff"/><rect x="20" y="45" width="24" height="4" rx="2" fill="#fff" opacity=".75"/>`,
    cadeado: `<rect x="13" y="28" width="38" height="28" rx="8" fill="${c}"/><path d="M21 28 V21 a11 11 0 0 1 22 0 V28" ${st(6)}/>`,
    play: `<path d="M20 12 Q20 8 24 10 L52 29 Q55 32 52 35 L24 54 Q20 56 20 52 Z" fill="${c}"/>`,
    apagar: `<path d="M24 14 H52 a4 4 0 0 1 4 4 V46 a4 4 0 0 1 -4 4 H24 L8 32 Z" fill="${c}"/><path d="M31 25 L45 39 M45 25 L31 39" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`,
    grade: `<rect x="9" y="9" width="20" height="20" rx="6" fill="${c}"/><rect x="35" y="9" width="20" height="20" rx="6" fill="${c}"/><rect x="9" y="35" width="20" height="20" rx="6" fill="${c}"/><rect x="35" y="35" width="20" height="20" rx="6" fill="${c}"/>`,
    refazer: `<path d="M48 36 A17 17 0 1 1 40 18" ${st(6)}/><path d="M34 8 L44 18 L33 26" ${st(6)}/>`,
    check: `<path d="M14 33 L27 46 L50 20" ${st(8)}/>`,
    fechar: `<path d="M18 18 L46 46 M46 18 L18 46" ${st(7)}/>`,
    estrela: `<path d="M32 6 L39.6 22.6 L57.6 24.6 L44.2 36.8 L48 54.6 L32 45.4 L16 54.6 L19.8 36.8 L6.4 24.6 L24.4 22.6Z" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`,
    cima: seta(0), direita: seta(90), baixo: seta(180), esquerda: seta(270),
    /* ícones das mecânicas */
    tocar: `<circle cx="32" cy="32" r="9" fill="${c}"/><circle cx="32" cy="32" r="20" ${st(5)}/>`,
    classificar: `<path d="M10 38 H54 V50 a5 5 0 0 1 -5 5 H15 a5 5 0 0 1 -5 -5 Z" fill="${c}"/><path d="M32 8 V30 M22 20 L32 30 L42 20" ${st(6)}/>`,
    ligar: `<circle cx="14" cy="18" r="7" fill="${c}"/><circle cx="50" cy="46" r="7" fill="${c}"/><path d="M14 18 L50 46" ${st(5)}/>`,
    memoria: `<rect x="7" y="13" width="24" height="38" rx="6" fill="${c}"/><rect x="35" y="13" width="24" height="38" rx="6" ${st(5)}/>`,
    montar: `<rect x="5" y="22" width="16" height="20" rx="5" fill="${c}"/><rect x="24" y="22" width="16" height="20" rx="5" fill="${c}"/><rect x="43" y="22" width="16" height="20" rx="5" ${st(4)} stroke-dasharray="4 4"/>`,
    tracar: `<path d="M10 50 C20 10 44 10 54 50" ${st(6)} stroke-dasharray="2 9"/><circle cx="10" cy="50" r="7" fill="${c}"/>`,
    contar: `<circle cx="15" cy="22" r="7" fill="${c}"/><circle cx="32" cy="22" r="7" fill="${c}"/><circle cx="49" cy="22" r="7" fill="${c}"/><circle cx="23" cy="42" r="7" fill="${c}"/><circle cx="41" cy="42" r="7" fill="${c}"/>`,
    sequencia: `<circle cx="11" cy="32" r="8" fill="${c}"/><rect x="24" y="24" width="16" height="16" rx="4" fill="${c}"/><circle cx="53" cy="32" r="8" ${st(4)} stroke-dasharray="3 3"/>`,
    programar: `<path d="M8 42 H30 V20" ${st(6)}/><path d="M22 24 L30 12 L38 24Z" fill="${c}"/><path d="M38 46 H54" ${st(6)}/><path d="M50 38 L60 46 L50 54Z" fill="${c}"/>`
  };
  return `<svg class="ic" viewBox="0 0 64 64" aria-hidden="true">${p[nome] || ''}</svg>`;
}

/* ---------- Categorias: nome, cor (com degradê do ícone), etapa de construção ---------- */
const CATEGORIAS = [
  { id: 'alfabetizacao', nome: 'Alfabetização', cor: '#FF6B4A', topo: '#FF9466', claro: '#FFEDE8', escuro: '#C2412A', etapa: 1 },
  { id: 'portugues', nome: 'Português', cor: '#EC4F8C', topo: '#FF7AAD', claro: '#FDE9F1', escuro: '#B3285F', etapa: 2 },
  { id: 'matematica', nome: 'Matemática', cor: '#0A7AFF', topo: '#4DA3FF', claro: '#E5F1FF', escuro: '#0058C2', etapa: 1 },
  { id: 'logica', nome: 'Lógica', cor: '#9B5CF0', topo: '#BC8CFF', claro: '#F2EBFE', escuro: '#6B34BD', etapa: 2 },
  { id: 'astronomia', nome: 'Astronomia', cor: '#4F4BD6', topo: '#7C78F2', claro: '#ECEBFB', escuro: '#3330A3', etapa: 2 },
  { id: 'animais', nome: 'Animais', cor: '#2DB45A', topo: '#52D27C', claro: '#E7F7EC', escuro: '#1D7F3E', etapa: 1 },
  { id: 'mundo', nome: 'O mundo', cor: '#14A3B8', topo: '#3FC7D8', claro: '#E3F6F9', escuro: '#0B7383', etapa: 3 },
  { id: 'brasil', nome: 'O Brasil', cor: '#F2B300', topo: '#FFD23F', claro: '#FFF6D9', escuro: '#9C7300', etapa: 3 },
  { id: 'ingles', nome: 'Inglês', cor: '#FF8A00', topo: '#FFB040', claro: '#FFF1E0', escuro: '#B35F00', etapa: 3 }
];
const CAT = {}; CATEGORIAS.forEach(c => { CAT[c.id] = c; });
const ETAPA_ATUAL = 3;

/* Glifo da categoria. Com corGlifo (ex.: '#fff') vira o símbolo branco do ícone de app. */
function iconeCategoria(id, corGlifo) {
  const c = corGlifo || (CAT[id] || {}).cor || TINTA, f = corGlifo ? (CAT[id] || {}).cor : '#fff';
  const t = (x, y, s, txt) => `<text x="${x}" y="${y}" font-size="${s}" font-weight="800" text-anchor="middle" font-family="ui-rounded,system-ui,sans-serif" fill="${c}">${txt}</text>`;
  const p = {
    alfabetizacao: t(50, 70, 56, 'Aa'),
    portugues: `<path d="M14 18 H86 a6 6 0 0 1 6 6 V62 a6 6 0 0 1 -6 6 H44 L26 84 V68 H14 a6 6 0 0 1 -6 -6 V24 a6 6 0 0 1 6 -6Z" fill="${c}"/><rect x="24" y="32" width="52" height="7" rx="3.5" fill="${f}"/><rect x="24" y="46" width="34" height="7" rx="3.5" fill="${f}"/>`,
    matematica: `<g stroke="${c}" stroke-width="9" stroke-linecap="round"><path d="M30 14 V46 M14 30 H46 M56 30 H86 M18 62 L42 86 M42 62 L18 86 M56 68 H86 M56 82 H86"/></g>`,
    logica: `<path d="M18 30 H38 A10 10 0 1 1 58 30 H78 V50 A10 10 0 1 0 78 70 V88 H18Z" fill="${c}"/>`,
    astronomia: `<circle cx="46" cy="54" r="23" fill="${c}"/><ellipse cx="46" cy="54" rx="41" ry="11" fill="none" stroke="${c}" stroke-width="6" transform="rotate(-20 46 54)"/><path d="M80 10 L83 19 L92 20 L85 26 L87 35 L80 30 L73 35 L75 26 L68 20 L77 19Z" fill="${c}"/>`,
    animais: `<ellipse cx="50" cy="66" rx="22" ry="19" fill="${c}"/><ellipse cx="24" cy="44" rx="9" ry="12" fill="${c}"/><ellipse cx="40" cy="26" rx="9" ry="12" fill="${c}"/><ellipse cx="60" cy="26" rx="9" ry="12" fill="${c}"/><ellipse cx="76" cy="44" rx="9" ry="12" fill="${c}"/>`,
    mundo: `<circle cx="50" cy="50" r="37" fill="none" stroke="${c}" stroke-width="7"/><ellipse cx="50" cy="50" rx="15" ry="37" fill="none" stroke="${c}" stroke-width="5"/><path d="M13 50 H87 M19 31 H81 M19 69 H81" stroke="${c}" stroke-width="5"/>`,
    brasil: `<rect x="10" y="22" width="80" height="56" rx="8" fill="none" stroke="${c}" stroke-width="6"/><path d="M50 30 L80 50 L50 70 L20 50Z" fill="${c}"/><circle cx="50" cy="50" r="10" fill="${f}"/>`,
    ingles: `<path d="M14 16 H86 a6 6 0 0 1 6 6 V60 a6 6 0 0 1 -6 6 H44 L26 82 V66 H14 a6 6 0 0 1 -6 -6 V22 a6 6 0 0 1 6 -6Z" fill="${c}"/>${t(50, 52, 28, `<tspan fill="${f}">Hi!</tspan>`)}`
  };
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${p[id] || ''}</svg>`;
}
function aplicarCorCategoria(id) {
  const c = CAT[id], r = document.documentElement.style;
  if (!c) { ['--cat', '--cat-topo', '--cat-claro', '--cat-escuro'].forEach(k => r.removeProperty(k)); return; }
  r.setProperty('--cat', c.cor); r.setProperty('--cat-topo', c.topo); r.setProperty('--cat-claro', c.claro); r.setProperty('--cat-escuro', c.escuro);
}

/* =====================================================================
   APRESENTAÇÃO — ELEMENTOS VISUAIS
   Traduz as cadeias do conteúdo ("emoji:🐶", "txt:BO", "ilu:onca"...) em elementos.
   Tipos aceitos:
     emoji:🐶[:p]          caractere do sistema (":p" = desenhado menor)
     txt:BOLA | num:23     texto ou numeral grande
     ilu:onca              ilustração SVG própria (lista ILU abaixo)
     forma:circulo:azul    círculo, quadrado, triangulo, retangulo
     grupo:🍎:5            quantidade de objetos iguais
     relogio:3:30          relógio de ponteiros
     dinheiro:n5,m1,m0.50  cédulas (n) e moedas (m), esquemáticas
     dezena:2:3            material dourado: barras de dez e cubinhos
   ===================================================================== */
const CORES_NOMES = { vermelho: '#E5484D', azul: '#3D8BFD', amarelo: '#F5C400', verde: '#2FAE6A', roxo: '#8B6CEF',
  laranja: '#FF8F1F', rosa: '#F06FA8', marrom: '#9A6B44', preto: '#1E2A4A', branco: '#FFFFFF' };
const FORMAS_NOMES = { circulo: 'círculo', quadrado: 'quadrado', triangulo: 'triângulo', retangulo: 'retângulo', losango: 'losango', estrela: 'estrela' };

function svgForma(f, cor, mod) {
  const c = CORES_NOMES[cor] || cor || '#3D8BFD';
  const k = mod === 'p' ? 0.62 : (+mod > 0 && +mod <= 1 ? +mod : 1), o = 50 - 50 * k;
  const g = (inner) => `<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(${o} ${o}) scale(${k})" stroke="rgba(0,0,0,.18)" stroke-width="3" stroke-linejoin="round">${inner}</g></svg>`;
  switch (f) {
    case 'circulo': return g(`<circle cx="50" cy="50" r="40" fill="${c}"/>`);
    case 'quadrado': return g(`<rect x="12" y="12" width="76" height="76" rx="4" fill="${c}"/>`);
    case 'triangulo': return g(`<path d="M50 10 L92 86 H8Z" fill="${c}"/>`);
    case 'retangulo': return g(`<rect x="4" y="26" width="92" height="48" rx="4" fill="${c}"/>`);
    case 'losango': return g(`<path d="M50 8 L92 50 L50 92 L8 50Z" fill="${c}"/>`);
    case 'estrela': { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 19 : 44; d += (i ? 'L' : 'M') + (50 + r * Math.cos(a)).toFixed(1) + ' ' + (53 + r * Math.sin(a)).toFixed(1) + ' '; } return g(`<path d="${d}Z" fill="${c}"/>`); }
    default: return g(`<circle cx="50" cy="50" r="40" fill="${c}"/>`);
  }
}

/* svgRelogio, svgDinheiro e svgDezena: ver 33e-arte.js */

/* Dinheiro esquemático: não reproduz o desenho oficial das cédulas e moedas. */
function valorDinheiro(lista) { return lista.reduce((s, it) => s + parseFloat(it.slice(1)), 0); }
/* ---------- Ilustrações próprias (provisórias, para revisão do ilustrador) ---------- */
const ILU_NOMES = { onca: 'onça-pintada', capivara: 'capivara', tucano: 'tucano', tamandua: 'tamanduá-bandeira',
  arara: 'arara-azul', mico: 'mico-leão-dourado', lobo: 'lobo-guará', tuiuiu: 'tuiuiú', boto: 'boto-cor-de-rosa',
  tatu: 'tatu-bola', agua: 'água', terra: 'terra', ceu: 'céu' };
/* Desenhos (com luz, volume e textura) em 33e-arte.js */
const ILU = {};
function svgIlu(k) { return `<svg viewBox="0 0 100 100" aria-hidden="true">${ILU[k] || ''}</svg>`; }

/* ---------- Leitura das cadeias ---------- */
function specDe(x) {
  if (x == null) return { v: '' };
  if (typeof x === 'string' || typeof x === 'number') return { v: String(x) };
  return Object.assign({}, x, { v: String(x.v) });
}
function partesSpec(v) { const i = v.indexOf(':'); return i < 0 ? ['txt', v] : [v.slice(0, i), v.slice(i + 1)]; }

/* Texto pronto para a voz sintética: símbolos viram palavras. */
const HORA_FALADA = { '1': 'uma', '2': 'duas', '12': 'doze' };
function falavel(t) {
  return String(t)
    .replace(/R\$\s?(\d+),(\d{2})/g, (_, r, c) => (+c === 0 ? (+r === 1 ? 'um real' : `${r} reais`) : +r ? `${r} ${+r === 1 ? 'real' : 'reais'} e ${+c} centavos` : `${+c} centavos`))
    .replace(/R\$\s?(\d+)/g, (_, r) => (+r === 1 ? 'um real' : `${r} reais`))
    .replace(/(\d+)¢/g, '$1 centavos')
    .replace(/(\d{1,2}):(\d{2})/g, (_, hh, mm) => {
      const hf = HORA_FALADA[String(+hh)] || String(+hh);
      if (+mm === 0) return +hh === 1 ? 'uma hora' : `${hf} horas`;
      if (+mm === 30) return `${hf} e meia`;
      return `${hf} e ${+mm}`;
    })
    .replace(/×/g, ' vezes ').replace(/[−–]/g, ' menos ').replace(/\+/g, ' mais ').replace(/=/g, ' é igual a ')
    .replace(/\s+/g, ' ').trim();
}
function nomeDe(x) {
  const s = specDe(x);
  if (s.nome) return s.nome;
  const [tipo, resto] = partesSpec(s.v);
  switch (tipo) {
    case 'txt': return falavel(resto === resto.toUpperCase() ? resto.toLowerCase() : resto);
    case 'num': return resto;
    case 'ilu': return ILU_NOMES[resto] || '';
    case 'forma': return FORMAS_NOMES[resto.split(':')[0]] || '';
    case 'relogio': { const [a, b] = resto.split(':'); return falavel(`${a}:${b}`); }
    case 'dinheiro': { const v = valorDinheiro(resto.split(',')); return falavel(Number.isInteger(v) ? `R$ ${v}` : `R$ ${Math.floor(v)},${String(Math.round((v % 1) * 100)).padStart(2, '0')}`); }
    case 'grupo': return resto.split(':')[1] || '';
    case 'dezena': { const [d, u] = resto.split(':'); return String(+d * 10 + +u); }
    default: {
      /* Nos esquemas, ":n" só liga os nomes no desenho; o nome falado é o do lugar destacado. */
      const k = tipo === 'sistema' ? '' : (tipo === 'mundo' || tipo === 'regioes' || tipo === 'estado') ? resto.split(':')[0] : resto;
      return (typeof NOMES_VISUAIS !== 'undefined' && NOMES_VISUAIS[tipo] && NOMES_VISUAIS[tipo][k]) || '';
    }
  }
}
function largoSpec(x) {
  const [tipo, resto] = partesSpec(specDe(x).v);
  return ((tipo === 'txt' || tipo === 'num') && [...resto].length > 3) || tipo === 'dinheiro' || tipo === 'dezena' || tipo === 'escala' || tipo === 'mundo' || tipo === 'regioes' || tipo === 'estado' || tipo === 'sistema' || tipo === 'balanca';
}

/* Grupo de objetos iguais em SVG: sempre cabe na caixa, em arranjo fácil de contar (como num dado). */
function svgGrupo(e, q) {
  const cols = q <= 3 ? Math.max(q, 1) : q === 4 ? 2 : q <= 6 ? 3 : q <= 8 ? 4 : 5;
  const rows = Math.max(1, Math.ceil(q / cols)), S = 50;
  let t = '';
  for (let i = 0; i < q; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const naLinha = r === rows - 1 ? q - cols * (rows - 1) : cols, desloca = (cols - naLinha) * S / 2;
    const f = typeof Fotos !== 'undefined' && Fotos.de(e);
    t += f ? `<image href="${f.src}" x="${desloca + c * S + 5}" y="${r * S + 5}" width="${S - 10}" height="${S - 10}" preserveAspectRatio="xMidYMid ${f.recorte ? 'meet' : 'slice'}"/>`
      : `<text x="${desloca + c * S + S / 2}" y="${r * S + S / 2}" font-size="40" text-anchor="middle" dominant-baseline="central">${e}</text>`;
  }
  return `<svg viewBox="0 0 ${cols * S} ${rows * S}" aria-hidden="true">${t}</svg>`;
}
/* Outros tipos visuais (astros, fases da Lua, cenas) se registram aqui: VISUAIS[tipo] = resto => '<svg…>' */
const VISUAIS = {};

function El(x) {
  const s = specDe(x);
  const [tipo, resto] = partesSpec(s.v);
  const el = h('span', { class: 'el', 'data-tipo': tipo });
  switch (tipo) {
    case 'emoji': {
      const [e, mod] = resto.split(':');
      /* Foto real, se houver. A silhueta (:s) só funciona com foto recortada, sem fundo; o par de uma silhueta
         (:r) também só vira foto se houver recorte, para que os dois lados combinem. */
      const f = typeof Fotos !== 'undefined' && Fotos.de(e);
      if (f && ((mod !== 's' && mod !== 'r') || f.recorte)) { el.appendChild(Fotos.el(f, s.nome, mod)); break; }
      el.appendChild(h('span', { class: 'el-emoji' + (mod === 'p' ? ' pequeno' : '') + (mod === 's' ? ' sombra' : ''), role: 'img', 'aria-label': s.nome || '' }, e));
      break;
    }
    case 'txt': case 'num': {
      const n = [...resto].length;
      el.appendChild(h('span', { class: 'el-texto ' + (n <= 1 ? 't1' : n <= 3 ? 't2' : n <= 9 ? 't3' : 't4') }, resto));
      break;
    }
    case 'ilu': {
      const f = typeof Fotos !== 'undefined' && Fotos.de('ilu:' + resto);
      if (f) el.appendChild(Fotos.el(f, s.nome || ILU_NOMES[resto], '', 'ilu-foto')); else el.appendChild(deSvg(svgIlu(resto)));
      break;
    }
    case 'forma': { const [f, cor, mod] = resto.split(':'); el.appendChild(deSvg(svgForma(f, cor, mod))); break; }
    case 'grupo': { const [e, n] = resto.split(':'); el.appendChild(deSvg(svgGrupo(e, +n || 0))); break; }
    case 'relogio': { const [a, b] = resto.split(':'); el.appendChild(deSvg(svgRelogio(a, b))); break; }
    case 'dinheiro': el.classList.add('largo'); el.appendChild(deSvg(svgDinheiro(resto.split(',')))); break;
    case 'dezena': { el.classList.add('largo'); const [d, u] = resto.split(':'); el.appendChild(deSvg(svgDezena(d, u))); break; }
    default:
      if (VISUAIS[tipo]) { if (['escala', 'mundo', 'regioes', 'estado', 'sistema', 'balanca'].includes(tipo)) el.classList.add('largo'); el.appendChild(deSvg(VISUAIS[tipo](resto))); break; }
      el.appendChild(h('span', { class: 'el-texto t3' }, resto));
  }
  if (s.legenda) { el.classList.add('com-leg'); el.appendChild(h('span', { class: 'legenda' }, s.legenda)); }
  return el;
}

/* =====================================================================
   APRESENTAÇÃO — VISUAIS DA ETAPA 2: astros, fases da Lua, tamanhos em escala e cenas de posição
     astro:terra            planetas, Sol e Plutão (desenhos esquemáticos, fora de escala)
     lua:crescente          fases da Lua vistas do Hemisfério Sul
     escala:terra-lua       comparação de tamanhos em escala real (diâmetros)
     pos:dentro             cena da bola dentro/fora da caixa, em cima/embaixo da mesa
   ===================================================================== */
const NOMES_VISUAIS = {
  astro: { sol: 'Sol', mercurio: 'Mercúrio', venus: 'Vênus', terra: 'Terra', marte: 'Marte', jupiter: 'Júpiter',
    saturno: 'Saturno', urano: 'Urano', netuno: 'Netuno', plutao: 'Plutão' },
  lua: { nova: 'lua nova', crescente: 'quarto crescente', cheia: 'lua cheia', minguante: 'quarto minguante' },
  escala: { 'terra-lua': 'a Terra e a Lua', 'jupiter-terra': 'Júpiter e a Terra', 'sol-terra': 'o Sol e a Terra' },
  pos: { cima: 'a bola em cima da mesa', baixo: 'a bola embaixo da mesa', dentro: 'a bola dentro da caixa', fora: 'a bola fora da caixa' }
};

/* Faixa horizontal de um disco (para as nuvens de Júpiter e Saturno), sem precisar de recorte. */
function faixaDisco(cx, cy, R, y1, y2, cor) {
  const x = y => Math.sqrt(Math.max(0, R * R - (y - cy) * (y - cy)));
  const a = x(y1), b = x(y2);
  return `<path d="M${(cx - a).toFixed(1)} ${y1} L${(cx + a).toFixed(1)} ${y1} A${R} ${R} 0 0 1 ${(cx + b).toFixed(1)} ${y2} L${(cx - b).toFixed(1)} ${y2} A${R} ${R} 0 0 1 ${(cx - a).toFixed(1)} ${y1}Z" fill="${cor}"/>`;
}
/* Desenhos dos astros em 33e-arte.js */
const ASTROS = {};
VISUAIS.astro = k => `<svg viewBox="0 0 100 100" aria-hidden="true">${(ASTROS[k] || ASTROS.terra)()}</svg>`;

/* Fases da Lua, escala, cenas de posição e noite: desenhadas em 33e-arte.js */
ILU_NOMES.noite = 'noite';

/* =====================================================================
   APRESENTAÇÃO — VISUAIS DA ETAPA 3: esquemas do mundo e das regiões do Brasil
   São ESQUEMAS em cartões, fora de escala e sem fronteiras (as fronteiras reais não são desenhadas de memória).
     mundo:africa        continente destacado (sem nomes)      mundo:africa:n  com nomes
     mundo:oc-atlantico  oceano destacado                      mundo::n        todos com nomes
     regioes:norte       região destacada (sem nomes)          regioes::n      todas com nomes
   ===================================================================== */
NOMES_VISUAIS.mundo = { '': 'mapa dos continentes e oceanos', africa: 'África', asia: 'Ásia', europa: 'Europa', oceania: 'Oceania', antartida: 'Antártida',
  'america-norte': 'América do Norte', 'america-sul': 'América do Sul', america: 'América',
  'oc-pacifico': 'Oceano Pacífico', 'oc-atlantico': 'Oceano Atlântico', 'oc-indico': 'Oceano Índico', 'oc-artico': 'Oceano Ártico', 'oc-antartico': 'Oceano Antártico' };
NOMES_VISUAIS.estado = { '': 'o mapa do Brasil com os estados', AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
NOMES_VISUAIS.regioes = { '': 'as cinco regiões do Brasil', norte: 'Região Norte', nordeste: 'Região Nordeste', 'centro-oeste': 'Região Centro-Oeste', sudeste: 'Região Sudeste', sul: 'Região Sul' };

const ESQ_TXT = 'font-family="ui-rounded,system-ui,sans-serif" font-weight="800" text-anchor="middle" dominant-baseline="central"';

VISUAIS.mundo = resto => {
  const [dest, flag] = (resto || '').split(':');
  const nomes = flag === 'n';
  /* Mais espaço entre as Américas e a Europa/África, para o Oceano Atlântico aparecer; oceanos desenhados por cima. */
  const C = [
    ['america-norte', 6, 12, 52, 36, '#F5A524', 'América do Norte'],
    ['america-sul', 34, 54, 32, 42, '#2FAE6A', 'América do Sul'],
    ['europa', 96, 12, 32, 24, '#3D8BFD', 'Europa'],
    ['africa', 96, 42, 36, 44, '#E5484D', 'África'],
    ['asia', 134, 10, 60, 48, '#8B6CEF', 'Ásia'],
    ['oceania', 156, 66, 38, 28, '#14A3B8', 'Oceania'],
    ['antartida', 26, 104, 150, 16, '#B8C4D6', 'Antártida']
  ];
  const O = [
    ['oc-pacifico', 16, 78, 'Pacífico', 13, 16], ['oc-atlantico', 81, 62, 'Atlântico', 13, 18], ['oc-indico', 144, 80, 'Índico', 11, 12],
    ['oc-artico', 100, 5, 'Ártico', 26, 4.6], ['oc-antartico', 100, 98.4, 'Antártico', 30, 4.4]
  ];
  const destacaCont = dest && !dest.startsWith('oc-');
  const aceso = id => !dest || dest === id || (dest === 'america' && id.startsWith('america'));
  let t = '<rect x="0" y="0" width="200" height="124" rx="10" fill="#DCEEFB"/>';
  C.forEach(([id, x, y, w, hh, cor, nm]) => {
    const on = destacaCont ? aceso(id) : true;
    t += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="7" fill="${on ? cor : '#E5E5EA'}" stroke="#fff" stroke-width="1.5"/>`;
    if (nomes) {
      /* Nome em uma ou duas linhas ("América / do Sul"), no maior tamanho que cabe no cartão. */
      const linhas = nm.includes(' do ') ? [nm.split(' do ')[0], 'do ' + nm.split(' do ')[1]] : [nm];
      const fs = Math.min(8.5, (w - 4) / (Math.max(...linhas.map(l => l.length)) * 0.56), (hh - 4) / (linhas.length * 1.2));
      linhas.forEach((l, k) => { t += `<text x="${x + w / 2}" y="${(y + hh / 2 + (k - (linhas.length - 1) / 2) * fs * 1.15).toFixed(1)}" font-size="${fs.toFixed(1)}" fill="#fff" ${ESQ_TXT}>${l}</text>`; });
    }
  });
  O.forEach(([id, x, y, nm, rx, ry]) => {
    if (dest === id) t += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#1E6FD9" opacity=".9"/>`;
    if (nomes || dest === id) t += `<text x="${x}" y="${y}" font-size="${nm.length > 7 ? 6.2 : 7}" fill="${dest === id ? '#fff' : '#1E6FD9'}" ${ESQ_TXT}>${nm}</text>`;
  });
  return `<svg viewBox="0 0 200 124" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</svg>`;
};

VISUAIS.regioes = resto => {
  const [dest, flag] = (resto || '').split(':');
  const nomes = flag === 'n';
  const R = [
    ['norte', 4, 4, 60, 48, '#2FAE6A', 'Norte'],
    ['nordeste', 68, 12, 48, 44, '#FF8F1F', 'Nordeste'],
    ['centro-oeste', 32, 56, 44, 30, '#E0A800', 'Centro-Oeste'],
    ['sudeste', 80, 60, 36, 30, '#3D8BFD', 'Sudeste'],
    ['sul', 50, 90, 38, 24, '#8B6CEF', 'Sul']
  ];
  let t = '';
  R.forEach(([id, x, y, w, hh, cor, nm]) => {
    const on = !dest || dest === id;
    t += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="8" fill="${on ? cor : '#E5E5EA'}" stroke="#fff" stroke-width="2"/>`;
    if (nomes) {
      /* "Centro-Oeste" em duas linhas; tamanho da letra ajustado à largura do cartão. */
      const linhas = nm.includes('-') ? [nm.split('-')[0] + '-', nm.split('-')[1]] : [nm];
      const fs = Math.min(9, (w - 4) / (Math.max(...linhas.map(l => l.length)) * .58), (hh - 4) / (linhas.length * 1.2));
      linhas.forEach((l, k) => { t += `<text x="${x + w / 2}" y="${(y + hh / 2 + (k - (linhas.length - 1) / 2) * fs * 1.15).toFixed(1)}" font-size="${fs.toFixed(1)}" fill="#fff" ${ESQ_TXT}>${l}</text>`; });
    }
  });
  return `<svg viewBox="0 0 120 118" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</svg>`;
};

/* =====================================================================
   APRESENTAÇÃO — FOTOS REAIS (opcionais)
   O build embute as fotos de src/fotos/ (com fotos.json: arquivo, autor, licença e fonte de cada uma).
   Chave: o próprio emoji (🦒) ou "ilu:nome". Quando há foto, ela aparece no lugar do desenho, do mesmo tamanho;
   sem foto, nada muda. Os créditos ficam na área dos responsáveis.
   ===================================================================== */
const Fotos = {
  mapa: {}, total: 0,
  iniciar() {
    try { const el = document.getElementById('fotos'); this.mapa = el ? (JSON.parse(el.textContent || '{}') || {}) : {}; }
    catch (e) { this.mapa = {}; }
    this.total = Object.keys(this.mapa).length;
    /* Uma regra de estilo por foto: os elementos só levam a classe (o conteúdo da imagem não se repete no HTML). */
    let css = '';
    Object.values(this.mapa).forEach(f => { css += `.foto-${f.id}{background-image:url("${f.src}")}\n`; });
    if (css) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }
  },
  de(chave) { return this.mapa[chave] || null; },
  /* Elemento com a foto: ocupa 1em × 1em, como um emoji (o encaixe reduz pelo tamanho da letra). */
  el(f, nome, mod, extra) {
    return h('span', { class: `el-emoji el-foto foto-${f.id}` + (f.recorte ? ' recorte' : '') + (mod === 'p' ? ' pequeno' : '') + (mod === 's' ? ' sombra' : '') + (extra ? ' ' + extra : ''),
      role: 'img', 'aria-label': nome || f.titulo || '' });
  }
};
Fotos.iniciar();

/* =====================================================================
   APRESENTAÇÃO — ARTE COM APARÊNCIA MAIS REAL
   Mesmas figuras de antes, desenhadas com luz vinda de cima à esquerda, volume (degradês), sombra no chão
   e textura leve (pelos, penas, crateras). Tudo em SVG embutido, sem imagens externas.
   Os degradês ficam num único <svg> de definições no documento e valem para qualquer forma (unidades relativas).
   ===================================================================== */
const DEFS_ARTE = `
<radialGradient id="r-coelho-pelo" cx="42%" cy="30%" r="78%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#F8F5F2"/><stop offset="1" stop-color="#E3DCD4"/></radialGradient>
<linearGradient id="r-coelho-orelha" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".10"/><stop offset=".45" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient>
<linearGradient id="r-coelho-vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".75" stop-color="#3a2a1a" stop-opacity=".04"/><stop offset="1" stop-color="#3a2a1a" stop-opacity=".16"/></linearGradient>
<radialGradient id="r-leo-iris" cx="42%" cy="34%" r="70%"><stop offset="0" stop-color="#4C6FD6"/><stop offset=".6" stop-color="#2B3A86"/><stop offset="1" stop-color="#19223F"/></radialGradient>
<linearGradient id="r-leo-orelha" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6CDC4"/><stop offset="1" stop-color="#E39C96"/></linearGradient>
<linearGradient id="r-leo-pano" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>
<radialGradient id="r-chao" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#1b1208" stop-opacity=".32"/><stop offset=".6" stop-color="#1b1208" stop-opacity=".12"/><stop offset="1" stop-color="#1b1208" stop-opacity="0"/></radialGradient>
<linearGradient id="r-volume" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".30"/></linearGradient>
<linearGradient id="r-volume-suave" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>
<linearGradient id="r-perna" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity=".10"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>
<radialGradient id="r-esfera" cx="34%" cy="30%" r="74%"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".3" stop-color="#fff" stop-opacity=".06"/><stop offset=".62" stop-color="#000" stop-opacity=".06"/><stop offset=".86" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>
<radialGradient id="r-atmosfera" cx="50%" cy="50%" r="50%"><stop offset=".86" stop-color="#9fd4ff" stop-opacity="0"/><stop offset=".95" stop-color="#9fd4ff" stop-opacity=".55"/><stop offset="1" stop-color="#9fd4ff" stop-opacity="0"/></radialGradient>
<radialGradient id="r-olho" cx="38%" cy="34%" r="70%"><stop offset="0" stop-color="#6b4a2e"/><stop offset=".55" stop-color="#2a1a0f"/><stop offset="1" stop-color="#0b0604"/></radialGradient>
<radialGradient id="r-olho-ambar" cx="40%" cy="38%" r="65%"><stop offset="0" stop-color="#f6cf5a"/><stop offset="1" stop-color="#b4781c"/></radialGradient>
<linearGradient id="r-madeira" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C38B55"/><stop offset=".5" stop-color="#A86F3D"/><stop offset="1" stop-color="#7E4F27"/></linearGradient>
<linearGradient id="r-galho" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a33"/><stop offset=".5" stop-color="#6a4224"/><stop offset="1" stop-color="#4a2c16"/></linearGradient>
<linearGradient id="r-bico-tucano" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC23A"/><stop offset=".35" stop-color="#FF9A1F"/><stop offset="1" stop-color="#E9650E"/></linearGradient>
<linearGradient id="r-azul-arara" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4A78E6"/><stop offset=".55" stop-color="#2A52C2"/><stop offset="1" stop-color="#1B3487"/></linearGradient>
<radialGradient id="r-ouro-mico" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="#FFC24A"/><stop offset=".6" stop-color="#F29A1E"/><stop offset="1" stop-color="#D2700E"/></radialGradient>
<linearGradient id="r-rosa-boto" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F9C6CF"/><stop offset=".55" stop-color="#F0A1B2"/><stop offset="1" stop-color="#D97A92"/></linearGradient>
<linearGradient id="r-carapaca" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2C08C"/><stop offset=".6" stop-color="#C69A62"/><stop offset="1" stop-color="#9E7443"/></linearGradient>
<linearGradient id="r-agua" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6CC3F5"/><stop offset=".5" stop-color="#2F8FDB"/><stop offset="1" stop-color="#1B5FAE"/></linearGradient>
<linearGradient id="r-ceu-dia" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4FA6F2"/><stop offset=".7" stop-color="#9ED3FB"/><stop offset="1" stop-color="#D3ECFF"/></linearGradient>
<linearGradient id="r-ceu-claro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE3FF"/><stop offset="1" stop-color="#EEF8FF"/></linearGradient>
<linearGradient id="r-ceu-noite" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1233"/><stop offset=".65" stop-color="#1D2456"/><stop offset="1" stop-color="#3A2F6B"/></linearGradient>
<linearGradient id="r-grama" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9BDB74"/><stop offset=".6" stop-color="#5DAE45"/><stop offset="1" stop-color="#3E8A33"/></linearGradient>
<linearGradient id="r-solo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A9764A"/><stop offset=".5" stop-color="#8A5A33"/><stop offset="1" stop-color="#6A4226"/></linearGradient>
<radialGradient id="r-nuvem" cx="45%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#F6F9FD"/><stop offset="1" stop-color="#D5DFEC"/></radialGradient>
<radialGradient id="r-sol" cx="45%" cy="42%" r="55%"><stop offset="0" stop-color="#FFFBE0"/><stop offset=".35" stop-color="#FFE27A"/><stop offset=".8" stop-color="#FFB21E"/><stop offset="1" stop-color="#F28A0C"/></radialGradient>
<radialGradient id="r-coroa" cx="50%" cy="50%" r="50%"><stop offset=".55" stop-color="#FFC93C" stop-opacity=".55"/><stop offset=".8" stop-color="#FFB21E" stop-opacity=".18"/><stop offset="1" stop-color="#FFB21E" stop-opacity="0"/></radialGradient>
<linearGradient id="r-term-dir" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#262B3B" stop-opacity="0"/><stop offset=".14" stop-color="#262B3B" stop-opacity=".9"/><stop offset="1" stop-color="#262B3B" stop-opacity=".96"/></linearGradient>
<linearGradient id="r-term-esq" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#262B3B" stop-opacity="0"/><stop offset=".14" stop-color="#262B3B" stop-opacity=".9"/><stop offset="1" stop-color="#262B3B" stop-opacity=".96"/></linearGradient>
<clipPath id="c-lua-foto"><circle cx="50" cy="50" r="40"/></clipPath>
<radialGradient id="r-brilho-lua" cx="50%" cy="50%" r="50%"><stop offset=".7" stop-color="#FFF4C8" stop-opacity=".45"/><stop offset="1" stop-color="#FFF4C8" stop-opacity="0"/></radialGradient>
<radialGradient id="r-estrela" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".3" stop-color="#FFF3C4" stop-opacity=".8"/><stop offset="1" stop-color="#FFF3C4" stop-opacity="0"/></radialGradient>
<radialGradient id="r-bola" cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="#FF8A8A"/><stop offset=".45" stop-color="#E5484D"/><stop offset="1" stop-color="#A9232A"/></radialGradient>
<linearGradient id="r-papelao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2AE72"/><stop offset="1" stop-color="#C38A4E"/></linearGradient>
<linearGradient id="r-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDFDFE"/><stop offset=".45" stop-color="#C9CFD8"/><stop offset=".7" stop-color="#8E98A6"/><stop offset="1" stop-color="#DDE2E9"/></linearGradient>
<radialGradient id="r-mostrador" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".85" stop-color="#F4F6F9"/><stop offset="1" stop-color="#E3E8EF"/></radialGradient>
<linearGradient id="r-ouro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF0A8"/><stop offset=".35" stop-color="#F2C94C"/><stop offset=".7" stop-color="#C99A1C"/><stop offset="1" stop-color="#E6BE4A"/></linearGradient>
<linearGradient id="r-cedula" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E9F6EC"/><stop offset=".5" stop-color="#D3ECDA"/><stop offset="1" stop-color="#BFE0C8"/></linearGradient>
<linearGradient id="r-madeira-clara" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E9C27A"/><stop offset=".5" stop-color="#F3D396"/><stop offset="1" stop-color="#D9AE62"/></linearGradient>
`;
(function injetarDefs() {
  try {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    /* Fora da tela, mas não display:none (no Safari, degradês dentro de display:none deixam de valer). */
    s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;left:-10px;top:-10px';
    s.innerHTML = '<defs>' + DEFS_ARTE + '</defs>';
    document.body.insertBefore(s, document.body.firstChild);
  } catch (e) { /* sem degradês: as figuras continuam com as cores básicas */ }
})();

/* ---------- Pequenas peças de desenho ---------- */
const A = {
  /* forma com cor base + camada de volume (luz em cima, sombra embaixo) */
  vol: (d, cor, camada) => `<path d="${d}" fill="${cor}"/><path d="${d}" fill="url(#${camada || 'r-volume'})"/>`,
  chao: (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#r-chao)"/>`,
  olho: (cx, cy, r, ambar) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${ambar ? 'r-olho-ambar' : 'r-olho'})"/>` +
    (ambar ? `<ellipse cx="${cx}" cy="${cy}" rx="${(r * .36).toFixed(2)}" ry="${(r * .78).toFixed(2)}" fill="#120a05"/>` : '') +
    `<circle cx="${(cx - r * .32).toFixed(2)}" cy="${(cy - r * .36).toFixed(2)}" r="${(r * .32).toFixed(2)}" fill="#fff" opacity=".92"/>`,
  /* pelos: traços curtos e finos numa direção, só para dar textura */
  pelos: (pts, cor, larg) => `<g stroke="${cor}" stroke-width="${larg || .7}" stroke-linecap="round" fill="none">${pts.map(([x, y, dx, dy]) => `<path d="M${x} ${y} l${dx} ${dy}"/>`).join('')}</g>`
};
/* Roseta da onça-pintada: anel de manchas com pintas no meio (o que a diferencia do leopardo). */
function roseta(cx, cy, s) {
  let r = `<circle cx="${cx}" cy="${cy}" r="${(2.6 * s).toFixed(2)}" fill="#C47F26" opacity=".85"/>`;
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5 + .5 + (cx % 3) * .2, x = cx + 3.2 * s * Math.cos(a), y = cy + 2.8 * s * Math.sin(a);
    r += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(1.45 * s).toFixed(2)}" ry="${(.9 * s).toFixed(2)}" transform="rotate(${(a * 180 / Math.PI + 90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#2B1A0E"/>`;
  }
  return r + `<circle cx="${cx}" cy="${cy}" r="${(.7 * s).toFixed(2)}" fill="#2B1A0E"/>`;
}

/* =====================================================================
   FAUNA BRASILEIRA
   ===================================================================== */
ILU.onca = (() => {
  const corpo = 'M22 52 C21 42 32 37 46 37 C58 37 68 37 74 41 C79 44 80 52 78 58 C76 64 70 66 64 66 L34 67 C26 67 22 60 22 52Z';
  const coxa = 'M24 50 C20 60 23 68 30 71 C31 74 31 78 30 82 L29.4 85 Q28.8 88 32.4 88 L39 88 Q41 87.6 39.6 85.6 L37.2 84 C37 80 37.6 74 38.6 70 C40.6 63 38 55 33 51Z';
  const pata = 'M68 54 C67 62 68 70 69 76 L68.6 85 Q68 88 71.6 88 L78 88 Q80 87.4 78.4 85.4 L76 84 C75.6 78 76 68 76.6 60 C77 56 74 53 70 53Z';
  const cab = 'M69 41 C68 31 76 26 84 27 C91 28 95.5 34 95.5 41 C95.5 48 92.6 52.6 88 54.6 C83 56.6 75 56 71.4 51.6 C69.6 49 69 45 69 41Z';
  let manchas = '';
  [[32, 46, 1], [42, 43, 1.05], [53, 42, 1.05], [63, 44, .95], [37, 55, .95], [48, 53, 1], [59, 55, .95], [69, 50, .8], [27, 58, .75]].forEach(([x, y, s]) => { manchas += roseta(x, y, s); });
  const pintas = [[75, 38], [78, 34], [73, 44], [33, 76], [35, 81], [71, 72], [73, 78], [70, 64], [24, 60]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.05" fill="#2B1A0E"/>`).join('');
  return A.chao(52, 88, 40, 4) +
    `<path d="M23 51 C13 53 8 61 9 70 C9.5 76 12 80 15.5 81" stroke="#D9952F" stroke-width="5.5" fill="none" stroke-linecap="round"/>` +
    `<path d="M9.3 71 l3 -1 M10 76 l3 -1.6 M12.5 79.6 l2.4 -2.2" stroke="#2B1A0E" stroke-width="1.6" stroke-linecap="round"/>` +
    A.vol('M34 58 C33 66 36 70 38 72 L37 85 Q36.6 87 39.6 87 L44 87 Q45.4 86 44 84.4 L42.4 84 C42.6 78 43 72 43.6 68 C44.6 62 42 58 39 57Z', '#C27E27', 'r-perna') +
    A.vol('M61 58 C60.4 64 61 72 62 77 L61.6 85 Q61.2 87 64 87 L69.4 87 Q70.6 86 69.2 84.4 L68 84 C67.8 78 68 70 68.4 63 C68.6 59 66 57 63 57Z', '#C27E27', 'r-perna') +
    A.vol(corpo, '#E8A640') +
    `<path d="M30 62 C40 66 58 66 72 61 C70 66 64 68 58 68 L36 68 C32 68 30 65 30 62Z" fill="#F5E3BF"/>` +
    manchas + A.vol(coxa, '#E8A640', 'r-perna') + A.vol(pata, '#E8A640', 'r-perna') + pintas +
    `<path d="M72.6 32.6 C71.4 28 74.6 24.6 78.2 26.4 C79.8 27.8 79.4 31.2 77.8 33Z" fill="#E8A640" stroke="#2B1A0E" stroke-width=".7"/><path d="M74 31.4 C73.6 29 75.4 27.6 77 28.4 L76.6 31.4Z" fill="#F6E6C6"/>` +
    `<path d="M80 30.4 C79.6 25.6 83.4 23.4 86.4 25.8 C87.4 27.6 86.4 30.4 84.6 31.6Z" fill="#E8A640" stroke="#2B1A0E" stroke-width=".7"/><path d="M81.4 29.6 C81.4 27.4 83.4 26.4 85 27.4 L83.8 30.2Z" fill="#F6E6C6"/>` +
    A.vol(cab, '#E8A640') +
    `<path d="M84 44 C88 42 94 43 95.5 46 C95.5 50 91 52.5 87 51.5 C84 50.5 83 46.5 84 44Z" fill="#F6E6C6"/>` +
    `<path d="M92.2 43.4 C94 43.4 95.4 44.2 95 45.4 L93.4 46.6 L91.6 45.4 C91.2 44.2 91.6 43.4 92.2 43.4Z" fill="#3A2214"/>` +
    `<path d="M93.4 47 C92.6 49 90.6 49.6 88.6 49" stroke="#3A2214" stroke-width=".8" fill="none" stroke-linecap="round"/>` +
    `<g fill="#2B1A0E"><circle cx="76.4" cy="36" r=".95"/><circle cx="79.6" cy="32.4" r=".9"/><circle cx="73.6" cy="41" r="1"/><circle cx="77" cy="46.4" r=".9"/><circle cx="81.6" cy="50.4" r=".8"/><circle cx="72.6" cy="47" r=".8"/></g>` +
    `<ellipse cx="85.4" cy="37.4" rx="2.4" ry="1.9" fill="url(#r-olho-ambar)"/><ellipse cx="85.6" cy="37.4" rx=".75" ry="1.5" fill="#120a05"/><circle cx="84.7" cy="36.7" r=".6" fill="#fff"/>` +
    `<path d="M83 34.6 C84.6 33.8 86.8 34 88 35" stroke="#2B1A0E" stroke-width=".7" fill="none" stroke-linecap="round"/>` +
    `<g stroke="#fff" stroke-width=".45" opacity=".85" stroke-linecap="round"><path d="M89 48 L98 46.6"/><path d="M89 49.2 L98 50"/><path d="M88.6 50.2 L96.6 52.6"/></g>`;
})();

ILU.capivara = (() => {
  const corpo = 'M12 56 C11 42 24 33 42 32 C56 31 66 33 72 38 C77 43 78 52 76 60 C74 68 66 72 56 72 L28 72 C18 72 12 66 12 56Z';
  const cab = 'M64 38 C66 30 74 27 82 28 C90 29 95 33 96.5 40 C97.5 47 96 53 92 56 C88 58 82 58 76 57 C70 56 66 52 64 46Z';
  return A.chao(52, 88, 42, 4) +
    A.vol('M30 66 L29 84 Q29 86 31 86 L35 86 L35 66Z', '#5E3F28', 'r-perna') + A.vol('M61 64 L60 84 Q60 86 62 86 L66 86 L66 64Z', '#5E3F28', 'r-perna') +
    A.vol(corpo, '#94653F') +
    A.pelos([[20, 44, 3, -1], [26, 40, 3, -1.2], [33, 37, 3, -1], [40, 36, 3, -.8], [47, 35, 3, -.6], [54, 35, 3, -.4], [24, 52, 3, -.8], [31, 48, 3, -.8], [38, 45, 3, -.6], [45, 43, 3, -.5], [52, 42, 3, -.3], [59, 42, 3, -.2], [28, 60, 3, -.6], [36, 56, 3, -.5], [44, 53, 3, -.4], [51, 51, 3, -.3], [58, 50, 3, -.2], [65, 48, 2.6, 0], [40, 64, 3, -.3], [48, 61, 3, -.2], [56, 60, 3, -.1]], 'rgba(60,35,18,.32)', .8) +
    A.vol('M18 62 C18 70 22 72 26 72 L26 85 Q26 88 29 88 L34 88 Q35 86 34 85 L33 70 C32 64 28 60 22 60Z', '#7A5233', 'r-perna') +
    A.vol('M66 62 L65 85 Q65 88 68 88 L73 88 Q74 86 73 85 L73 62Z', '#7A5233', 'r-perna') +
    `<path d="M26 87.6 l2 -1.6 M30 87.8 l1 -1.8 M66 87.6 l2 -1.6 M70 87.8 l1 -1.8" stroke="#3a2616" stroke-width=".8"/>` +
    `<ellipse cx="72" cy="30.6" rx="3.6" ry="3" fill="#6A452B"/><ellipse cx="72.4" cy="31" rx="2" ry="1.6" fill="#3E2818"/>` +
    A.vol(cab, '#94653F') +
    `<path d="M86 30 C91 31 95 34 96.4 40 C96.8 44 96.4 48 95 51 C92 46 88 38 86 30Z" fill="#000" opacity=".12"/>` +
    A.pelos([[70, 36, 2.6, -.6], [75, 33, 2.6, -.6], [70, 44, 2.6, -.4], [76, 48, 2.6, -.2], [82, 51, 2.6, 0], [80, 42, 2.4, -.2]], 'rgba(60,35,18,.3)', .7) +
    `<ellipse cx="93.4" cy="37.6" rx="1.5" ry="1" fill="#2A1A0E"/><path d="M95.6 49.6 C93.6 52 90.6 52.2 88.4 51" stroke="#2A1A0E" stroke-width=".9" fill="none" stroke-linecap="round"/>` +
    A.olho(80, 36.4, 1.7);
})();

ILU.tucano = (() => {
  const corpo = 'M30 34 C22 46 22 64 32 74 C38 78 46 76 48 70 C54 56 54 42 48 32 C44 26 34 28 30 34Z';
  return `<path d="M3 81 C30 77 60 80 97 74" stroke="url(#r-galho)" stroke-width="6.5" fill="none" stroke-linecap="round"/><path d="M5 79 C30 75.4 60 78.2 95 72.4" stroke="#a87a4f" stroke-width="1.2" fill="none" opacity=".6"/>` +
    A.vol('M33 70 L26 97 L38 96 L43 72Z', '#121214') +
    A.vol(corpo, '#1A1A1F') +
    `<path d="M33 46 C36 54 38 62 42 68 M36 40 C40 50 44 58 46 64" stroke="#3a3a44" stroke-width=".8" fill="none" opacity=".7"/>` +
    `<path d="M44 30 C52 32 54.5 42 50.5 52 C46.5 56 41 52 40 44 C39 38 40 32 44 30Z" fill="#FFF8EA"/><path d="M44 30 C49 31 52 34 53 38 C49 37 45 35 44 30Z" fill="#FFE7A3" opacity=".7"/>` +
    `<path d="M37.5 72.5 C41 74.6 44.4 73.4 46.2 70.2 L44 69Z" fill="#E0312B"/>` +
    `<path d="M38 75 l-1.6 6 M44 74 l1.6 6.6" stroke="#5B6B7A" stroke-width="2.4" stroke-linecap="round"/>` +
    A.vol('M33 28 C33 21 39 17 45 17 C51 17 55 21 55 27 C55 33 51 37 45 37 C38 37 33 34 33 28Z', '#18181D') +
    `<path d="M53 20 C66 14.5 84 14.5 96.5 25.5 C90 30 72 31 53.5 32Z" fill="url(#r-bico-tucano)"/>` +
    `<path d="M54 20.6 C67 16 82 16 93 23 C82 20 68 19.6 54 23Z" fill="#FFE07A" opacity=".75"/>` +
    `<path d="M89.6 22.6 C93.4 23.6 96.2 25.6 96.5 25.5 C93.6 28.8 90.4 29.2 88 29Z" fill="#141416"/>` +
    `<path d="M53.5 32 C70 32 86 31 94.5 28.4 C88.4 34.4 70 37.4 54 36.2Z" fill="#F07E1C"/><path d="M53.5 32 C70 32 86 31 94.5 28.4" stroke="#B24E0A" stroke-width=".7" fill="none"/>` +
    `<path d="M53 19.6 L53.6 36.4" stroke="#141416" stroke-width="1.6"/>` +
    `<ellipse cx="47.2" cy="26.6" rx="5.2" ry="4.4" fill="#F28C28"/><circle cx="47.2" cy="26.6" r="2.7" fill="#4FA3E0"/>` + A.olho(47.2, 26.6, 1.7);
})();

ILU.tamandua = (() => {
  const corpo = 'M28 52 C30 43 42 38 54 39 C64 40 70 44 74 48 L76 58 C72 64 62 66 50 66 L36 66 C30 66 26 59 28 52Z';
  const cauda = 'M33 50 C26 45 16 45 7 49 C2.6 51 1 56 2.6 61 C5 67 13 71 23 71 C29.6 70.6 33.2 65 34 58Z';
  return A.chao(50, 88, 44, 4) +
    A.vol(cauda, '#4C3B2C') +
    A.pelos([[4, 60, .6, 8], [6.4, 63, .8, 9], [9, 65.6, .8, 10.4], [11.6, 67.4, 1, 9], [14.4, 68.6, .8, 10.6], [17.4, 69.6, 1, 9.4], [20.4, 70, .8, 10], [23.4, 70, 1, 8.6], [26.4, 69.4, .8, 7.6], [29.4, 67.6, .6, 6]], 'rgba(60,44,30,.7)', 1.1) +
    A.pelos([[10, 52, 6, 2], [16, 50, 6, 2], [22, 50, 6, 2]], 'rgba(30,20,12,.35)', .8) +
    A.pelos([[6, 56, 6, 2], [12, 58, 6, 2], [18, 60, 6, 2], [24, 60, 6, 1.6]], 'rgba(20,12,6,.4)', .8) +
    A.vol('M38 62 L37 84 Q37 86 39 86 L43 86 L43 62Z', '#5A4A3A', 'r-perna') + A.vol('M62 62 L61 84 Q61 86 63 86 L67 86 L67 62Z', '#D6CEC0', 'r-perna') +
    `<rect x="61" y="76" width="6" height="3" fill="#1B1B1E"/>` +
    A.vol(corpo, '#8E7C68') +
    A.pelos([[36, 46, 3, 2], [42, 43, 3, 2], [48, 42, 3, 2], [54, 42, 3, 2], [60, 43, 3, 2], [40, 54, 3, 2], [47, 52, 3, 2], [54, 52, 3, 2], [44, 60, 3, 1.6], [52, 59, 3, 1.6]], 'rgba(50,38,26,.35)', .8) +
    `<path d="M73 53 C66 52 56 49 44 42.5 L48.5 41 C58 45.5 66 47.6 73.5 48.6Z" fill="#141416"/>` +
    `<path d="M44 42.5 C56 49 66 52 73 53 M48.5 41 C58 45.5 66 47.6 73.5 48.6" stroke="#F4EFE6" stroke-width="1.5" fill="none"/>` +
    A.vol('M30 58 C28 66 30 70 33 72 L33 85 Q33 88 36 88 L41 88 Q42 86 41 85 L40 70 C41 64 39 58 36 56Z', '#6A5845', 'r-perna') +
    A.vol('M68 58 L67 82 Q67 88 71 88 L76 88 Q78 86 75 84 L74 58Z', '#E2DACB', 'r-perna') +
    `<rect x="67.2" y="77" width="7" height="3.4" rx="1" fill="#1B1B1E"/><path d="M76 88 c2 -1 3 -2 3 -4" stroke="#3a3530" stroke-width="1" fill="none" stroke-linecap="round"/>` +
    A.vol('M71 46 C77 44 83 46 90 50 C94 52 97 53 98.6 54.2 C96.8 56.2 92.6 56.6 88 56.4 C80 56.2 74 56.4 70.6 56Z', '#8E7C68') +
    `<ellipse cx="73.6" cy="45.6" rx="2.2" ry="1.8" fill="#6E5D4B"/>` + A.olho(78.6, 49.6, 1.1) +
    `<path d="M97 54.6 C97.8 54.8 98.6 55 98.8 54.4" stroke="#2a221a" stroke-width=".8" fill="none"/>`;
})();

ILU.arara = (() => {
  const corpo = 'M40 30 C30 40 30 60 40 68 C46 72 52 68 54 60 C58 48 56 36 50 30Z';
  return `<path d="M4 73 C26 70 50 72 74 69" stroke="url(#r-galho)" stroke-width="6.5" fill="none" stroke-linecap="round"/>` +
    `<path d="M40 64 L29 99 L37 99.4 L49 66Z" fill="url(#r-azul-arara)"/><path d="M41 66 L34 98" stroke="#16296b" stroke-width=".8"/>` +
    `<path d="${corpo}" fill="url(#r-azul-arara)"/><path d="${corpo}" fill="url(#r-volume-suave)"/>` +
    `<path d="M36 42 C32 52 34 62 42 66 C44 58 44 48 42 40Z" fill="#2349AE"/>` +
    `<path d="M36.5 46 C38 50 40 52 42.4 53 M36 52 C38 56 40 58 42.6 59 M37 58 C39 61 40.6 62 42.6 63" stroke="#16337f" stroke-width=".9" fill="none"/>` +
    `<path d="M38 70 l-2.4 5.6 M45 70 l2 5.6" stroke="#55555c" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path d="M41 13.6 C47 13.6 54 16 58 22 C59 28 56 34 50 36 C43 37 38 32 38 25 C38 20 39 16 41 13.6Z" fill="url(#r-azul-arara)"/><path d="M41 13.6 C47 13.6 54 16 58 22 C59 28 56 34 50 36 C43 37 38 32 38 25 C38 20 39 16 41 13.6Z" fill="url(#r-volume-suave)"/>` +
    `<path d="M56.6 30.6 C60 29.8 64.6 30.4 66.4 33.4 C66.6 35.8 64.2 37.8 61 37.6 C58.4 37.4 56.8 35 56.2 32.6Z" fill="#2a2a31"/>` +
    `<path d="M56 19 C63 16.6 70.6 19.6 71.6 27 C72 31.6 70.4 35.2 68.6 36.8 C68.8 32.6 66.8 29.6 62.6 29.2 C60 29 58 29.6 56.6 30.6Z" fill="#17171c"/>` +
    `<path d="M57.6 20.4 C63.6 18.6 68.6 21.4 70.4 26.6" stroke="#55555e" stroke-width=".9" fill="none"/>` +
    `<path d="M55.4 30.8 C57.6 33.2 58.2 35.8 57.2 38.6 C59.8 38.8 61.6 38 62.6 37 C60.4 36.4 58.6 34.4 57.8 31.4Z" fill="#F7CF2D"/>` +
    `<circle cx="51.6" cy="22.4" r="3.6" fill="#F7CF2D"/>` + A.olho(51.6, 22.4, 1.8);
})();

ILU.mico = (() => {
  /* Juba: tufos arredondados em volta do rosto (pelo longo e sedoso), com fios finos por cima. */
  let juba = '', fios = '';
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI * 1.1 + i * (Math.PI * 1.2) / 15, r = 19.5 + (i % 2) * 1.6;
    const x = 50 + r * Math.cos(a), y = 34 + r * .95 * Math.sin(a);
    juba += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="8.6" ry="6.4" transform="rotate(${(a * 180 / Math.PI + 90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    const x1 = 50 + 15 * Math.cos(a), y1 = 34 + 15 * Math.sin(a), x2 = 50 + 26.5 * Math.cos(a + .05), y2 = 34 + 25 * Math.sin(a + .05);
    fios += `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} Q${((x1 + x2) / 2 + 1.4).toFixed(1)} ${((y1 + y2) / 2).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
  }
  [[31, 47], [69, 47]].forEach(([x, y]) => { juba += `<ellipse cx="${x}" cy="${y}" rx="6.6" ry="5.4"/>`; });
  return A.chao(50, 93, 26, 3.2) +
    `<path d="M63 75 C82 73 92 81 88 97" stroke="#D9760F" stroke-width="5.6" fill="none" stroke-linecap="round"/><path d="M64 74 C80 72 89 79 86.6 92" stroke="#FFC24A" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".7"/>` +
    `<path d="M33 66 C33 54 41 50 50 50 C59 50 67 54 67 66 C67 80 60 88 50 88 C40 88 33 80 33 66Z" fill="url(#r-ouro-mico)"/>` +
    A.pelos([[40, 60, 1.6, 5], [44, 58, 1.4, 5], [56, 58, -1.4, 5], [60, 60, -1.6, 5], [42, 70, 1.4, 5], [58, 70, -1.4, 5], [50, 62, 0, 5], [46, 76, 1, 5], [54, 76, -1, 5]], 'rgba(170,85,10,.45)', .8) +
    `<path d="M37 74 C29 84 34 92 41 91.4 M63 74 C71 84 66 92 59 91.4" stroke="#E5881A" stroke-width="6" fill="none" stroke-linecap="round"/>` +
    `<path d="M38.4 90.6 c2 1.4 4.6 1.4 5.6 -.2 M56 90.4 c1 1.6 3.6 1.6 5.6 .2" stroke="#3D2418" stroke-width="1.6" fill="none" stroke-linecap="round"/>` +
    `<g fill="url(#r-ouro-mico)">${juba}</g><g stroke="#C9700C" stroke-width=".7" fill="none" opacity=".55" stroke-linecap="round">${fios}</g>` +
    `<circle cx="50" cy="36" r="16.5" fill="url(#r-ouro-mico)"/>` +
    `<path d="M41 32 C41 27 45.4 25 50 25 C54.6 25 59 27 59 32 C60 40.6 57.2 49.6 50 51 C42.8 49.6 40 40.6 41 32Z" fill="#3D2418"/><path d="M41 32 C41 27 45.4 25 50 25 C54.6 25 59 27 59 32 C60 40.6 57.2 49.6 50 51 C42.8 49.6 40 40.6 41 32Z" fill="url(#r-volume-suave)"/>` +
    `<path d="M43 33.4 C44.6 31 47.6 31 48.6 33.4 M51.4 33.4 C52.4 31 55.4 31 57 33.4" stroke="#5c3a28" stroke-width="2" fill="none" stroke-linecap="round"/>` +
    A.olho(45.8, 35.6, 2.1) + A.olho(54.2, 35.6, 2.1) +
    `<path d="M48.6 42 C49.3 42.9 50.7 42.9 51.4 42" stroke="#1d100a" stroke-width="1.1" fill="none" stroke-linecap="round"/><path d="M46.8 46.2 q3.2 1.8 6.4 0" stroke="#1d100a" stroke-width="1" fill="none" stroke-linecap="round"/>`;
})();

ILU.lobo = (() => {
  const corpo = 'M24 40 C26 32 40 30 54 31 C64 32 70 34 74 38 L74 50 C66 54 50 54 36 53 C28 52 22 48 24 40Z';
  return A.chao(50, 89, 38, 3.6) +
    A.vol('M36 50 L35.4 86 Q35.4 88 37.6 88 L40.6 88 L40.2 51Z', '#232326', 'r-perna') + A.vol('M58 50 L58 86 Q58 88 60.2 88 L63.2 88 L62.6 50Z', '#232326', 'r-perna') +
    A.vol('M24 42 C14 46 10 56 12 66 C13.6 70 18 70.6 18.4 66.4 C18.6 58 22 50 27 46Z', '#C9592A') +
    `<path d="M12 62.4 C12 66.6 14.6 70.6 18.4 70.4 C18.6 67 17.6 64 16.4 62Z" fill="#F7F3EE"/>` +
    A.vol(corpo, '#D2642A') +
    A.pelos([[30, 38, 3, -1], [36, 35, 3, -.8], [42, 34, 3, -.6], [48, 33, 3, -.4], [32, 46, 3, -.6], [40, 44, 3, -.4], [48, 43, 3, -.3], [56, 42, 3, -.2], [62, 40, 3, -.1]], 'rgba(120,40,10,.4)', .8) +
    A.vol('M28.6 58 L28 86 Q28 88 30.4 88 L33.8 88 L34.2 58Z', '#1C1C1F', 'r-perna') +
    A.vol('M26 44 C22.6 52 24.6 60 30 63.4 L34 63 C36 56 35 49 31.4 45Z', '#C9592A') +
    A.vol('M66 48 L65.8 86 Q65.8 88 68.2 88 L71.6 88 L71.2 48Z', '#1C1C1F', 'r-perna') +
    A.vol('M67 37 C70.6 30 75 26 79 25.4 L82.6 35 C80.6 41 76.6 45.4 72 47.6Z', '#D2642A') +
    `<path d="M54 31 C60 28 66 28 71 29.6 C69.6 33 64 34.4 58 34.2Z" fill="#1C1C1F"/><path d="M69.4 30 C72.6 26 76 24 79.4 24 L78.4 28.4 C75.2 29.4 72.4 31.6 70.6 33.4Z" fill="#1C1C1F"/>` +
    `<path d="M79 25 C77.6 20 77 14 77.4 9.6 C80.4 13 83.4 17.6 85 22Z" fill="#C9592A"/><path d="M80.2 22.4 C79.4 19 79.2 16 79.4 13.6 C80.8 15.6 82.2 18.4 83 21.2Z" fill="#F4E2D2"/>` +
    `<path d="M83.4 22.6 C83.4 17 84 12 85 7.6 C87.4 11.6 89.4 17 90 22.6Z" fill="#D2642A"/><path d="M84.8 21 C84.8 17.4 85.2 14 85.8 11.8 C87 14.4 88 17.6 88.4 21Z" fill="#F4E2D2"/>` +
    A.vol('M76.4 28 C80 22 88 21.4 92 25.4 C94 27.4 97.6 29.6 99 31.8 C98 33.8 94 35 90 35 C86 35.8 80 36 77.2 33Z', '#D2642A') +
    `<path d="M89.6 29.8 C94 29.6 98 30.8 99 31.8 C97.2 34 93 35.2 89 34.2Z" fill="#1C1C1F"/>` +
    `<path d="M79.6 33 C82 37 82 40.4 79 42.6 C77 39.4 77 36 78 33Z" fill="#F7F3EE"/>` + A.olho(86.2, 27.4, 1.4);
})();

ILU.tuiuiu = (() => {
  const corpo = 'M22 46 C26 36 44 33 56 39 C62 43 61 54 53 58 C44 62 30 60 24 54Z';
  return A.chao(46, 94, 22, 2.6) +
    A.vol('M39.4 58 L37.4 93 L39.4 93 L41.6 58Z', '#1d1d20', 'r-perna') + A.vol('M47 58 L49.4 93 L51.4 93 L49 58Z', '#1d1d20', 'r-perna') +
    `<path d="M33 93.4 l6 -.4 M47 93.6 l7 0" stroke="#1d1d20" stroke-width="1.6" stroke-linecap="round"/>` +
    A.vol(corpo, '#FAFBFC') +
    `<path d="M26 47 C34 42 44 42 52 46 M28 52 C36 48 44 48 52 51" stroke="#C8D1DB" stroke-width="1" fill="none"/>` +
    `<path d="M22 46 C18 48 14 52 13 55 C18 54 22 53 25 51Z" fill="#EEF1F4"/>` +
    A.vol('M51.6 44.6 C55.6 36 57.6 28 57.6 20 L64 20 C64.2 30 62 38.4 58 46.4Z', '#18181B') +
    `<path d="M50.8 40 C54.8 42.4 59.2 42 61.4 38 L60.4 33.6 C57.6 36.8 54 37.2 51.6 35.8Z" fill="#E0312B"/><path d="M51.2 38.4 C55 40 58.6 39.8 60.8 36.6" stroke="#ff7a6e" stroke-width=".8" fill="none" opacity=".8"/>` +
    A.vol('M55 17 C55 13 58 10.6 61.4 10.6 C64.6 10.6 67 13 67 16.6 C67 20 64.4 22.4 61 22.4 C57.4 22.4 55 20.4 55 17Z', '#17171A') +
    `<path d="M65 12.6 C78 9.6 90 7.6 99.4 5.8 C92.6 12 80.4 18.2 66 21.2Z" fill="#141417"/><path d="M66 13.6 C78 11 88 9 97 7.2" stroke="#4a4a52" stroke-width=".9" fill="none"/>` +
    A.olho(61.6, 15.2, 1.15);
})();

ILU.boto = (() => {
  const corpo = 'M12 57 C21 45 40 39 58 40.6 C63 34.6 71 34 75.6 39.6 C82 41.6 90 43.6 99 45.8 C92 48.6 84 49.8 78 49.8 C72 58 56 64 40 64 C28 64 19 62 12 57Z';
  return `<path d="M2 82 C14 78 26 86 38 82 S62 78 74 82 S92 86 99 82" stroke="#7CC6F0" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".9"/>` +
    `<path d="M6 90 C18 86 30 94 42 90 S66 86 78 90" stroke="#B9E2F8" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>` +
    `<path d="M14 57 L3 46 C7 52 7.4 56 4.6 62 L4 69 C8.4 63 10.4 61 15 59Z" fill="url(#r-rosa-boto)"/>` +
    `<path d="${corpo}" fill="url(#r-rosa-boto)"/>` +
    `<path d="M14 57 C30 50 52 50 76 47.6 C72 58 56 64 40 64 C28 64 19 62 14 57Z" fill="#fff" opacity=".22"/>` +
    `<path d="M40 41.4 C46 37.4 52 38 55 40.4Z" fill="#E992A6"/>` +
    `<path d="M45 60 C46.6 68 52 72.6 56.6 70.6 C54.6 66.4 52.6 62.6 50.6 60Z" fill="#D97A92"/>` +
    `<path d="M60 39 C64 35.6 70 35.4 74 39" stroke="#fff" stroke-width="1.2" fill="none" opacity=".55"/>` +
    `<path d="M78 49.8 C82 48.6 90 47.6 98.4 46.2" stroke="#B8607A" stroke-width=".8" fill="none"/>` +
    A.olho(73.4, 44.2, 1.1) +
    `<g fill="#fff" opacity=".7"><circle cx="86" cy="36" r="1.4"/><circle cx="90" cy="31" r="1"/><circle cx="84" cy="28" r=".8"/></g>`;
})();

ILU.tatu = (() => {
  const casco = 'M14 79 C14 52 30 36 52 36 C74 36 90 52 90 79Z';
  let escamas = '';
  for (let y = 42; y <= 75; y += 5.2) {
    for (let x = 18; x <= 88; x += 5.6) {
      const xx = x + ((Math.round(y / 5.2)) % 2 ? 2.8 : 0);
      if (xx > 41 && xx < 63) continue;
      const dx = (xx - 52) / 37, dy = (y - 79) / 42;
      if (dx * dx + dy * dy > .82) continue;
      escamas += `<path d="M${(xx - 2).toFixed(1)} ${y} l2 -1.6 l2 1.6 l0 2.4 l-2 1.6 l-2 -1.6Z"/>`;
    }
  }
  return A.chao(52, 88, 42, 4) +
    A.vol('M26 74 L25.4 84 Q25.4 87 28.4 87 L33 87 L33 74Z', '#8E6B45', 'r-perna') + A.vol('M70 74 L70 84 Q70 87 73 87 L77.6 87 L77.6 74Z', '#8E6B45', 'r-perna') +
    `<path d="M25.8 87 l-1.6 1.4 M28.6 87.2 l-.8 1.6 M70.4 87 l-1.6 1.4 M73.2 87.2 l-.8 1.6" stroke="#3a2a18" stroke-width=".9" stroke-linecap="round"/>` +
    `<path d="M16 74 C10 74 6.4 75.6 4 78 C8 79.4 12 79.2 16.4 78.4Z" fill="#B48C5E"/>` +
    `<path d="${casco}" fill="url(#r-carapaca)"/>` +
    `<g fill="none" stroke="#97703f" stroke-width=".8">${escamas}</g>` +
    `<path d="M42 37.4 C40 54 40 68 42 79 L48.4 79 C47 68 47 54 48.4 36.4Z" fill="#B78C58"/><path d="M48.4 36.4 C47 54 47 68 48.4 79 L55.6 79 C57 68 57 54 55.6 36.4Z" fill="#C49A63"/><path d="M55.6 36.4 C57 54 57 68 55.6 79 L62 79 C64 68 64 54 62 37.4Z" fill="#B78C58"/>` +
    `<g stroke="#7e5a30" stroke-width="1.2" fill="none"><path d="M42 37.4 C40 54 40 68 42 79"/><path d="M48.4 36.4 C47 54 47 68 48.4 79"/><path d="M55.6 36.4 C57 54 57 68 55.6 79"/><path d="M62 37.4 C64 54 64 68 62 79"/></g>` +
    `<path d="${casco}" fill="url(#r-volume)"/>` +
    `<path d="M14 79 H90" stroke="#8a6438" stroke-width="1.6"/>` +
    A.vol('M84 70 C88 65 95 66 99 71.4 C98.2 75.4 93.6 77.6 87.2 77.4Z', '#B48C5E') +
    `<path d="M85 69 C88 66.4 92 66.4 95 68.6 L92 71Z" fill="#9c7447"/>` +
    `<ellipse cx="87.4" cy="67.4" rx="1.8" ry="2.6" fill="#a37c50"/>` + A.olho(92.4, 71, 1);
})();

/* =====================================================================
   PAISAGENS E SÍMBOLOS DE LUGAR (cartões quadrados)
   ===================================================================== */
const CARTAO = 'M22 4 H78 Q96 4 96 22 V78 Q96 96 78 96 H22 Q4 96 4 78 V22 Q4 4 22 4Z';
ILU.agua = `<path d="${CARTAO}" fill="url(#r-ceu-claro)"/>` +
  `<path d="M4 46 Q16 40 28 46 T52 46 T76 46 T100 46 V78 Q96 96 78 96 H22 Q4 96 4 78Z" fill="url(#r-agua)"/>` +
  `<path d="M4 46 Q16 40 28 46 T52 46 T76 46 T96 45" stroke="#E6F6FF" stroke-width="2.2" fill="none" stroke-linecap="round"/>` +
  `<g stroke="#fff" stroke-linecap="round" fill="none" opacity=".75"><path d="M14 60 q6 -4 12 0" stroke-width="2.4"/><path d="M48 68 q7 -4.6 14 0" stroke-width="2.4"/><path d="M70 57 q6 -4 12 0" stroke-width="2"/><path d="M26 80 q6 -4 12 0" stroke-width="2"/><path d="M62 84 q5 -3.4 10 0" stroke-width="1.8"/></g>` +
  `<g fill="#fff" opacity=".55"><ellipse cx="34" cy="54" rx="5" ry="1"/><ellipse cx="60" cy="52" rx="4" ry=".8"/><ellipse cx="82" cy="66" rx="3" ry=".7"/></g>` +
  `<path d="${CARTAO}" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="1"/>`;
ILU.terra = `<path d="${CARTAO}" fill="url(#r-ceu-claro)"/>` +
  `<path d="M4 56 Q28 40 52 50 Q74 58 96 46 V80 H4Z" fill="url(#r-grama)"/>` +
  `<path d="M4 76 H96 V78 Q96 96 78 96 H22 Q4 96 4 78Z" fill="url(#r-solo)"/><path d="M4 76 Q50 72 96 76" stroke="#3E8A33" stroke-width="3" fill="none"/>` +
  `<path d="M8 84 Q30 82 52 85 T96 84 M8 91 Q40 89 70 92" stroke="#6A4226" stroke-width=".9" fill="none" opacity=".7"/>` +
  `<g fill="#9a8a78"><ellipse cx="24" cy="87" rx="2.4" ry="1.4"/><ellipse cx="62" cy="89" rx="3" ry="1.6"/><ellipse cx="80" cy="82" rx="1.8" ry="1.1"/></g>` +
  `<g stroke="#3E8A33" stroke-width="1.4" stroke-linecap="round" fill="none"><path d="M16 60 q1 -5 3 -8 M19 60 q0 -4 -2 -7"/><path d="M58 56 q1 -5 3 -8 M61 56 q0 -4 -2 -7"/><path d="M80 52 q1 -5 3 -8 M83 52 q0 -4 -2 -7"/><path d="M36 64 q1 -4 2.4 -6"/><path d="M72 66 q1 -4 2.4 -6"/></g>` +
  `<g fill="#FFD43B"><circle cx="40" cy="58" r="1.6"/><circle cx="68" cy="60" r="1.4"/></g>` +
  `<path d="${CARTAO}" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="1"/>`;
const NUVEM = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="0" cy="8" rx="30" ry="9" fill="#C9D6E6" opacity=".55"/><circle cx="-14" cy="2" r="11" fill="url(#r-nuvem)"/><circle cx="2" cy="-4" r="15" fill="url(#r-nuvem)"/><circle cx="17" cy="3" r="10" fill="url(#r-nuvem)"/><rect x="-24" y="2" width="50" height="10" rx="5" fill="url(#r-nuvem)"/></g>`;
ILU.ceu = `<path d="${CARTAO}" fill="url(#r-ceu-dia)"/>` +
  `<circle cx="76" cy="24" r="18" fill="url(#r-coroa)"/><circle cx="76" cy="24" r="9" fill="url(#r-sol)"/>` +
  NUVEM(42, 58, 1) + NUVEM(74, 76, .55) +
  `<path d="${CARTAO}" fill="none" stroke="rgba(0,0,0,.06)" stroke-width="1"/>`;
ILU.noite = (() => {
  const brilho = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r * 3}" fill="url(#r-estrela)"/><path d="M${x} ${y - r * 2.4} L${x + r * .5} ${y - r * .5} L${x + r * 2.4} ${y} L${x + r * .5} ${y + r * .5} L${x} ${y + r * 2.4} L${x - r * .5} ${y + r * .5} L${x - r * 2.4} ${y} L${x - r * .5} ${y - r * .5}Z" fill="#FFF8DC"/>`;
  let pontos = '';
  [[18, 20, .5], [36, 14, .4], [52, 30, .45], [14, 48, .4], [30, 66, .5], [48, 80, .4], [84, 70, .5], [88, 46, .4], [64, 88, .35], [24, 86, .35], [58, 58, .3]].forEach(([x, y, o]) => { pontos += `<circle cx="${x}" cy="${y}" r=".9" fill="#fff" opacity="${o + .3}"/>`; });
  return `<path d="${CARTAO}" fill="url(#r-ceu-noite)"/>` + pontos + brilho(28, 30, 1.6) + brilho(62, 50, 1.3) + brilho(40, 72, 1.1) + brilho(78, 86, .9) +
    `<circle cx="72" cy="26" r="16" fill="url(#r-brilho-lua)"/><path d="M78.6 14.6 A12 12 0 1 0 79 37.6 A9.4 9.4 0 1 1 78.6 14.6Z" fill="#F7EFC9"/>`;
})();

/* =====================================================================
   ASTROS — esfera com luz e sombra, atmosfera e detalhes de superfície (fora de escala)
   ===================================================================== */
const esfera = (cx, cy, r, base, detalhes, atm) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${base}"/>${detalhes || ''}<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#r-esfera)"/>` +
  (atm ? `<circle cx="${cx}" cy="${cy}" r="${(r * 1.08).toFixed(1)}" fill="url(#r-atmosfera)"/>` : '');
ASTROS.sol = () => `<circle cx="50" cy="50" r="49" fill="url(#r-coroa)"/><circle cx="50" cy="50" r="33" fill="url(#r-sol)"/>` +
  `<g fill="#F28A0C" opacity=".22"><circle cx="40" cy="58" r="3"/><circle cx="60" cy="40" r="2.2"/><circle cx="62" cy="62" r="2.6"/><circle cx="36" cy="40" r="1.8"/></g>` +
  `<circle cx="50" cy="50" r="33" fill="none" stroke="#FFF6C8" stroke-width="1" opacity=".5"/>`;
ASTROS.mercurio = () => esfera(50, 50, 30, '#A6A29C',
  `<g fill="#8A867F"><circle cx="40" cy="42" r="6"/><circle cx="60" cy="58" r="7"/><circle cx="57" cy="36" r="3.4"/><circle cx="38" cy="62" r="4"/><circle cx="66" cy="45" r="2.4"/><circle cx="48" cy="54" r="2"/></g>` +
  `<g fill="none" stroke="#C4C0BA" stroke-width="1" opacity=".8"><path d="M35 39 a6 6 0 0 1 8 -2"/><path d="M55 53 a7 7 0 0 1 9 -1"/><path d="M35 59 a4 4 0 0 1 5 -1.6"/></g>`);
ASTROS.venus = () => esfera(50, 50, 37, '#EACB8E',
  `<g fill="none" stroke-linecap="round"><path d="M16 42 Q50 30 84 44" stroke="#F6DFAE" stroke-width="5" opacity=".7"/><path d="M15 56 Q50 46 85 60" stroke="#D9B272" stroke-width="5" opacity=".6"/><path d="M24 29 Q50 20 76 30" stroke="#D9B272" stroke-width="4" opacity=".5"/><path d="M24 72 Q50 64 76 74" stroke="#F6DFAE" stroke-width="4" opacity=".6"/></g>`, true);
ASTROS.terra = () => esfera(50, 50, 40, '#2B78D6',
  `<path d="M28 24 Q40 16 48 26 Q46 38 36 42 Q26 40 24 32Z M56 46 Q70 42 77 54 Q74 70 62 74 Q53 64 56 46Z M22 56 Q32 54 35 63 Q30 70 22 66Z" fill="#4AA45A"/>` +
  `<path d="M30 26 Q38 22 44 28 Q40 34 34 34Z M60 52 Q68 50 72 58 Q66 64 61 60Z" fill="#8FB863" opacity=".7"/>` +
  `<g fill="none" stroke="#fff" stroke-linecap="round" opacity=".88"><path d="M18 40 Q30 34 42 40" stroke-width="3.4"/><path d="M56 30 Q68 25 80 32" stroke-width="3"/><path d="M38 82 Q50 77 62 82" stroke-width="3"/><path d="M60 64 Q68 62 74 66" stroke-width="2.2"/></g>` +
  `<path d="M34 12 Q50 8 66 13" stroke="#fff" stroke-width="2.4" fill="none" opacity=".7" stroke-linecap="round"/>`, true);
ASTROS.marte = () => esfera(50, 50, 33, '#C4542C',
  `<g fill="#9E3F1E" opacity=".9"><ellipse cx="40" cy="54" rx="11" ry="6"/><ellipse cx="63" cy="42" rx="7" ry="4"/><ellipse cx="56" cy="66" rx="6" ry="3"/></g>` +
  `<path d="M28 46 Q44 44 60 48" stroke="#8A3518" stroke-width="2" fill="none" opacity=".5"/><ellipse cx="50" cy="20.5" rx="10" ry="3.8" fill="#F6F1E8"/>`);
ASTROS.jupiter = () => {
  const faixas = faixaDisco(50, 50, 45, 22, 30, '#E8D2B2') + faixaDisco(50, 50, 45, 30, 37, '#B98A5E') + faixaDisco(50, 50, 45, 41, 47, '#CFA57C') +
    faixaDisco(50, 50, 45, 53, 61, '#B07E52') + faixaDisco(50, 50, 45, 66, 71, '#D8B994') + faixaDisco(50, 50, 45, 76, 82, '#C29A72');
  return esfera(50, 50, 45, '#DEC09A', faixas +
    `<g fill="none" stroke="#F3E3CB" stroke-width="1" opacity=".6"><path d="M12 39 Q40 36 88 40"/><path d="M10 64 Q50 61 90 65"/></g>` +
    `<ellipse cx="64" cy="61" rx="8.6" ry="4.8" fill="#C0603C"/><ellipse cx="64" cy="61" rx="8.6" ry="4.8" fill="none" stroke="#E7A07C" stroke-width="1.2"/>`);
};
ASTROS.saturno = () => `<g transform="rotate(-14 50 52)">` +
  `<path d="M2 52 A48 14 0 0 1 98 52" stroke="#D9C089" stroke-width="5.5" fill="none"/><path d="M6 52 A44 12 0 0 1 94 52" stroke="#B49662" stroke-width="1.4" fill="none" opacity=".8"/>` +
  esfera(50, 52, 27, '#E5CB92', faixaDisco(50, 52, 27, 38, 43, '#CFAF73') + faixaDisco(50, 52, 27, 47, 50, '#D9BC84') + faixaDisco(50, 52, 27, 56, 61, '#C9A66A')) +
  `<path d="M24 56 A26 6 0 0 0 76 56" stroke="#5a4a2a" stroke-width="2.4" fill="none" opacity=".35"/>` +
  `<path d="M2 52 A48 14 0 0 0 98 52" stroke="#E2CC98" stroke-width="5.5" fill="none"/><path d="M6 52 A44 12 0 0 0 94 52" stroke="#9C7F4F" stroke-width="1.2" fill="none" opacity=".9"/></g>`;
ASTROS.urano = () => `<ellipse cx="50" cy="50" rx="7" ry="46" stroke="#D8F3F6" stroke-width="2.6" fill="none" opacity=".75"/>` +
  esfera(50, 50, 32, '#A3DCE4', `<path d="M24 40 Q50 36 76 40 M22 58 Q50 54 78 58" stroke="#C3EAEF" stroke-width="3" fill="none" opacity=".5"/>`, true) +
  `<path d="M57 6 A7 46 0 0 1 57 94" stroke="#D8F3F6" stroke-width="2.6" fill="none" opacity=".85"/>`;
ASTROS.netuno = () => esfera(50, 50, 32, '#3559C7',
  `<path d="M24 44 Q50 38 76 44" stroke="#5A7FE0" stroke-width="5" fill="none" opacity=".6"/><ellipse cx="60" cy="58" rx="7" ry="4" fill="#1F3A99"/>` +
  `<path d="M28 38 Q44 33 66 36" stroke="#E6EEFF" stroke-width="2" fill="none" opacity=".8" stroke-linecap="round"/><path d="M52 66 Q60 64 70 66" stroke="#E6EEFF" stroke-width="1.6" fill="none" opacity=".7" stroke-linecap="round"/>`, true);
ASTROS.plutao = () => esfera(50, 50, 20, '#CDB79E',
  `<path d="M48 52 Q52 43 58 47 Q63 53 55 60 Q46 59 48 52Z" fill="#F1E6D6"/><g fill="#9C8166" opacity=".8"><ellipse cx="38" cy="50" rx="5" ry="7"/><circle cx="44" cy="40" r="2.6"/></g>`);

/* ---------- Sistema Solar em fila (esquema fora de escala: só a ordem é real) ----------
   sistema        os oito planetas
   sistema:3      planetas 1 e 2 à mostra; a 3ª órbita destacada com "?"
   sistema:3:v    planetas 1 a 3 à mostra; o 3º destacado */
const PLANETAS = ['mercurio', 'venus', 'terra', 'marte', 'jupiter', 'saturno', 'urano', 'netuno'];
/* x no desenho, raio no desenho, raio do corpo no desenho de ASTROS (100×100) */
const SIS = { mercurio: [66, 7, 30], venus: [96, 10, 37], terra: [128, 10.5, 40], marte: [158, 8.5, 33],
  jupiter: [204, 19, 45], saturno: [262, 14, 27], urano: [318, 12, 32], netuno: [366, 12, 32] };
NOMES_VISUAIS.sistema = { '': 'o Sistema Solar' };
VISUAIS.sistema = resto => {
  const [nS, flag] = String(resto || '').split(':');
  const n = +nS || 0, ver = flag === 'v', CY = 56, SX = -30;
  const txt = 'font-family="ui-rounded,system-ui,sans-serif" font-weight="800" text-anchor="middle" dominant-baseline="central"';
  const id = 'sis-' + (VISUAIS.sistema.n = (VISUAIS.sistema.n || 0) + 1);
  let t = '<rect x="0" y="0" width="400" height="120" rx="12" fill="url(#r-ceu-noite)"/>';
  [[30, 12], [150, 16], [232, 9], [292, 112], [342, 18], [390, 64], [112, 113], [236, 112], [176, 112], [42, 110], [184, 14], [300, 26]]
    .forEach(([x, y], i) => { t += `<circle cx="${x}" cy="${y}" r="${i % 3 ? 0.9 : 1.3}" fill="#fff" opacity=".7"/>`; });
  PLANETAS.forEach(p => { t += `<circle cx="${SX}" cy="${CY}" r="${SIS[p][0] - SX}" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1"/>`; });
  t += `<circle cx="${SX}" cy="${CY}" r="72" fill="url(#r-coroa)"/><circle cx="${SX}" cy="${CY}" r="56" fill="url(#r-sol)"/>`;
  PLANETAS.forEach((p, i) => {
    const [x, r, r0] = SIS[p], pos = i + 1;
    const mostra = !n || pos < n || (pos === n && ver);
    if (pos === n) t += `<circle cx="${x}" cy="${CY}" r="${r + 7}" fill="#FFD84D" opacity=".16"/><circle cx="${x}" cy="${CY}" r="${r + 7}" fill="none" stroke="#FFD84D" stroke-width="2.4"/>`;
    if (mostra) { const e = r / r0; t += `<g transform="translate(${(x - 50 * e).toFixed(2)} ${(CY - 50 * e).toFixed(2)}) scale(${e.toFixed(4)})">${ASTROS[p]()}</g>`; }
    else if (pos === n) t += `<text x="${x}" y="${CY + 1}" font-size="${r + 8}" fill="#FFD84D" ${txt}>?</text>`;
    else t += `<circle cx="${x}" cy="${CY}" r="${Math.max(4, r * .55).toFixed(1)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="2 2.5"/>`;
    if (mostra || pos === n) t += `<text x="${x}" y="98" font-size="11" fill="${pos === n ? '#FFD84D' : '#fff'}" fill-opacity="${pos === n ? 1 : .8}" ${txt}>${pos}</text>`;
  });
  t += '<text x="392" y="112" font-size="7.5" fill="#fff" fill-opacity=".55" text-anchor="end" font-family="ui-rounded,system-ui,sans-serif">fora de escala</text>';
  /* Recorte no cartão arredondado: o Sol, à esquerda, não sai do desenho. */
  return `<svg viewBox="0 0 400 120" aria-hidden="true" style="height:100%;width:auto;max-width:100%;overflow:hidden">` +
    `<defs><clipPath id="${id}"><rect x="0" y="0" width="400" height="120" rx="12"/></clipPath></defs><g clip-path="url(#${id})">${t}</g></svg>`;
};

/* Fases da Lua (Hemisfério Sul): Lua com mares e crateras; a parte não iluminada fica escura, com borda suave. */
const LUA_SUP = `<circle cx="50" cy="50" r="40" fill="#E9E6DA"/>` +
  `<g fill="#B8B4A6" opacity=".85"><path d="M30 34 Q38 28 46 34 Q48 42 40 44 Q31 44 30 34Z"/><path d="M52 46 Q62 42 68 50 Q66 60 56 58 Q50 54 52 46Z"/><path d="M36 58 Q44 56 46 64 Q42 70 36 68 Q32 64 36 58Z"/><ellipse cx="62" cy="30" rx="6" ry="4"/></g>` +
  `<g fill="none" stroke="#CFCBBE" stroke-width="1.2"><circle cx="58" cy="72" r="4"/><circle cx="26" cy="52" r="3"/><circle cx="70" cy="64" r="2.4"/><circle cx="46" cy="22" r="2.2"/></g>` +
  `<g fill="#fff" opacity=".7"><circle cx="58" cy="72" r="1.2"/></g>` +
  `<circle cx="50" cy="50" r="40" fill="url(#r-esfera)" opacity=".55"/>`;
VISUAIS.lua = k => {
  const escuro = '#262B3B';
  /* Com a foto real da Lua cheia (chave "lua:cheia" em fotos/fontes.json), as fases usam a própria foto, girada
     como a vemos do Hemisfério Sul, com a sombra por cima. */
  const fl = typeof Fotos !== 'undefined' && Fotos.de('lua:cheia');
  const LUA_FOTO = fl ? `<circle cx="50" cy="50" r="40" fill="#000"/><g clip-path="url(#c-lua-foto)"><image href="${fl.src}" x="9" y="9" width="82" height="82" preserveAspectRatio="xMidYMid meet" transform="rotate(180 50 50)"/></g>` : '';
  if (fl) {
    const borda = '<circle cx="50" cy="50" r="40" fill="none" stroke="#5A6380" stroke-width="1"/>';
    const reais = {
      nova: LUA_FOTO + `<circle cx="50" cy="50" r="40.4" fill="#0B0E18" opacity=".93"/>` + borda,
      crescente: LUA_FOTO + `<path d="M46 10.2 A40.2 40.2 0 1 1 46 89.8 Q50 50 46 10.2Z" fill="#070A12" opacity=".94"/>` + borda,
      cheia: `<circle cx="50" cy="50" r="46" fill="url(#r-brilho-lua)"/>` + LUA_FOTO,
      minguante: LUA_FOTO + `<path d="M54 10.2 A40.2 40.2 0 1 0 54 89.8 Q50 50 54 10.2Z" fill="#070A12" opacity=".94"/>` + borda
    };
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="1" y="1" width="98" height="98" rx="17" fill="#000"/>${reais[k] || reais.cheia}</svg>`;
  }
  const partes = {
    nova: `<circle cx="50" cy="50" r="40" fill="${escuro}"/><circle cx="50" cy="50" r="40" fill="url(#r-esfera)" opacity=".5"/><circle cx="50" cy="50" r="40" fill="none" stroke="#5A6380" stroke-width="1.6"/>`,
    /* Borda entre luz e sombra suave (como na Lua de verdade), com a parte escura levemente visível. */
    crescente: LUA_SUP + `<path d="M44 10.4 A40 40 0 1 1 44 89.6 Q48 50 44 10.4Z" fill="url(#r-term-dir)"/><circle cx="50" cy="50" r="40" fill="none" stroke="#5A6380" stroke-width="1"/>`,
    cheia: `<circle cx="50" cy="50" r="46" fill="url(#r-brilho-lua)"/>` + LUA_SUP,
    minguante: LUA_SUP + `<path d="M56 10.4 A40 40 0 1 0 56 89.6 Q52 50 56 10.4Z" fill="url(#r-term-esq)"/><circle cx="50" cy="50" r="40" fill="none" stroke="#5A6380" stroke-width="1"/>`
  };
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${partes[k] || partes.cheia}</svg>`;
};

/* Tamanhos em escala real dos diâmetros (distâncias fora de escala). */
VISUAIS.escala = k => {
  const terra = (cx, cy, r) => `<g transform="translate(${cx - r} ${cy - r}) scale(${r / 50})">${ASTROS.terra()}</g>`;
  if (k === 'terra-lua') return `<svg viewBox="0 0 150 100" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${terra(52, 50, 40)}<g transform="translate(111.4 36.4) scale(.2725)">${LUA_SUP}</g></svg>`;
  if (k === 'jupiter-terra') return `<svg viewBox="0 0 130 100" aria-hidden="true" style="height:100%;width:auto;max-width:100%"><g transform="translate(2 2) scale(0.96)">${ASTROS.jupiter()}</g>${terra(116, 50, 4.1)}</svg>`;
  if (k === 'sol-terra') return `<svg viewBox="0 0 130 100" aria-hidden="true" style="overflow:hidden;height:100%;width:auto;max-width:100%"><circle cx="-380" cy="50" r="452" fill="url(#r-coroa)"/><circle cx="-380" cy="50" r="436" fill="#FFB21E"/><circle cx="-380" cy="50" r="428" fill="#FFD95E"/><circle cx="-380" cy="50" r="410" fill="#FFE896" opacity=".7"/>${terra(110, 50, 4)}</svg>`;
  return '<svg viewBox="0 0 100 100"></svg>';
};

/* Cenas de posição: mesa de madeira e caixa de papelão, com sombras. */
VISUAIS.pos = k => {
  const bola = (x, y) => `<circle cx="${x}" cy="${y}" r="11" fill="url(#r-bola)"/><path d="M${x - 11} ${y} Q${x} ${y - 6} ${x + 11} ${y}" stroke="#fff" stroke-width="2.6" fill="none" opacity=".9"/><circle cx="${x - 4}" cy="${y - 5}" r="2.6" fill="#fff" opacity=".55"/>`;
  const sombraBola = (x, y) => A.chao(x, y, 10, 2.2);
  const mesa = A.chao(50, 91, 40, 3) + '<rect x="12" y="51" width="76" height="8" rx="2.4" fill="url(#r-madeira)"/><rect x="12" y="51" width="76" height="2.2" rx="1.1" fill="#D9A574" opacity=".8"/>' +
    '<rect x="19" y="59" width="6" height="32" rx="1.2" fill="url(#r-madeira)"/><rect x="75" y="59" width="6" height="32" rx="1.2" fill="url(#r-madeira)"/><rect x="19" y="59" width="62" height="3" fill="#000" opacity=".12"/>';
  const abas = (x) => A.chao(x + 24, 90, 30, 3) +
    `<path d="M${x} 50 L${x - 9} 41 L${x + 6} 41 L${x + 12} 50Z" fill="#C38A4E"/><path d="M${x + 48} 50 L${x + 57} 41 L${x + 42} 41 L${x + 36} 50Z" fill="#B97F44"/>`;
  const frente = (x) => `<rect x="${x}" y="50" width="48" height="39" rx="2" fill="url(#r-papelao)"/><rect x="${x}" y="50" width="48" height="5" fill="#000" opacity=".14"/>` +
    `<path d="M${x + 24} 55 V89" stroke="#A86F3D" stroke-width="1" opacity=".5"/><rect x="${x}" y="50" width="48" height="39" rx="2" fill="none" stroke="#A0682F" stroke-width="1.4"/>`;
  const chao = '<rect x="2" y="89.6" width="96" height="3" rx="1.5" fill="#D9CFBF"/>';
  const cenas = {
    cima: chao + mesa + sombraBola(50, 51) + bola(50, 40),
    baixo: chao + mesa + sombraBola(50, 90) + bola(50, 78.6),
    dentro: chao + abas(16) + bola(40, 50) + frente(16),
    fora: chao + abas(10) + frente(10) + sombraBola(80, 90) + bola(80, 78.6)
  };
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${cenas[k] || cenas.cima}</svg>`;
};

/* Relógio de parede: aro metálico, mostrador, marcas de minuto e ponteiros com sombra. */
function svgRelogio(hh, mm) {
  const H = (+hh % 12) + (+mm) / 60, aH = H * 30, aM = (+mm) * 6;
  let marcas = '';
  for (let i = 0; i < 60; i++) {
    const a = (i * 6 - 90) * Math.PI / 180, r1 = i % 5 ? 39.6 : 37.4, r2 = 41.4;
    marcas += `<line x1="${(50 + r1 * Math.cos(a)).toFixed(1)}" y1="${(50 + r1 * Math.sin(a)).toFixed(1)}" x2="${(50 + r2 * Math.cos(a)).toFixed(1)}" y2="${(50 + r2 * Math.sin(a)).toFixed(1)}" stroke="#1E2A4A" stroke-width="${i % 5 ? .6 : 1.6}"/>`;
  }
  for (let i = 1; i <= 12; i++) {
    const a = (i * 30 - 90) * Math.PI / 180;
    marcas += `<text x="${(50 + 30.6 * Math.cos(a)).toFixed(1)}" y="${(50 + 30.6 * Math.sin(a) + 4).toFixed(1)}" font-size="${i % 3 ? 9 : 11.5}" font-weight="800" text-anchor="middle" fill="#1E2A4A" font-family="ui-rounded,system-ui,sans-serif">${i}</text>`;
  }
  const ponteiros = (dx, dy, cor, op) => `<g transform="translate(${dx} ${dy})" opacity="${op}"><line x1="50" y1="50" x2="50" y2="29" stroke="${cor || '#E5484D'}" stroke-width="5.4" stroke-linecap="round" transform="rotate(${aH} 50 50)"/>` +
    `<line x1="50" y1="50" x2="50" y2="15.5" stroke="${cor || '#1E2A4A'}" stroke-width="3.2" stroke-linecap="round" transform="rotate(${aM} 50 50)"/></g>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${A.chao(50, 96, 34, 3)}<circle cx="50" cy="50" r="48" fill="url(#r-metal)"/><circle cx="50" cy="50" r="43.6" fill="#8E98A6"/>` +
    `<circle cx="50" cy="50" r="42.6" fill="url(#r-mostrador)"/>${marcas}` + ponteiros(1.2, 1.6, '#000', .16) + ponteiros(0, 0, null, 1) +
    `<circle cx="50" cy="50" r="3.6" fill="#1E2A4A"/><circle cx="49" cy="49" r="1.2" fill="#fff" opacity=".6"/>` +
    `<path d="M14 34 A40 40 0 0 1 50 9" stroke="#fff" stroke-width="2.4" fill="none" opacity=".55" stroke-linecap="round"/></svg>`;
}

/* Dinheiro esquemático (não reproduz o desenho oficial): papel com textura de segurança genérica e moedas metálicas. */
function svgDinheiro(lista) {
  let x = 0, partes = '';
  const fmt = v => 'R$ ' + v;
  const txt = (x0, y0, fs, cor, t) => `<text x="${x0}" y="${y0 + .8}" font-size="${fs}" font-weight="900" text-anchor="middle" fill="#fff" opacity=".6" font-family="ui-rounded,system-ui,sans-serif">${t}</text><text x="${x0}" y="${y0}" font-size="${fs}" font-weight="900" text-anchor="middle" fill="${cor}" font-family="ui-rounded,system-ui,sans-serif">${t}</text>`;
  lista.forEach(it => {
    const v = parseFloat(it.slice(1));
    if (it[0] === 'n') {
      let guilhoche = '';
      for (let r = 4; r <= 16; r += 3) guilhoche += `<circle cx="74" cy="26" r="${r}" fill="none" stroke="#3E8E5B" stroke-width=".5" opacity=".45"/>`;
      partes += `<g transform="translate(${x} 4)"><rect x="1.4" y="2" width="96" height="52" rx="6" fill="#000" opacity=".12"/><rect width="96" height="52" rx="6" fill="url(#r-cedula)" stroke="#3E8E5B" stroke-width="2"/>` +
        `<rect x="5" y="5" width="86" height="42" rx="4" fill="none" stroke="#3E8E5B" stroke-width="1" stroke-dasharray="2 2" opacity=".7"/>${guilhoche}` +
        `<path d="M8 40 Q30 32 52 40 T92 40" stroke="#3E8E5B" stroke-width=".6" fill="none" opacity=".5"/>${txt(34, 33, 21, '#1E5A35', fmt(v))}</g>`;
      x += 104;
    } else {
      const rot = v >= 1 ? txt(28, 33, 14.5, '#6B4E00', 'R$ ' + v)
        : txt(28, 30, 17, '#6B4E00', Math.round(v * 100)) + `<text x="28" y="41" font-size="7.2" font-weight="800" text-anchor="middle" fill="#6B4E00" font-family="ui-rounded,system-ui,sans-serif">centavos</text>`;
      partes += `<g transform="translate(${x} 4)"><ellipse cx="29" cy="55" rx="22" ry="3" fill="url(#r-chao)"/><circle cx="28" cy="28" r="26" fill="url(#r-ouro)"/><circle cx="28" cy="28" r="26" fill="none" stroke="#A97E12" stroke-width="2"/>` +
        `<circle cx="28" cy="28" r="20" fill="none" stroke="#B88A12" stroke-width="1.2"/><circle cx="28" cy="28" r="21.4" fill="none" stroke="#FFF2B8" stroke-width=".8" opacity=".8"/>` +
        `<path d="M10 18 A20 20 0 0 1 30 6" stroke="#fff" stroke-width="2" fill="none" opacity=".55" stroke-linecap="round"/>${rot}</g>`;
      x += 62;
    }
  });
  return `<svg viewBox="-2 0 ${x + 2} 64" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${partes}</svg>`;
}

/* Material dourado de madeira: barras de dez cubinhos e cubinhos soltos, com faces de cima e do lado. */
function svgDezena(d, u) {
  d = +d; u = +u; let s = '', x = 0;
  const cubo = (cx, cy, l) => `<path d="M${cx} ${cy} l${l * .3} ${-l * .3} h${l} l${-l * .3} ${l * .3}Z" fill="#F7DCA6"/><path d="M${cx + l} ${cy} l${l * .3} ${-l * .3} v${l} l${-l * .3} ${l * .3}Z" fill="#C99A4E"/><rect x="${cx}" y="${cy}" width="${l}" height="${l}" fill="url(#r-madeira-clara)" stroke="#A97C36" stroke-width=".8"/>`;
  for (let i = 0; i < d; i++) {
    s += `<path d="M${x} 4 l3.6 -3.6 h12 l-3.6 3.6Z" fill="#F7DCA6"/><path d="M${x + 12} 4 l3.6 -3.6 v96 l-3.6 3.6Z" fill="#C99A4E"/><rect x="${x}" y="4" width="12" height="96" fill="url(#r-madeira-clara)" stroke="#A97C36" stroke-width=".9"/>`;
    for (let j = 1; j < 10; j++) s += `<line x1="${x}" x2="${x + 12}" y1="${4 + j * 9.6}" y2="${4 + j * 9.6}" stroke="#A97C36" stroke-width=".7"/>`;
    x += 20;
  }
  if (d && u) x += 6;
  const colsU = Math.ceil(u / 5);
  for (let i = 0; i < u; i++) s += cubo(x + Math.floor(i / 5) * 15, 100 - (i % 5 + 1) * 14 + 2, 10);
  x += colsU * 15;
  return `<svg viewBox="-2 -2 ${Math.max(x, 16) + 6} 106" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${s}</svg>`;
}

/* =====================================================================
   MOTOR — mecânicas reutilizáveis, sem lógica de nenhuma categoria.
   Cada mecânica recebe (palco, rodada, ctx) e devolve { dica() }.
   A dica ajuda sem apontar a resposta (tira uma opção errada, conta junto, mostra o traço, etc.).
   Ela só conversa com o jogo pelo ctx:
     ctx.acertou(el)  rodada resolvida      ctx.passo(el)  parte certa
     ctx.errou(el)    tentativa a refazer    ctx.falar(t)   ctx.nome(spec)
     ctx.ativo        falso quando a rodada acabou ou a criança saiu
     ctx.limpar(fn)   registra limpeza (temporizadores, ouvintes globais)
   ===================================================================== */
const Motor = {
  mecanicas: {},
  registrar(nome, def) { this.mecanicas[nome] = def; }
};

/* ---------- Efeitos de feedback (som + forma + movimento, nunca só cor) ---------- */
const Efeitos = {
  selo(el) {
    if (!el || el.querySelector(':scope > .selo-ok')) return;
    el.appendChild(h('span', { class: 'selo-ok', html: icone('check', '#fff') }));
  },
  tremer(el) {
    if (!el) return;
    el.classList.remove('tremer'); void el.offsetWidth; el.classList.add('tremer');
    setTimeout(() => el.classList.remove('tremer'), 560);
  },
  pular(el) {
    if (!el) return;
    el.classList.remove('pular'); void el.offsetWidth; el.classList.add('pular');
    setTimeout(() => el.classList.remove('pular'), 650);
  },
  particulas(el, n) {
    if (!el || movimentoReduzido()) return;
    n = n || 9;
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const cores = ['#FFC93C', '#FF7A59', '#3D8BFD', '#2FAE6A', '#8B6CEF'];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, d = 90 + Math.random() * 70;
      const p = h('span', { class: 'particula', html: icone('estrela', cores[i % cores.length]) });
      p.style.left = (cx - 17) + 'px'; p.style.top = (cy - 17) + 'px';
      p.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px');
      p.style.setProperty('--dy', (Math.sin(a) * d).toFixed(0) + 'px');
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 1000);
    }
  },
  /* Realce passageiro de "onde" agir (nunca da resposta). */
  realcar(el, ms) {
    if (!el) return;
    el.classList.add('pulsar');
    setTimeout(() => el.classList.remove('pulsar'), ms || 2600);
  }
};

/* ---------- Peças comuns às mecânicas ---------- */
function blocoEstimulo(lista, ctx) {
  const itens = (Array.isArray(lista) ? lista : [lista]).map(specDe);
  const box = h('button', { class: 'estimulo' + (itens.some(largoSpec) || itens.length > 1 ? ' largo' : ''), 'aria-label': itens.map(ctx.nome).join(' ') });
  itens.forEach(s => box.appendChild(El(s)));
  /* Toque no estímulo: ouve o nome do que está desenhado ou escrito. */
  box.addEventListener('click', () => {
    const t = [...new Set(itens.map(ctx.nome).filter(Boolean))];
    if (t.length) { Efeitos.pular(box); ctx.falar(t); }
  });
  return box;
}

/* Linha de opções para tocar, contar e sequência. aoAcertar(botao, spec) é opcional. */
function linhaOpcoes(ctx, opcoes, certaIdx, aoAcertar, manterOrdem) {
  const ops = opcoes.map((o, i) => ({ spec: specDe(o), certa: i === certaIdx }));
  const lista = manterOrdem ? ops : embaralhar(ops);
  const linha = h('div', { class: 'opcoes' });
  let resolvido = false;
  const botoes = lista.map(op => {
    const cls = 'opcao' + (largoSpec(op.spec) ? ' largo' : '') + (op.spec.legenda ? ' com-legenda' : '');
    const b = h('button', { class: cls, 'aria-label': ctx.nome(op.spec) || 'opção' }, El(op.spec));
    b._op = op;
    const [tipoOp, restoOp] = partesSpec(op.spec.v);
    if (ctx.perfil !== '4-5' && tipoOp === 'txt' && [...restoOp].length >= 2) {
      const ouvir = h('span', { class: 'ouvir', role: 'button', 'aria-label': 'ouvir', html: icone('som', '#fff') });
      ouvir.addEventListener('click', e => { e.stopPropagation(); Efeitos.pular(ouvir); ctx.falar(ctx.nome(op.spec)); });
      b.appendChild(ouvir);
    }
    b.addEventListener('click', () => {
      if (!ctx.ativo || resolvido || b.classList.contains('apagada')) return;
      if (op.certa) {
        resolvido = true;
        botoes.forEach(x => x.classList.remove('pulsar'));
        b.classList.add('certa'); Efeitos.selo(b);
        if (aoAcertar) aoAcertar(b, op.spec);
        ctx.acertou(b);
      } else ctx.errou(b);
    });
    linha.appendChild(b);
    return b;
  });
  /* Textos da mesma linha com o mesmo tamanho (evita "7" enorme ao lado de "12" pequeno). */
  const textos = botoes.map(b => b.querySelector('.el-texto')).filter(Boolean);
  if (textos.length === botoes.length) {
    const maior = Math.max(...textos.map(t => +((t.className.match(/t(\d)/) || [0, 1])[1])));
    textos.forEach(t => { t.className = 'el-texto t' + maior; });
  }
  const certo = botoes.find(b => b._op.certa);
  return {
    linha, botoes, certo,
    /* Dica sem entregar a resposta: tira de jogo uma opção errada (sempre sobra pelo menos uma errada). */
    dica() {
      const erradas = botoes.filter(b => !b._op.certa && !b.classList.contains('apagada'));
      if (erradas.length > 1) erradas[Math.floor(Math.random() * erradas.length)].classList.add('apagada');
    }
  };
}

/* =====================================================================
   MECÂNICA 1 — tocar na resposta certa
   rodada: { estimulo?: [spec], opcoes: [spec], certa: índice }
   ===================================================================== */
Motor.registrar('tocar', {
  montar(palco, r, ctx) {
    if (r.estimulo) palco.appendChild(blocoEstimulo(r.estimulo, ctx));
    const lo = linhaOpcoes(ctx, r.opcoes, r.certa, null, r.manterOrdem);
    palco.appendChild(lo.linha);
    return { dica: lo.dica };
  }
});

/* =====================================================================
   MECÂNICA 2 — contar objetos e escolher o número
   rodada: { grupos: [{v, n, saem?}], sinal?: "+"|"−", opcoes: [n], certa: valor }
   Tocar em cada objeto conta em voz alta. Objetos que "saem" aparecem riscados.
   ===================================================================== */
Motor.registrar('contar', {
  montar(palco, r, ctx) {
    const area = h('div', { class: 'contar-area' });
    const contaveis = [];
    let cont = 0;
    r.grupos.forEach((g, gi) => {
      if (gi > 0 && r.sinal) area.appendChild(h('span', { class: 'contar-sinal', 'aria-hidden': 'true' }, r.sinal));
      const n = +g.n || 0, saem = +g.saem || 0;
      const cols = n <= 5 ? n : Math.ceil(n / 2) > 5 ? 5 : Math.ceil(n / 2);
      const box = h('div', { class: 'contar-grupo', style: { gridTemplateColumns: `repeat(${Math.max(cols, 1)}, auto)` } });
      for (let i = 0; i < n; i++) {
        const sai = i >= n - saem;
        const o = h('button', { class: 'obj' + (sai ? ' saindo' : ''), 'aria-label': sai ? 'objeto que saiu' : 'objeto' }, El(g.v));
        if (!sai) {
          contaveis.push(o);
          o.addEventListener('click', () => {
            if (!ctx.ativo || o.classList.contains('contado')) return;
            cont++;
            o.classList.add('contado');
            o.appendChild(h('span', { class: 'num' }, String(cont)));
            Som.tocar('toque');
            ctx.falar(String(cont));
          });
        }
        box.appendChild(o);
      }
      area.appendChild(box);
    });
    palco.appendChild(area);
    const idx = r.opcoes.findIndex(v => +v === +r.certa);
    const lo = linhaOpcoes(ctx, r.opcoes.map(v => 'num:' + v), idx, null, true);
    palco.appendChild(lo.linha);
    return {
      /* Dica: conta junto, objeto por objeto (a criança escolhe o número sozinha). */
      async dica() {
        cont = 0;
        contaveis.forEach(o => { o.classList.remove('contado'); const n = o.querySelector('.num'); if (n) n.remove(); });
        for (const o of contaveis) {
          if (!ctx.ativo) return;
          cont++;
          o.classList.add('contado');
          o.appendChild(h('span', { class: 'num' }, String(cont)));
          Som.tocar('toque');
          await esperar(520);
        }
      }
    };
  }
});

/* =====================================================================
   MECÂNICA 3 — completar sequências e padrões
   rodada: { itens: [spec | "?"], opcoes: [spec], certa: índice, sep?: "→" }
   ===================================================================== */
Motor.registrar('sequencia', {
  montar(palco, r, ctx) {
    const seq = h('div', { class: 'seq' });
    let vaga = null;
    r.itens.forEach((it, i) => {
      if (i > 0 && r.sep) seq.appendChild(h('span', { class: 'sep', 'aria-hidden': 'true' }, r.sep));
      if (it === '?') { vaga = h('div', { class: 'celula vaga' }, h('span', { class: 'interrog' }, '?')); seq.appendChild(vaga); }
      else {
        const c = h('button', { class: 'celula', 'aria-label': ctx.nome(it) || 'item' }, El(it));
        c.addEventListener('click', () => { const t = ctx.nome(it); if (t) { Efeitos.pular(c); ctx.falar(t); } });
        seq.appendChild(c);
      }
    });
    palco.appendChild(seq);
    const lo = linhaOpcoes(ctx, r.opcoes, r.certa, (b, spec) => {
      if (!vaga) return;
      vaga.innerHTML = ''; vaga.classList.remove('vaga'); vaga.classList.add('certa');
      vaga.appendChild(El(spec)); Efeitos.pular(vaga);
    });
    palco.appendChild(lo.linha);
    return {
      dica() { lo.dica(); Efeitos.realcar(vaga); }
    };
  }
});

/* =====================================================================
   MOTOR — arrastar com Pointer Events (dedo, Apple Pencil e mouse)
   Distingue toque (sem mover) de arrasto (mais de 10 px).
   ===================================================================== */
function arrastavel(el, f) {
  el.dataset.toque = '1';
  el.addEventListener('pointerdown', e => {
    if (e.button > 0 || el._ocupado) return;
    e.preventDefault();
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY;
    let arrastando = false;
    el._ocupado = true;
    try { el.setPointerCapture(id); } catch (_) { }
    const mv = ev => {
      if (ev.pointerId !== id) return;
      if (!arrastando && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) { arrastando = true; f.inicio && f.inicio(ev); }
      if (arrastando && f.mover) f.mover(ev);
    };
    const fim = ev => {
      if (ev.pointerId !== id) return;
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', fim); el.removeEventListener('pointercancel', fim);
      el._ocupado = false;
      if (arrastando) f.soltar && f.soltar(ev, ev.type === 'pointercancel');
      else if (ev.type === 'pointerup') f.toque && f.toque(ev);
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', fim); el.addEventListener('pointercancel', fim);
  });
}
function fantasmaDe(el, x, y) {
  const k = Encaixe.escalaDe(el);
  const g = el.cloneNode(true);
  g.classList.add('fantasma'); g.classList.remove('pulsar', 'selecionada', 'tremer');
  Object.assign(g.style, { width: el.offsetWidth + 'px', height: el.offsetHeight + 'px', left: x + 'px', top: y + 'px',
    transform: `translate(-50%, -50%) scale(${(1.08 * k).toFixed(3)})` });
  document.body.appendChild(g);
  return { mover(px, py) { g.style.left = px + 'px'; g.style.top = py + 'px'; }, remover() { g.remove(); } };
}
function alvoSob(x, y, seletor, candidatos, folga) {
  const sob = document.elementFromPoint(x, y);
  const a = sob && sob.closest(seletor);
  if (a && candidatos.includes(a)) return a;
  folga = folga || 24;
  return candidatos.find(c => { const r = c.getBoundingClientRect(); return x >= r.left - folga && x <= r.right + folga && y >= r.top - folga && y <= r.bottom + folga; }) || null;
}

/* =====================================================================
   MECÂNICA 4 — arrastar e classificar em grupos (também aceita tocar no item e depois no cesto)
   rodada: { grupos: [spec], itens: [{v, nome, g: índice do grupo}] }
   ===================================================================== */
Motor.registrar('classificar', {
  montar(palco, r, ctx) {
    const raiz = h('div', { class: 'classificar' });
    const bandeja = h('div', { class: 'bandeja' });
    const cestosBox = h('div', { class: 'cestos' });
    let selecionado = null, ultimoErrado = null, restantes = r.itens.length;
    const limparSel = () => { if (selecionado) selecionado.classList.remove('selecionada'); selecionado = null; };
    const cestos = r.grupos.map((g, gi) => {
      const gs = specDe(g);
      const cab = h('button', { class: 'cab', 'aria-label': ctx.nome(gs) || 'grupo' }, El(Object.assign({}, gs, { legenda: null })),
        gs.legenda ? h('span', { class: 'cab-legenda' }, gs.legenda) : null);
      const itens = h('div', { class: 'itens' });
      const c = h('div', { class: 'cesto' }, cab, itens);
      c._gi = gi; c._itens = itens;
      c.addEventListener('click', () => {
        if (!ctx.ativo) return;
        if (selecionado) soltarEm(selecionado, c);
        else { const t = ctx.nome(gs); if (t) { Efeitos.pular(cab); ctx.falar(t); } }
      });
      cestosBox.appendChild(c);
      return c;
    });
    function soltarEm(peca, cesto) {
      limparSel();
      cestos.forEach(c => c.classList.remove('alvo', 'pulsar'));
      if (+peca._it.g === cesto._gi) {
        peca.classList.remove('pulsar');
        const mini = h('span', { class: 'mini-item' }, El(Object.assign({}, peca._it, { legenda: null })));
        cesto._itens.appendChild(mini);
        peca.remove();
        restantes--;
        if (restantes <= 0) ctx.acertou(cesto); else ctx.passo(mini);
      } else {
        ultimoErrado = peca;
        Efeitos.tremer(cesto);
        ctx.errou(peca);
      }
    }
    const pecas = embaralhar(r.itens.map(specDe)).map(it => {
      const b = h('button', { class: 'opcao' + (largoSpec(it) ? ' largo' : '') + (it.legenda ? ' com-legenda' : ''), 'aria-label': ctx.nome(it) || 'item' }, El(it));
      b._it = it;
      let fant = null;
      arrastavel(b, {
        inicio(e) {
          if (!ctx.ativo) return;
          limparSel();
          fant = fantasmaDe(b, e.clientX, e.clientY);
          b.style.opacity = '.3';
          const t = ctx.nome(it); if (t) ctx.falar(t);
        },
        mover(e) {
          if (!fant) return;
          fant.mover(e.clientX, e.clientY);
          const a = alvoSob(e.clientX, e.clientY, '.cesto', cestos);
          cestos.forEach(c => c.classList.toggle('alvo', c === a));
        },
        soltar(e, cancelado) {
          if (!fant) return;
          fant.remover(); fant = null; b.style.opacity = '';
          cestos.forEach(c => c.classList.remove('alvo'));
          if (cancelado || !ctx.ativo) return;
          const a = alvoSob(e.clientX, e.clientY, '.cesto', cestos);
          if (a) soltarEm(b, a);
        },
        toque() {
          if (!ctx.ativo) return;
          if (selecionado === b) { limparSel(); return; }
          limparSel();
          selecionado = b; b.classList.add('selecionada');
          Som.tocar('toque');
          const t = ctx.nome(it); if (t) ctx.falar(t);
        }
      });
      bandeja.appendChild(b);
      return b;
    });
    raiz.append(bandeja, cestosBox);
    palco.appendChild(raiz);
    return {
      /* Dica neutra: os grupos "acenam" um de cada vez, para a criança olhar de novo cada um (sem indicar onde vai a peça). */
      async dica() {
        for (const c of cestos) { if (!ctx.ativo) return; Efeitos.pular(c.querySelector('.cab') || c); await esperar(450); }
      }
    };
  }
});

/* =====================================================================
   MECÂNICA 5 — ligar pares (arrastar uma linha, ou tocar num item e depois no par)
   rodada: { pares: [[specEsquerda, specDireita], ...] }
   ===================================================================== */
Motor.registrar('ligar', {
  montar(palco, r, ctx) {
    const raiz = h('div', { class: 'ligar' });
    const svg = deSvg('<svg class="linhas" aria-hidden="true"></svg>');
    const colE = h('div', { class: 'coluna esq' }), colD = h('div', { class: 'coluna dir' });
    const pares = r.pares.map((p, i) => ({ a: specDe(p[0]), b: specDe(p[1]), i }));
    let ordemD = embaralhar(pares);
    for (let k = 0; k < 6 && pares.length > 1 && ordemD.every((p, j) => p.i === j); k++) ordemD = embaralhar(pares);
    const fazer = (spec, lado, i) => {
      const b = h('button', { class: 'opcao' + (largoSpec(spec) ? ' largo' : ''), 'aria-label': ctx.nome(spec) || 'item' }, El(spec), h('span', { class: 'ponto' }));
      b._par = i; b._lado = lado; b._spec = spec;
      return b;
    };
    const esq = pares.map(p => fazer(p.a, 'e', p.i));
    const dir = ordemD.map(p => fazer(p.b, 'd', p.i));
    esq.forEach(b => colE.appendChild(b)); dir.forEach(b => colD.appendChild(b));
    raiz.append(svg, colE, colD);
    palco.appendChild(raiz);
    const ligados = [];
    let selecionado = null, temp = null;
    const NS = 'http://www.w3.org/2000/svg';
    const ponto = (b) => {
      const rr = raiz.getBoundingClientRect(), r2 = b.getBoundingClientRect(), k = Encaixe.escalaDe(raiz);
      return [((b._lado === 'e' ? r2.right + 4 : r2.left - 4) - rr.left) / k, (r2.top + r2.height / 2 - rr.top) / k];
    };
    const linha = (x1, y1, x2, y2, cls) => {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2);
      l.setAttribute('stroke-linecap', 'round');
      if (cls === 'ok') { l.setAttribute('stroke', 'var(--ok)'); l.setAttribute('stroke-width', '9'); }
      else { l.setAttribute('stroke', 'var(--foco)'); l.setAttribute('stroke-width', '8'); l.setAttribute('stroke-dasharray', '4 14'); }
      svg.appendChild(l);
      return l;
    };
    const redesenhar = () => {
      svg.innerHTML = '';
      ligados.forEach(([a, b]) => { const p = ponto(a), q = ponto(b); linha(p[0], p[1], q[0], q[1], 'ok'); });
    };
    window.addEventListener('resize', redesenhar);
    ctx.limpar(() => window.removeEventListener('resize', redesenhar));
    const limparSel = () => { if (selecionado) selecionado.classList.remove('selecionada'); selecionado = null; };
    function tentar(x, y) {
      limparSel();
      if (!x || !y || x._lado === y._lado || x._feito || y._feito) return;
      if (x._par === y._par) {
        const a = x._lado === 'e' ? x : y, b = a === x ? y : x;
        a._feito = b._feito = true;
        [a, b].forEach(el => { el.classList.add('certa'); el.classList.remove('pulsar'); Efeitos.selo(el); });
        ligados.push([a, b]); redesenhar();
        if (ligados.length >= pares.length) ctx.acertou(raiz); else ctx.passo(b);
      } else {
        Efeitos.tremer(x);
        ctx.errou(y);
      }
    }
    [...esq, ...dir].forEach(b => {
      arrastavel(b, {
        inicio() {
          if (!ctx.ativo || b._feito) return;
          limparSel();
          const p = ponto(b);
          temp = linha(p[0], p[1], p[0], p[1], 'temp');
          b.classList.add('selecionada');
          const t = ctx.nome(b._spec); if (t) ctx.falar(t);
        },
        mover(e) {
          if (!temp) return;
          const rr = raiz.getBoundingClientRect(), k = Encaixe.escalaDe(raiz);
          temp.setAttribute('x2', (e.clientX - rr.left) / k); temp.setAttribute('y2', (e.clientY - rr.top) / k);
        },
        soltar(e, cancelado) {
          if (!temp) return;
          temp.remove(); temp = null; b.classList.remove('selecionada');
          if (cancelado || !ctx.ativo) return;
          const outros = (b._lado === 'e' ? dir : esq).filter(o => !o._feito);
          const alvo = alvoSob(e.clientX, e.clientY, '.opcao', outros, 12);
          if (alvo) tentar(b, alvo);
        },
        toque() {
          if (!ctx.ativo || b._feito) return;
          if (selecionado && selecionado._lado !== b._lado) { tentar(selecionado, b); return; }
          limparSel();
          selecionado = b; b.classList.add('selecionada');
          Som.tocar('toque');
          const t = ctx.nome(b._spec); if (t) ctx.falar(t);
        }
      });
    });
    return {
      /* Dica: indica por onde começar (um item da esquerda ainda sem par), sem mostrar o par. */
      dica() { Efeitos.realcar(esq.find(x => !x._feito)); }
    };
  }
});

/* =====================================================================
   MECÂNICA 6 — jogo da memória
   rodada: { pares: [[spec, spec], ...] }  (os dois lados podem ser iguais ou diferentes)
   Desvirar a carta errada não é erro: é parte do jogo. Após 3 tentativas sem par, todas aparecem por um instante.
   ===================================================================== */
Motor.registrar('memoria', {
  semErro: true,
  montar(palco, r, ctx) {
    const n = r.pares.length;
    const cartas = embaralhar(r.pares.flatMap((p, i) => [{ s: specDe(p[0]), par: i }, { s: specDe(p[1]), par: i }]));
    const grade = h('div', { class: 'memoria' });
    /* Colunas escolhidas pelo formato da tela: no celular em pé, menos colunas e cartas maiores. */
    const ajustar = () => {
      const pr = palco.getBoundingClientRect(), total = 2 * n;
      const cand = [];
      for (let cols = 2; cols <= Math.min(total, 6); cols++) {
        const rows = Math.ceil(total / cols);
        if (rows * cols - total >= cols) continue;
        cand.push({ cols, rows, tam: Math.min((pr.width - (cols - 1) * 18 - 24) / cols, (pr.height - (rows - 1) * 18 - 24) / rows, 210) });
      }
      /* Maior carta possível; entre as quase iguais, linhas completas e o formato mais parecido com o da tela. */
      const maior = Math.max(...cand.map(c => c.tam));
      const forma = c => Math.abs(Math.log((c.cols / c.rows) / ((pr.width || 1) / (pr.height || 1))));
      const melhor = cand.filter(c => c.tam >= maior - 4)
        .sort((a, b) => ((b.rows * b.cols === total) - (a.rows * a.cols === total)) || forma(a) - forma(b))[0] || { cols: 4, tam: 72 };
      grade.style.setProperty('--cols', melhor.cols);
      grade.style.setProperty('--tam', Math.max(Math.floor(melhor.tam), 72) + 'px');
    };
    let aberta = null, bloqueado = false, feitos = 0, semPar = 0;
    const els = cartas.map(c => {
      const b = h('button', { class: 'carta', 'aria-label': 'carta' },
        h('span', { class: 'lado verso', html: icone('estrela', '#fff') }),
        h('span', { class: 'lado frente' }, El(c.s)));
      b._c = c;
      b.addEventListener('click', async () => {
        if (!ctx.ativo || bloqueado || b.classList.contains('virada')) return;
        b.classList.add('virada'); Som.tocar('virar');
        const t = ctx.nome(c.s); if (t) ctx.falar(t);
        if (!aberta) { aberta = b; return; }
        const a = aberta; aberta = null;
        if (a._c.par === c.par) {
          a.classList.add('par'); b.classList.add('par');
          feitos++; semPar = 0;
          if (feitos >= n) ctx.acertou(grade); else ctx.passo(b);
        } else {
          bloqueado = true; semPar++;
          await esperar(1150);
          if (!ctx.ativo) return;
          a.classList.remove('virada'); b.classList.remove('virada');
          bloqueado = false;
          if (semPar >= 3) { semPar = 0; await mostrarTodas(); }
        }
      });
      grade.appendChild(b);
      return b;
    });
    async function mostrarTodas() {
      bloqueado = true;
      const fechadas = els.filter(e => !e.classList.contains('virada'));
      fechadas.forEach(e => e.classList.add('virada'));
      await esperar(1600);
      if (!ctx.ativo) return;
      fechadas.forEach(e => e.classList.remove('virada'));
      bloqueado = false;
    }
    palco.appendChild(grade);
    ajustar();
    window.addEventListener('resize', ajustar);
    ctx.limpar(() => window.removeEventListener('resize', ajustar));
    return { dica: mostrarTodas };
  }
});

/* =====================================================================
   MECÂNICA 7 — montar a palavra com sílabas ou letras (tocar nas peças na ordem)
   rodada: { imagem?: spec, palavra: "bola", alvo: ["BO","LA"], extras?: ["PA"], dadas?: [índices já postos] }
   ===================================================================== */
Motor.registrar('montar', {
  montar(palco, r, ctx) {
    const raiz = h('div', { class: 'montar' });
    if (r.imagem) {
      const im = specDe(r.imagem);
      raiz.appendChild(blocoEstimulo({ v: im.v, nome: r.palavra || im.nome }, ctx));
    }
    const dadas = new Set(r.dadas || []);
    const casas = h('div', { class: 'casas' });
    const slots = r.alvo.map((p, i) => {
      const c = h('div', { class: 'casa' });
      if (dadas.has(i)) { c.classList.add('cheia'); c._cheia = true; c.appendChild(El('txt:' + p)); }
      casas.appendChild(c);
      return c;
    });
    const pool = embaralhar(r.alvo.filter((_, i) => !dadas.has(i)).concat(r.extras || []));
    const pecasBox = h('div', { class: 'pecas' });
    const proxima = () => slots.findIndex(s => !s._cheia);
    const pecas = pool.map(p => {
      const b = h('button', { class: 'peca', 'aria-label': nomeDe('txt:' + p) }, El('txt:' + p));
      b._v = p;
      b.addEventListener('click', () => {
        if (!ctx.ativo || b.classList.contains('usada') || b.classList.contains('apagada')) return;
        const k = proxima(); if (k < 0) return;
        if (p === r.alvo[k]) {
          b.classList.add('usada'); b.classList.remove('pulsar');
          const s = slots[k]; s._cheia = true; s.classList.add('cheia'); s.appendChild(El('txt:' + p)); Efeitos.pular(s);
          if (proxima() < 0) { ctx.acertou(casas); }
          else { ctx.passo(s); ctx.falar(nomeDe('txt:' + p)); }
        } else ctx.errou(b);
      });
      pecasBox.appendChild(b);
      return b;
    });
    raiz.append(casas, pecasBox);
    palco.appendChild(raiz);
    return {
      /* Dica: tira de jogo uma peça que sobra (não entra na palavra) e realça a casa a preencher. */
      dica() {
        const k = proxima(); if (k < 0) return;
        const falta = {};
        slots.forEach((s, i) => { if (!s._cheia) falta[r.alvo[i]] = (falta[r.alvo[i]] || 0) + 1; });
        const livres = pecas.filter(x => !x.classList.contains('usada') && !x.classList.contains('apagada'));
        const conta = {};
        livres.forEach(x => { conta[x._v] = (conta[x._v] || 0) + 1; });
        const sobra = livres.filter(x => conta[x._v] > (falta[x._v] || 0));
        if (sobra.length) sobra[Math.floor(Math.random() * sobra.length)].classList.add('apagada');
        Efeitos.realcar(slots[k]);
      }
    };
  }
});

/* =====================================================================
   MOTOR — traçados das letras e números (caixa 120 × 160; cada traço é uma lista de pontos)
   Ordem e sentido dos traços seguem o modelo escolar de letra bastão; revisar com pedagogo.
   ===================================================================== */
const TRACADOS = (() => {
  const P = Math.PI;
  const arco = (cx, cy, rx, ry, a0, a1) => {
    const n = Math.max(12, Math.ceil(Math.abs(a1 - a0) * 12)), pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    return pts;
  };
  const curva = (p0, c, p1) => {
    const pts = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); }
    return pts;
  };
  const oito = () => { const pts = []; for (let i = 0; i <= 64; i++) { const t = i / 64 * 2 * P; pts.push([60 - 30 * Math.sin(2 * t), 80 - 58 * Math.cos(t)]); } return pts; };
  return {
    A: [[[60, 18], [22, 142]], [[60, 18], [98, 142]], [[36, 100], [84, 100]]],
    E: [[[34, 20], [34, 140]], [[34, 20], [90, 20]], [[34, 80], [80, 80]], [[34, 140], [90, 140]]],
    I: [[[60, 20], [60, 140]]],
    O: [arco(60, 80, 40, 60, -P / 2, -P / 2 - 2 * P)],
    U: [[[28, 20], [28, 100], ...arco(60, 100, 32, 40, P, 0).slice(1), [92, 20]]],
    '0': [arco(60, 80, 34, 58, -P / 2, -P / 2 - 2 * P)],
    '1': [[[40, 46], [66, 20], [66, 140]]],
    '2': [[...arco(60, 52, 31, 31, P + 0.15, 2 * P + 0.55), [28, 140], [94, 140]]],
    '3': [[...arco(60, 49, 29, 27, P + 0.5, 2.5 * P), ...arco(60, 109, 31, 31, -P / 2, P - 0.5).slice(1)]],
    '4': [[[70, 20], [24, 104], [98, 104]], [[76, 44], [76, 142]]],
    '5': [[[86, 22], [38, 22], [34, 72], ...arco(58, 104, 36, 36, Math.atan2(-32, -24), P - 0.55)]],
    '6': [[...curva([84, 26], [30, 30], [26, 100]), ...arco(60, 104, 34, 34, P, -P + 0.2).slice(1)]],
    '7': [[[24, 22], [96, 22], [46, 142]]],
    '8': [oito()],
    '9': [[...arco(58, 50, 30, 30, 0, -2 * P), [88, 50], [86, 142]]]
  };
})();
function amostrar(pts, passo) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(d / passo));
    for (let k = 1; k <= n; k++) out.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
  }
  return out;
}
const pathD = pts => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');

/* =====================================================================
   MECÂNICA 8 — traçar letras e números sobre o caminho pontilhado
   rodada: { forma: "A", imagem?: spec }
   O traço só avança quando o dedo segue o caminho, a partir do ponto de início, no sentido certo.
   ===================================================================== */
Motor.registrar('tracar', {
  semEscala: true,
  montar(palco, r, ctx) {
    const tracos = (TRACADOS[r.forma] || TRACADOS.I).map(t => amostrar(t, 4));
    const TOL = 19, ADIANTE = 10;
    const raiz = h('div', { class: 'tracar' });
    const modelo = h('button', { class: 'modelo', 'aria-label': r.palavra || r.forma }, El(r.imagem || ('txt:' + r.forma)));
    modelo.addEventListener('click', () => { Efeitos.pular(modelo); ctx.falar(r.palavra || nomeDe('txt:' + r.forma)); });
    const quadro = h('div', { class: 'quadro' });
    const NS = 'http://www.w3.org/2000/svg';
    const todos = tracos.map(pathD).join(' ');
    const svg = deSvg(`<svg viewBox="0 0 120 160" aria-label="Quadro de traçado">
<path d="${todos}" stroke="#EDEDF2" stroke-width="22" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${todos}" stroke="#C7C7CC" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="0.1 8"/>
<g class="feito" fill="none" stroke-linecap="round" stroke-linejoin="round"></g>
<polyline class="dedo" fill="none" stroke="rgba(30,42,74,.18)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" points=""/>
<g class="marcador"></g></svg>`);
    const gFeito = svg.querySelector('.feito'), gMarca = svg.querySelector('.marcador'), dedo = svg.querySelector('.dedo');
    quadro.appendChild(svg);
    raiz.append(modelo, quadro);
    palco.appendChild(raiz);
    let k = 0, idx = 0, concluido = false;
    const linhasFeitas = tracos.map(() => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('stroke', 'var(--cat)'); p.setAttribute('stroke-width', '15');
      gFeito.appendChild(p);
      return p;
    });
    const desenhar = () => {
      tracos.forEach((t, i) => {
        const ate = i < k ? t.length : i === k ? idx + 1 : 0;
        linhasFeitas[i].setAttribute('d', ate > 1 ? pathD(t.slice(0, ate)) : '');
      });
      gMarca.innerHTML = '';
      if (concluido || k >= tracos.length) return;
      const t = tracos[k], [x, y] = t[idx], alvo = t[Math.min(idx + 3, t.length - 1)];
      const ang = Math.atan2(alvo[1] - y, alvo[0] - x) * 180 / Math.PI;
      gMarca.innerHTML = `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="10" fill="var(--ok)" stroke="#fff" stroke-width="2.5"/>
<text y="4.5" font-size="12" font-weight="900" text-anchor="middle" fill="#fff" font-family="ui-rounded,system-ui,sans-serif">${tracos.length > 1 ? k + 1 : ''}</text>
<path d="M14 -6 L24 0 L14 6Z" fill="var(--ok)" transform="rotate(${ang.toFixed(0)})"/></g>`;
    };
    desenhar();
    const paraSvg = (e) => {
      const m = svg.getScreenCTM(); if (!m) return [0, 0];
      const inv = m.inverse();
      return [inv.a * e.clientX + inv.c * e.clientY + inv.e, inv.b * e.clientX + inv.d * e.clientY + inv.f];
    };
    let ativoId = null, percurso = 0, avancou = false, ultimo = null, rastro = [];
    quadro.addEventListener('pointerdown', e => {
      if (!ctx.ativo || concluido || ativoId != null) return;
      e.preventDefault();
      ativoId = e.pointerId; percurso = 0; avancou = false; ultimo = paraSvg(e); rastro = [ultimo];
      try { quadro.setPointerCapture(ativoId); } catch (_) { }
      mover(e);
    });
    const mover = (e) => {
      if (e.pointerId !== ativoId || concluido) return;
      const p = paraSvg(e);
      percurso += Math.hypot(p[0] - ultimo[0], p[1] - ultimo[1]); ultimo = p;
      rastro.push(p); if (rastro.length > 60) rastro.shift();
      dedo.setAttribute('points', rastro.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' '));
      const t = tracos[k];
      let melhor = -1;
      for (let j = idx; j < Math.min(t.length, idx + ADIANTE); j++) if (Math.hypot(t[j][0] - p[0], t[j][1] - p[1]) < TOL) melhor = j;
      if (melhor > idx || (melhor === 0 && idx === 0)) {
        if (melhor > idx) avancou = true;
        idx = melhor;
        if (idx >= t.length - 1) {
          k++; idx = 0;
          if (k >= tracos.length) { concluido = true; desenhar(); dedo.setAttribute('points', ''); ctx.acertou(quadro); return; }
          Som.tocar('passo');
        }
        desenhar();
      }
    };
    const soltar = (e) => {
      if (e.pointerId !== ativoId) return;
      ativoId = null;
      dedo.setAttribute('points', '');
      if (!concluido && !avancou && percurso > 30) ctx.errou(quadro);
    };
    quadro.addEventListener('pointermove', mover);
    quadro.addEventListener('pointerup', soltar);
    quadro.addEventListener('pointercancel', soltar);
    /* Dica: o traço que falta se desenha sozinho, devagar, por cima do caminho (sem mão). */
    const mostrarTraco = () => {
      if (concluido || k >= tracos.length) return;
      const t = tracos[k].slice(idx);
      if (t.length < 2) return;
      svg.querySelectorAll('.guia-anim').forEach(x => x.remove());
      const g = document.createElementNS(NS, 'path');
      g.setAttribute('class', 'guia-anim'); g.setAttribute('d', pathD(t));
      g.setAttribute('fill', 'none'); g.setAttribute('stroke', 'var(--cat)'); g.setAttribute('stroke-width', '7');
      g.setAttribute('stroke-linecap', 'round'); g.setAttribute('stroke-linejoin', 'round'); g.setAttribute('opacity', '.5');
      svg.insertBefore(g, gMarca);
      let L = 400; try { L = g.getTotalLength() || 400; } catch (e) { }
      g.style.strokeDasharray = L.toFixed(1);
      g.style.strokeDashoffset = movimentoReduzido() ? '0' : L.toFixed(1);
      void g.getBoundingClientRect();
      g.style.transition = 'stroke-dashoffset 1.8s ease-in-out, opacity .5s';
      g.style.strokeDashoffset = '0';
      setTimeout(() => { g.style.opacity = '0'; setTimeout(() => g.remove(), 600); }, 3200);
    };
    return { dica: mostrarTraco };
  }
});

/* =====================================================================
   MECÂNICA 9 — programar o caminho com setas
   rodada: { grade: [colunas, linhas], inicio: [x,y], objetivo: [x,y], obstaculos?: [[x,y]],
             personagem: spec, alvo: spec, obstaculo?: spec, max: nº de blocos, repetir?: true }
   Com "repetir", tocar num bloco muda quantas vezes ele anda (1 → 2 → 3 → 4).
   ===================================================================== */
const DIRECOES = { cima: [0, -1], baixo: [0, 1], esquerda: [-1, 0], direita: [1, 0] };
function caminhoMaisCurto(C, L, ini, fim, bloqueio) {
  const chave = (x, y) => x + ',' + y, fila = [[ini[0], ini[1]]], veio = { [chave(ini[0], ini[1])]: null };
  while (fila.length) {
    const [x, y] = fila.shift();
    if (x === fim[0] && y === fim[1]) break;
    for (const [d, [dx, dy]] of Object.entries(DIRECOES)) {
      const nx = x + dx, ny = y + dy, c = chave(nx, ny);
      if (nx < 0 || ny < 0 || nx >= C || ny >= L || bloqueio.has(c) || c in veio) continue;
      veio[c] = { de: chave(x, y), d }; fila.push([nx, ny]);
    }
  }
  const passos = []; let c = chave(fim[0], fim[1]);
  if (!(c in veio)) return null;
  while (veio[c]) { passos.unshift({ d: veio[c].d, casa: c }); c = veio[c].de; }
  return passos;
}
/* Menor número de blocos (cada bloco anda até maxRep casas em linha reta). Devolve [{d, n, casas}] ou null. */
function planoMinimo(C, L, ini, fim, bloqueio, maxRep) {
  const chave = (x, y) => x + ',' + y, alvo = chave(fim[0], fim[1]);
  const veio = { [chave(ini[0], ini[1])]: null }, fila = [[ini[0], ini[1]]];
  while (fila.length) {
    const [x, y] = fila.shift();
    if (chave(x, y) === alvo) break;
    for (const [d, [dx, dy]] of Object.entries(DIRECOES)) {
      const casas = [];
      for (let k = 1; k <= maxRep; k++) {
        const nx = x + dx * k, ny = y + dy * k, c = chave(nx, ny);
        if (nx < 0 || ny < 0 || nx >= C || ny >= L || bloqueio.has(c)) break;
        casas.push(c);
        if (!(c in veio)) { veio[c] = { de: chave(x, y), d, n: k, casas: casas.slice() }; fila.push([nx, ny]); }
        if (c === alvo) break;
      }
    }
  }
  if (!(alvo in veio)) return null;
  const blocos = []; let c = alvo;
  while (veio[c]) { blocos.unshift({ d: veio[c].d, n: veio[c].n, casas: veio[c].casas }); c = veio[c].de; }
  return blocos;
}
Motor.registrar('programar', {
  montar(palco, r, ctx) {
    const [C, L] = r.grade;
    const bloqueio = new Set((r.obstaculos || []).map(([x, y]) => x + ',' + y));
    const raiz = h('div', { class: 'programar' });
    const tab = h('div', { class: 'tabuleiro' });
    const pr = palco.getBoundingClientRect();
    const retrato = pr.height > pr.width;
    const cel = Math.floor(limitar(Math.min((pr.height * (retrato ? 0.5 : 0.92) - 20) / L - 6, (pr.width * (retrato ? 0.92 : 0.5) - 20) / C - 6), 50, 112));
    tab.style.setProperty('--cel', cel + 'px');
    tab.style.gridTemplateColumns = `repeat(${C}, var(--cel))`;
    const casas = {};
    for (let y = 0; y < L; y++) for (let x = 0; x < C; x++) {
      const c = h('div', { class: 'casa-tab' });
      if (bloqueio.has(x + ',' + y)) c.appendChild(El(r.obstaculo || 'emoji:🪨'));
      if (x === r.objetivo[0] && y === r.objetivo[1]) c.appendChild(El(r.alvo));
      casas[x + ',' + y] = c; tab.appendChild(c);
    }
    const pers = h('div', { class: 'personagem' }, El(r.personagem));
    tab.appendChild(pers);
    let pos = r.inicio.slice();
    const posicionar = () => { pers.style.left = (10 + pos[0] * (cel + 6)) + 'px'; pers.style.top = (10 + pos[1] * (cel + 6)) + 'px'; };
    posicionar();
    const limparPegadas = () => Object.values(casas).forEach(c => c.querySelectorAll('.pegada').forEach(p => p.remove()));
    const pegada = (x, y) => { const c = casas[x + ',' + y]; if (c && !c.querySelector('.pegada')) c.appendChild(h('span', { class: 'pegada' })); };

    const prog = [];
    let rodando = false;
    const fita = h('div', { class: 'fita', 'aria-label': 'Sequência de setas' });
    const blocos = [];
    for (let i = 0; i < r.max; i++) {
      const b = h('button', { class: 'bloco', 'aria-label': 'espaço para seta' });
      b.addEventListener('click', () => {
        if (!ctx.ativo || rodando || !prog[i]) return;
        if (r.repetir) prog[i].n = prog[i].n >= 4 ? 1 : prog[i].n + 1;
        else prog.splice(i, 1);
        Som.tocar('toque'); desenharFita();
      });
      blocos.push(b); fita.appendChild(b);
    }
    function desenharFita() {
      blocos.forEach((b, i) => {
        const p = prog[i];
        b.className = 'bloco' + (p ? ' cheio' : '');
        b.innerHTML = p ? icone(p.d) + (r.repetir ? `<span class="vezes">×${p.n}</span>` : '') : '';
      });
    }
    const setas = h('div', { class: 'setas' });
    const posSeta = { cima: '1 / 2', esquerda: '2 / 1', baixo: '2 / 2', direita: '2 / 3' };
    const botoesSeta = {};
    ['cima', 'esquerda', 'baixo', 'direita'].forEach(d => {
      const [linha, coluna] = posSeta[d].split(' / ');
      const b = h('button', { class: 'seta-btn', 'aria-label': 'seta para ' + d, html: icone(d, '#fff'), style: { gridRow: linha, gridColumn: coluna } });
      b.addEventListener('click', () => {
        if (!ctx.ativo || rodando) return;
        if (prog.length >= r.max) { Efeitos.tremer(fita); Som.tocar('tente'); return; }
        prog.push({ d, n: 1 }); b.classList.remove('pulsar');
        Som.tocar('toque'); desenharFita();
      });
      botoesSeta[d] = b; setas.appendChild(b);
    });
    const apagar = h('button', { class: 'btn-icone', 'aria-label': 'apagar a última seta', html: icone('apagar') });
    apagar.addEventListener('click', () => { if (!ctx.ativo || rodando || !prog.length) return; prog.pop(); Som.tocar('toque'); desenharFita(); });
    const ir = h('button', { class: 'btn-ir', 'aria-label': 'andar', html: icone('play', '#fff') });
    ir.addEventListener('click', executar);
    const comandos = h('div', { class: 'comandos' }, fita, setas, h('div', { class: 'acoes-prog' }, apagar, ir));
    raiz.append(tab, comandos);
    palco.appendChild(raiz);
    desenharFita();

    async function executar() {
      if (!ctx.ativo || rodando) return;
      if (!prog.length) { Object.values(botoesSeta).forEach(b => Efeitos.tremer(b)); return; }
      rodando = true; ir.classList.remove('pulsar');
      limparPegadas(); pos = r.inicio.slice(); posicionar();
      await esperar(200);
      for (let i = 0; i < prog.length; i++) {
        blocos[i].classList.add('ativo');
        for (let rep = 0; rep < prog[i].n; rep++) {
          if (!ctx.ativo) return;
          const [dx, dy] = DIRECOES[prog[i].d], nx = pos[0] + dx, ny = pos[1] + dy;
          if (nx < 0 || ny < 0 || nx >= C || ny >= L || bloqueio.has(nx + ',' + ny)) {
            blocos[i].classList.remove('ativo');
            return falhar('Opa, ali não dá para passar. Vamos tentar de novo?');
          }
          pegada(pos[0], pos[1]);
          pos = [nx, ny]; posicionar(); Som.tocar('andar');
          await esperar(400);
          if (pos[0] === r.objetivo[0] && pos[1] === r.objetivo[1]) {
            blocos[i].classList.remove('ativo');
            rodando = false;
            ctx.acertou(pers);
            return;
          }
        }
        blocos[i].classList.remove('ativo');
      }
      return falhar('Ainda não chegou. Vamos tentar de novo?');
    }
    async function falhar(frase) {
      Efeitos.tremer(pers);
      ctx.errou(pers, frase);
      await esperar(1300);
      if (!ctx.ativo) return;
      pos = r.inicio.slice(); posicionar(); limparPegadas();
      rodando = false;
    }
    const solucao = () => planoMinimo(C, L, r.inicio, r.objetivo, bloqueio, r.repetir ? 4 : 1) || [];
    return {
      /* Dica: pegadas mostram o caminho no tabuleiro; a criança ainda escolhe as setas sozinha. */
      dica() {
        const s = solucao();
        s.forEach(b => b.casas.forEach(c => { const [x, y] = c.split(',').map(Number); pegada(x, y); }));
      }
    };
  }
});

/* =====================================================================
   MOTOR — formas extras para traçar (estrela e círculo)
   ===================================================================== */
(function () {
  const P = Math.PI, pts = [];
  for (let i = 0; i <= 10; i++) {
    const a = -P / 2 + i * P / 5, r = i % 2 ? 21 : 52;
    pts.push([60 + r * Math.cos(a), 86 + r * Math.sin(a)]);
  }
  TRACADOS.ESTRELA = [pts];
  const c = [];
  for (let i = 0; i <= 48; i++) { const a = -P / 2 - i / 48 * 2 * P; c.push([60 + 44 * Math.cos(a), 80 + 44 * Math.sin(a)]); }
  TRACADOS.CIRCULO = [c];
})();

/* =====================================================================
   MECÂNICA 10 — completar a grade (sudoku 4 × 4 e quadros lógicos)
   rodada: { grade: [[spec | ""]], solucao: [[spec]], opcoes: [spec], blocos?: [linhas, colunas] }
   Toque numa casa vazia e depois no símbolo (ou no símbolo e depois na casa).
   ===================================================================== */
Motor.registrar('grade', {
  montar(palco, r, ctx) {
    const N = r.solucao.length, M = r.solucao[0].length;
    const [bl, bc] = r.blocos || [2, 2];
    const pr = palco.getBoundingClientRect(), retrato = pr.height > pr.width;
    const gc = Math.floor(limitar(Math.min((pr.height * (retrato ? 0.55 : 0.9) - 30) / N, (pr.width * (retrato ? 0.9 : 0.55) - 30) / M), 56, 116));
    const raiz = h('div', { class: 'grade-jogo' });
    const tab = h('div', { class: 'grade-tab', style: { gridTemplateColumns: `repeat(${M}, ${gc}px)`, gridAutoRows: gc + 'px' } });
    let sel = null, selOp = null, vazias = 0;
    const iguais = (a, b) => specDe(a).v === specDe(b).v;
    const celulas = [];
    r.grade.forEach((linha, i) => linha.forEach((v, j) => {
      const c = h('button', { class: 'gcel', 'aria-label': v ? (ctx.nome(v) || 'casa preenchida') : 'casa vazia' });
      if ((Math.floor(i / bl) + Math.floor(j / bc)) % 2) c.classList.add('bloco-alt');
      c._i = i; c._j = j;
      if (v) { c.classList.add('dada'); c.appendChild(El(v)); }
      else {
        vazias++; c.classList.add('vazia');
        c.addEventListener('click', () => {
          if (!ctx.ativo || !c.classList.contains('vazia')) return;
          if (selOp) { const o = selOp; limpar(); colocar(c, o._spec, o); return; }
          limpar(); sel = c; c.classList.add('selecionada'); Som.tocar('toque');
        });
      }
      celulas.push(c); tab.appendChild(c);
    }));
    const limpar = () => { if (sel) sel.classList.remove('selecionada'); if (selOp) selOp.classList.remove('selecionada'); sel = selOp = null; };
    function colocar(c, spec, botao) {
      if (iguais(spec, r.solucao[c._i][c._j])) {
        c.classList.remove('vazia', 'pulsar'); c.classList.add('certa');
        c.appendChild(El(spec)); Encaixe.elementos(c);
        vazias--;
        palheta.forEach(b => b.classList.remove('pulsar'));
        if (vazias <= 0) ctx.acertou(tab); else ctx.passo(c);
      } else { Efeitos.tremer(c); ctx.errou(botao || c); }
    }
    const linhaOp = h('div', { class: 'opcoes grade-palheta' });
    const palheta = r.opcoes.map(o => {
      const s = specDe(o);
      const b = h('button', { class: 'opcao', 'aria-label': ctx.nome(s) || 'símbolo' }, El(s));
      b._spec = s;
      b.addEventListener('click', () => {
        if (!ctx.ativo) return;
        if (sel) { const c = sel; limpar(); colocar(c, s, b); return; }
        limpar(); selOp = b; b.classList.add('selecionada'); Som.tocar('toque');
      });
      linhaOp.appendChild(b);
      return b;
    });
    raiz.append(tab, linhaOp);
    palco.appendChild(raiz);
    return {
      /* Dica: escolhe a casa vazia mais fácil (a que tem menos símbolos possíveis), sem dizer qual símbolo vai nela. */
      dica() {
        const vaziasAgora = celulas.filter(x => x.classList.contains('vazia'));
        if (!vaziasAgora.length) return;
        const valor = x => x.classList.contains('vazia') ? null : r.solucao[x._i][x._j];
        const possiveis = c => r.opcoes.filter(o => !celulas.some(x => {
          const v = valor(x); if (!v || !iguais(v, o)) return false;
          return x._i === c._i || x._j === c._j || (Math.floor(x._i / bl) === Math.floor(c._i / bl) && Math.floor(x._j / bc) === Math.floor(c._j / bc));
        })).length;
        const c = vaziasAgora.reduce((a, b) => possiveis(b) < possiveis(a) ? b : a);
        limpar(); sel = c; c.classList.add('selecionada');
        Efeitos.realcar(c);
      }
    };
  }
});

/* =====================================================================
   CONTROLE DO JOGO — rodadas, feedback, dica, adaptação de nível, figurinhas e tempo de sessão
   ===================================================================== */
const ORDEM_NIVEIS = ['4-5', '6-7', '8'];
function nivelDe(c, cat) {
  const n = c.nivel[cat];
  if (n && CONTEUDO.de(cat, n).length) return n;
  return c.faixa;
}

const FRASES_ACERTO = ['Isso!', 'Muito bem!', 'Você conseguiu!', 'Boa!', 'Mandou bem!'];
const FRASES_TENTE = ['Tente de novo.', 'Quase! Tente outra vez.', 'Vamos tentar outra vez?', 'Olhe com calma e tente de novo.'];

/* =====================================================================
   AULINHA — antes de a criança tentar, o Léo mostra um exemplo resolvido (animação Remotion + fala).
   Atividades com o campo "aula" ({ fala, exemplo }) mostram a sua própria aula na primeira vez; as demais mostram,
   uma única vez por criança, a demonstração geral da mecânica. Sem as animações carregadas, nada é mostrado.
   ===================================================================== */
const AULAS_MEC = {
  tocar: { fala: 'Olhe as figuras com calma e toque na resposta certa. Se errar, é só tentar de novo!',
    exemplo: { estimulo: ['emoji:🐶'], opcoes: ['emoji:🐱', 'emoji:🐶', 'emoji:🐰'], certa: 1 } },
  sequencia: { fala: 'Olhe a fila e descubra o que vem depois. Então toque na resposta.',
    exemplo: { itens: ['emoji:🍎', 'emoji:🍌', 'emoji:🍎', 'emoji:🍌', '?'], opcoes: ['emoji:🍌', 'emoji:🍎'], certa: 1 } },
  classificar: { fala: 'Coloque o dedo numa figura, arraste até a caixa certa e solte.',
    exemplo: { grupos: ['peca:circulo:vermelho', 'peca:circulo:azul'], itens: [{ v: 'peca:estrela:vermelho', g: 0 }, { v: 'peca:lua:azul', g: 1 }] } },
  ligar: { fala: 'Coloque o dedo numa figura e arraste até o par dela, do outro lado.',
    exemplo: { pares: [['emoji:🐝', 'emoji:🌸'], ['emoji:🐭', 'emoji:🧀']] } },
  memoria: { fala: 'Toque numa carta para virar. Depois toque em outra. Se formarem um par, você achou!',
    exemplo: { pares: [['emoji:🍎', 'emoji:🍎'], ['emoji:⭐', 'emoji:⭐']] } },
  contar: { fala: 'Toque em cada figura para contar. Depois toque no número que você contou.',
    exemplo: { grupos: [{ v: 'emoji:🍎', n: 3 }], opcoes: ['num:2', 'num:3', 'num:4'] } },
  montar: { fala: 'Toque nas peças na ordem certa para montar a palavra.',
    exemplo: { estimulo: ['emoji:⚽'], alvo: ['BO', 'LA'], extras: ['PA'] } },
  grade: { fala: 'Em cada linha e em cada coluna, nada pode repetir. Descubra o que falta em cada casa.',
    exemplo: { quadro: [['emoji:🍎', 'emoji:🍌'], ['emoji:🍌', '']], opcoes: ['emoji:🍌', 'emoji:🍎'], certa: 1 } },
  tracar: { fala: 'Coloque o dedo na bolinha verde e siga o caminho de pontinhos, devagar, sem tirar o dedo da tela.',
    exemplo: { forma: 'A' } },
  programar: { fala: 'Escolha as setas para montar o caminho. Depois toque no botão verde e veja o que acontece.',
    exemplo: { grade: [3, 1], inicio: [0, 0], objetivo: [2, 0], personagem: 'emoji:🐰', alvo: 'emoji:🥕', max: 2 } }
};
const Aula = {
  /* O exemplo da demonstração sai da própria atividade (as mesmas figuras que a criança vai ver em seguida),
     para não mostrar bichos numa atividade de planetas. Se a rodada não servir, vale o exemplo genérico. */
  exemploDaAtividade(atv) {
    const v = (x) => x == null ? x : typeof x === 'number' ? 'num:' + x : typeof x === 'string' ? x : x.v;
    const R = atv.rodadas || [], r = R[0];
    if (!r) return null;
    try {
      switch (atv.mecanica) {
        case 'tocar': {
          let ops = (r.opcoes || []).map(v), certa = r.certa;
          if (ops.length < 2 || typeof certa !== 'number') return null;
          if (ops.length > 3) { const outras = ops.filter((_, i) => i !== certa).slice(0, 2); ops = [outras[0], ops[certa], outras[1]].filter(Boolean); certa = 1; }
          return { estimulo: (r.estimulo || []).slice(0, 1).map(v), opcoes: ops, certa };
        }
        case 'sequencia': {
          const ops = (r.opcoes || []).map(v);
          if (!r.itens || ops.length < 2 || typeof r.certa !== 'number') return null;
          return { itens: r.itens.slice(-5).map(v), opcoes: ops.slice(0, 3), certa: r.certa < 3 ? r.certa : 0 };
        }
        case 'classificar': {
          if (!r.grupos || r.grupos.length < 2) return null;
          const itens = [0, 1].map(g => (r.itens || []).find(i => i.g === g)).filter(Boolean).map(i => ({ v: v(i), g: i.g }));
          return itens.length === 2 ? { grupos: r.grupos.slice(0, 2).map(v), itens } : null;
        }
        case 'ligar': case 'memoria':
          return r.pares && r.pares.length >= 2 ? { pares: r.pares.slice(0, 2).map(p => p.map(v)) } : null;
        case 'contar': {
          /* a rodada mais curta, para a contagem caber na demonstração */
          const total = (x) => (x.grupos || []).reduce((a, g) => a + (g.n || 0), 0);
          const simples = R.filter(x => x.grupos && x.grupos.length === 1 && !x.grupos[0].saem && total(x) <= 5).sort((a, b) => total(a) - total(b))[0];
          return simples ? { grupos: simples.grupos.map(g => ({ v: v(g), n: g.n })), opcoes: (simples.opcoes || []).map(v) } : null;
        }
        case 'montar': return r.alvo ? { estimulo: r.imagem ? [v(r.imagem)] : [], alvo: r.alvo, extras: (r.extras || []).slice(0, 1) } : null;
        case 'grade': {
          const ops = (r.opcoes || []).map(v).filter(Boolean);
          return ops.length >= 2 ? { quadro: [[ops[0], ops[1]], [ops[1], '']], opcoes: [ops[1], ops[0]], certa: 1 } : null;
        }
        case 'tracar': return r.forma ? { forma: r.forma } : null;
        case 'programar': return r.personagem && r.alvo ? { grade: [3, 1], inicio: [0, 0], objetivo: [2, 0], personagem: v(r.personagem), alvo: v(r.alvo), max: 2 } : null;
      }
    } catch (e) { }
    return null;
  },
  dados(atv) {
    if (atv.aula && atv.aula.fala && atv.aula.exemplo) return { chave: atv.id, fala: atv.aula.fala, exemplo: atv.aula.exemplo };
    const g = AULAS_MEC[atv.mecanica];
    /* uma demonstração por tipo de jogo em cada módulo, sempre com as figuras daquele módulo */
    return g ? { chave: 'mec:' + atv.mecanica + ':' + atv.categoria, fala: g.fala, exemplo: this.exemploDaAtividade(atv) || g.exemplo } : null;
  },
  async talvez(atv) {
    const A = window.GutAnim, d = this.dados(atv), c = criancaAtiva();
    if (!A || !d || !c || window.GUTKIDS_SEM_AULA || !A.mecanicas.includes(atv.mecanica) || EST.config.aulas === false) return;
    c.aulas = c.aulas || {};
    if (c.aulas[d.chave]) return;
    c.aulas[d.chave] = 1; salvar();
    try { await this.mostrar(atv, d); } catch (e) { console.error('Aula', e); }
  },
  mostrar(atv, d) {
    return new Promise(fim => {
      const palco = $('.palco'); if (!palco) return fim();
      const tela = h('div', { class: 'aula-anim' });
      const pular = h('button', { class: 'btn-fim principal aula-pular', 'aria-label': 'Pular a explicação e jogar' }, deSvg(icone('play')), 'Vamos jogar');
      const caixa = h('div', { class: 'aula', role: 'dialog', 'aria-label': 'O Léo mostra como se faz' },
        h('div', { class: 'aula-topo' }, Mascote.el('feliz'), h('p', null, 'Olha só como se faz!')), tela, pular);
      palco.innerHTML = ''; palco.appendChild(caixa);
      const segundos = Math.max(6, Math.min(14, d.fala.length * 0.075 + 1.5));
      const ex = atv.mecanica === 'programar' ? Object.assign({}, d.exemplo, { alvoFig: d.exemplo.alvo, alvo: undefined }) : d.exemplo;
      const anim = window.GutAnim.aula(tela, { mecanica: atv.mecanica, exemplo: ex, cor: (CAT[atv.categoria] || {}).cor || '#5E5CE6', segundos });
      let feito = false;
      const sair = () => { if (feito) return; feito = true; try { anim.parar(); } catch (e) { } Voz.parar(); caixa.remove(); fim(); };
      pular.addEventListener('click', () => { Som.tocar('toque'); sair(); });
      App.instrucao = { texto: d.fala, lang: 'pt-BR' };
      Telas.balaoInstrucao(d.fala);
      Promise.all([Voz.falar(d.fala), anim.fim]).then(() => esperar(700)).then(sair);
    });
  }
};

const Jogo = {
  atv: null, fila: [], pos: 0, ctx: null, ctrl: null,
  errosRodada: 0, errosSeguidos: 0, repetidas: 0, sinal: null, series: {},

  iniciar(atv) {
    this.encerrarRodada();
    this.atv = atv;
    Gravacoes.preparar(atv.id);
    Teste.iniciar(atv);
    this.fila = atv.rodadas.map((r, i) => ({ r, i, volta: false }));
    this.pos = 0; this.repetidas = 0; this.sinal = null;
    if (!this.series[atv.categoria]) this.series[atv.categoria] = { acertos: 0 };
    Telas.jogo(atv);
    Aula.talvez(atv).then(() => { if (this.atv === atv) this.rodada(); });
  },

  encerrarRodada() {
    if (this.ctx) {
      this.ctx.ativo = false;
      this.ctx.limpezas.forEach(f => { try { f(); } catch (e) { } });
    }
    this.ctx = null; this.ctrl = null;
    $$('.fantasma,.particula').forEach(x => x.remove());
  },

  /* como: motivo da saída para o registro de teste (saiu, tempo, adulto). */
  sair(como) { Teste.fechar(como || 'saiu'); this.encerrarRodada(); Voz.parar(); this.atv = null; },

  async rodada() {
    this.encerrarRodada();
    const palco = $('.palco');
    if (!palco || !this.atv) return;
    if (this.pos >= this.fila.length) return this.concluir();
    const item = this.fila[this.pos], r = item.r, atv = this.atv;
    this.errosRodada = 0; this.errosSeguidos = 0;
    palco.innerHTML = '';
    Telas.pontosRodada(this.fila.length, this.pos);
    /* Partes separadas: cada uma pode ter a sua gravação. */
    const fala = [item.volta ? 'Vamos tentar esta de novo.' : null, r.fala || atv.instrucao].filter(Boolean);
    Telas.balaoInstrucao(fala);
    const ctx = this.criarCtx(item);
    this.ctx = ctx;
    const mec = Motor.mecanicas[atv.mecanica];
    if (!mec) { console.error('Mecânica desconhecida', atv.mecanica); return; }
    /* Palco interno: a mecânica monta aqui; se não couber, o conjunto é reduzido sem sair da tela. */
    const pin = h('div', { class: 'palco-in' });
    if (mec.semEscala) pin.dataset.semEscala = '1';
    palco.appendChild(pin);
    try { this.ctrl = mec.montar(pin, r, ctx) || {}; }
    catch (e) { console.error('Falha ao montar rodada', atv.id, item.i, e); this.pos++; return this.rodada(); }
    Encaixe.elementos(pin);
    if (!mec.semEscala) Encaixe.palco(pin);
    App.instrucao = { texto: fala, lang: 'pt-BR' };
    await Voz.falar(fala);
    if (this.ctx === ctx) Teste.instrucaoOuvida();
  },

  criarCtx(item) {
    const self = this, atv = this.atv;
    const lang = atv.categoria === 'ingles' ? 'en-US' : 'pt-BR';
    const semErro = !!(Motor.mecanicas[atv.mecanica] || {}).semErro;
    const ctx = {
      ativo: true, perfil: atv.perfil, lang, limpezas: [],
      nome: nomeDe,
      falar: (t, l) => Voz.falar(t, l || lang),
      limpar(fn) { ctx.limpezas.push(fn); },
      passo(el) {
        if (!ctx.ativo) return;
        self.errosSeguidos = 0;
        Som.tocar('passo');
        Efeitos.particulas(el, 5);
      },
      errou(el, frase) {
        if (!ctx.ativo) return;
        self.errosRodada++; self.errosSeguidos++;
        self.series[atv.categoria].acertos = 0;
        Som.tocar('tente');
        Efeitos.tremer(el);
        self.registrarErro(item);
        Teste.erro();
        if (self.errosSeguidos >= 2 && self.errosSeguidos % 2 === 0) {
          /* Dois erros seguidos: dica visual + dica falada; o nível desce ao fim da atividade. */
          self.sinal = 'descer';
          Teste.dica();
          try { self.ctrl && self.ctrl.dica && self.ctrl.dica(); } catch (e) { }
          Voz.falar([frase, 'Olha a dica:', item.r.dica || atv.dica]);
        } else {
          Voz.falar(frase || sortear(FRASES_TENTE));
        }
      },
      async acertou(el) {
        if (!ctx.ativo) return;
        ctx.ativo = false;
        Teste.rodadaFeita(item.i);
        Som.tocar('acerto');
        Efeitos.particulas(el, 11);
        Efeitos.pular(el);
        Mascote.festejar();
        if (!semErro) {
          const s = self.series[atv.categoria];
          if (self.errosRodada === 0) { s.acertos++; if (s.acertos >= 3) { self.sinal = 'subir'; s.acertos = 0; } }
        }
        /* Itens com erro voltam mais tarde, uma vez, no fim da atividade. */
        if (self.errosRodada > 0 && !item.volta && self.repetidas < 2) {
          self.fila.push({ r: item.r, i: item.i, volta: true });
          self.repetidas++;
        }
        await esperar(250);
        await Voz.falar(item.r.reforco || sortear(FRASES_ACERTO));
        await esperar(movimentoReduzido() ? 300 : 650);
        if (self.ctx !== ctx) return;
        self.pos++;
        self.rodada();
      }
    };
    return ctx;
  },

  registrarErro(item) {
    const c = criancaAtiva(), k = this.atv.id + '#' + item.i;
    c.erros[k] = (c.erros[k] || 0) + 1;
    salvar();
  },

  aplicarNivel() {
    const c = criancaAtiva(), cat = this.atv.categoria;
    const atual = ORDEM_NIVEIS.indexOf(nivelDe(c, cat)), base = ORDEM_NIVEIS.indexOf(c.faixa);
    let i = atual;
    /* Limite: no máximo um nível acima ou abaixo do perfil escolhido pelos responsáveis. */
    if (this.sinal === 'subir') i = Math.min(atual + 1, base + 1, ORDEM_NIVEIS.length - 1);
    if (this.sinal === 'descer') i = Math.max(atual - 1, base - 1, 0);
    const novo = ORDEM_NIVEIS[i];
    if (i === atual || !CONTEUDO.de(cat, novo).length) return null;
    c.nivel[cat] = novo;
    return i > atual ? 'subiu' : 'desceu';
  },

  concluir() {
    const atv = this.atv, c = criancaAtiva();
    Teste.fechar('concluiu');
    this.encerrarRodada();
    c.feitas[atv.id] = (c.feitas[atv.id] || 0) + 1;
    const nova = !c.figurinhas[atv.id];
    c.figurinhas[atv.id] = true;
    const mudanca = this.aplicarNivel();
    this.sinal = null;
    salvar(true);
    Telas.fimAtividade(atv, nova, mudanca);
  }
};

/* ---------- Tempo de sessão: conta só com a tela visível e fora da área dos responsáveis ---------- */
const Sessao = {
  ultimo: 0,
  iniciar() {
    this.ultimo = Date.now();
    setInterval(() => this.tick(), 5000);
    ['touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, () => Som.acordar(), { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { try { if (document.hidden && Som.mudo) Som.mudo.pause(); } catch (e) { } });
    document.addEventListener('visibilitychange', () => {
      this.ultimo = Date.now();
      if (document.hidden) { Voz.parar(); salvar(true); }
    });
  },
  limiteMs() { return (+EST.config.duracao || CONFIG.duracaoPadrao) * 60000; },
  esgotou() { return EST.sessao.usadoMs >= this.limiteMs(); },
  tick() {
    const agora = Date.now(), dt = Math.min(agora - this.ultimo, 15000);
    this.ultimo = agora;
    if (document.hidden || !['mapa', 'categoria', 'jogo', 'album'].includes(App.tela)) return;
    EST.sessao.usadoMs += dt; EST.sessao.ultimo = agora;
    if (App.cat && (App.tela === 'jogo' || App.tela === 'categoria')) {
      const c = criancaAtiva(); c.tempo[App.cat] = (c.tempo[App.cat] || 0) + dt;
    }
    salvar();
    if (this.esgotou()) {
      /* Espera o fim da atividade em andamento; depois de 3 minutos extras, encerra assim mesmo. */
      if (App.tela !== 'jogo' || EST.sessao.usadoMs > this.limiteMs() + 180000) { Jogo.sair('tempo'); Telas.descanso(); }
    }
  },
  /* Ao tocar para começar: depois do descanso (ou de uma longa pausa) começa uma sessão nova. */
  verificarNova() {
    const s = EST.sessao, agora = Date.now(), pausa = CONFIG.descansoMin * 60000;
    if (s.encerradaEm && agora - s.encerradaEm >= pausa) { s.usadoMs = 0; s.encerradaEm = 0; }
    else if (!s.encerradaEm && s.ultimo && agora - s.ultimo >= pausa) s.usadoMs = 0;
    salvar(true);
  },
  liberar() { EST.sessao.usadoMs = 0; EST.sessao.encerradaEm = 0; salvar(true); }
};

/* =====================================================================
   APRESENTAÇÃO — ENCAIXE: nenhum elemento sai da caixa onde está
   1) Em caixas de tamanho fixo (opções, cartas, células, figurinhas), texto e emoji encolhem até caber.
   2) No palco, se o conjunto da rodada não couber na tela, ele é reduzido por inteiro, a partir do centro.
   ===================================================================== */
const CAIXAS_FIXAS = '.gcel, .opcao:not(.largo), .celula, .carta, .cesto .cab .el, .mini-item, .obj, .slot, .fig, .modelo, .casa-tab, .personagem, .figurinha-grande, .ic-cat';
const FORA_DO_ENCAIXE = '.selo-ok, .ponto, .num, .vezes, .pegada, .particula, .ouvir';

const Encaixe = {
  elementos(raiz) {
    (raiz || document).querySelectorAll('.el-texto, .el-emoji, .legenda').forEach(t => {
      const fixa = t.closest(CAIXAS_FIXAS);
      if (!fixa) return;
      /* A referência é o próprio quadro do elemento visual (.el), que já tem a margem interna da caixa. */
      const elv = t.closest('.el');
      const caixa = elv && fixa.contains(elv) && elv.offsetWidth ? elv : fixa;
      const b0 = caixa.getBoundingClientRect();
      const chave = Math.round(b0.width) + 'x' + Math.round(b0.height);
      if (t._encaixe === chave) return;
      t.style.fontSize = '';
      for (let i = 0; i < 5; i++) {
        const b = caixa.getBoundingClientRect(), r = t.getBoundingClientRect();
        if (!b.width || !r.width || !r.height) break;
        const folga = caixa === fixa ? Math.min(b.width, b.height) * 0.1 : 2;
        const k = Math.min((b.width - folga) / r.width, (b.height - folga) / r.height);
        if (k >= 1) break;
        const fs = parseFloat(getComputedStyle(t).fontSize) || 16;
        t.style.fontSize = Math.max(8, fs * k * 0.96).toFixed(1) + 'px';
      }
      t._encaixe = chave;
    });
  },

  /* Reduz o palco interno se o conteúdo passar das bordas. Devolve a escala aplicada. */
  palco(pin) {
    if (!pin || !pin.isConnected) return 1;
    pin.style.transform = '';
    const p = pin.getBoundingClientRect();
    if (!p.width || !p.height) return 1;
    let u = null;
    pin.querySelectorAll('*').forEach(el => {
      if (el.closest(FORA_DO_ENCAIXE) || (el.ownerSVGElement && el.ownerSVGElement !== el)) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      u = u ? { l: Math.min(u.l, r.left), t: Math.min(u.t, r.top), r: Math.max(u.r, r.right), b: Math.max(u.b, r.bottom) } : { l: r.left, t: r.top, r: r.right, b: r.bottom };
    });
    if (!u) return 1;
    const cx = p.left + p.width / 2, cy = p.top + p.height / 2, m = 6;
    /* Só reduz quando algo passa de fato da borda (conteúdo que apenas encosta nela fica como está). */
    let k = 1;
    if (u.l < p.left - 2) k = Math.min(k, (cx - p.left - m) / (cx - u.l));
    if (u.r > p.right + 2) k = Math.min(k, (p.right - m - cx) / (u.r - cx));
    if (u.t < p.top - 2) k = Math.min(k, (cy - p.top - m) / (cy - u.t));
    if (u.b > p.bottom + 2) k = Math.min(k, (p.bottom - m - cy) / (u.b - cy));
    if (k < 0.995) pin.style.transform = `scale(${Math.max(0.4, k * 0.98).toFixed(3)})`;
    return k;
  },

  /* Escala visual aplicada a um elemento (para converter medidas de tela em medidas internas). */
  escalaDe(el) { return el.offsetWidth ? (el.getBoundingClientRect().width / el.offsetWidth) || 1 : 1; },

  iniciar() {
    let pendente = false;
    const rodar = () => { pendente = false; Encaixe.elementos($('#app')); };
    const agendar = () => { if (!pendente) { pendente = true; requestAnimationFrame(rodar); } };
    try { new MutationObserver(agendar).observe($('#app'), { childList: true, subtree: true }); } catch (e) { }
    let t = null;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        $$('#app .el-texto, #app .el-emoji, #app .legenda').forEach(x => { x._encaixe = null; });
        Encaixe.elementos($('#app'));
        const pin = $('.palco-in');
        if (pin && !pin.dataset.semEscala) Encaixe.palco(pin);
      }, 180);
    });
  }
};

/* =====================================================================
   REGISTRO DE TESTE (Fase 1 · validação com crianças)
   Só registra com o "modo de teste" ligado na área dos responsáveis. Fica apenas neste aparelho.
   Uma linha por atividade iniciada:
     s  sessão (hora em que tocaram em Começar)      c  criança (id interno) e b, o bichinho
     a  atividade                                   ini início
     t1 ms entre o fim da primeira instrução e o primeiro toque num alvo (0 = tocou antes de a fala acabar)
     d  duração                                     r/R rodadas feitas / total
     e  erros     h dicas     v toques fora dos alvos     o pedidos para ouvir de novo
     f  como terminou: concluiu | saiu | tempo (fim da sessão) | adulto (abriu a área dos responsáveis) | recomeçou | fechou
     j  jogou de novo (a mesma criança já tinha concluído esta atividade nesta sessão)
   ===================================================================== */
const Teste = {
  atual: null, sessao: Date.now(),
  /* O que conta como "alvo": botões, peças de arrastar (data-toque), cestos, área de traçar e casas vazias da grade. */
  ALVO: 'button, select, input, textarea, [data-toque], .cesto, .quadro, .vazia',
  ligado() { return !!EST.config.modoTeste; },
  registros() { return Array.isArray(EST.teste) ? EST.teste : (EST.teste = []); },
  novaSessao() { this.sessao = Date.now(); },
  iniciar(atv) {
    this.fechar('recomeçou');
    if (!this.ligado()) return;
    const c = criancaAtiva();
    const j = this.registros().some(x => x.s === this.sessao && x.c === c.id && x.a === atv.id && x.f === 'concluiu');
    this.atual = { s: this.sessao, c: c.id, b: c.avatar, a: atv.id, ini: Date.now(), pronto: 0, t1: null, d: 0,
                   r: 0, R: atv.rodadas.length, e: 0, h: 0, v: 0, o: 0, f: '', j };
  },
  instrucaoOuvida() { const a = this.atual; if (a && !a.pronto) a.pronto = Date.now(); },
  toque(e) {
    const a = this.atual;
    if (!a || App.tela !== 'jogo') return;
    const alvo = e.target && e.target.closest && e.target.closest(this.ALVO);
    /* Botões da barra de cima (voltar, ouvir de novo, cadeado) não contam como resposta. */
    if (alvo && alvo.closest('.barra')) return;
    if (!alvo) { a.v++; return; }
    if (a.t1 == null) a.t1 = a.pronto ? Math.max(0, Date.now() - a.pronto) : 0;
  },
  erro() { if (this.atual) this.atual.e++; },
  dica() { if (this.atual) this.atual.h++; },
  ouviu() { if (this.atual) this.atual.o++; },
  rodadaFeita(i) { const a = this.atual; if (!a) return; a.ri = a.ri || []; if (!a.ri.includes(i)) a.ri.push(i); a.r = a.ri.length; },
  fechar(como) {
    const a = this.atual;
    if (!a) return;
    this.atual = null;
    a.f = como; a.d = Date.now() - a.ini; delete a.pronto; delete a.ri;
    const lista = this.registros();
    lista.push(a);
    if (lista.length > 2000) lista.splice(0, lista.length - 2000);
    salvar(true);
  },
  apagar() { this.atual = null; EST.teste = []; salvar(true); },

  /* ---------- Relatório ---------- */
  seg: ms => ms == null ? '' : (ms / 1000).toFixed(1).replace('.', ','),
  mediana(v) { const s = v.filter(x => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  resumoPorCrianca() {
    const grupos = new Map();
    this.registros().forEach(x => { if (!grupos.has(x.c)) grupos.set(x.c, []); grupos.get(x.c).push(x); });
    return [...grupos.entries()].map(([id, L]) => {
      const crianca = EST.criancas.find(c => c.id === id);
      const concl = L.filter(x => x.f === 'concluiu');
      return {
        bicho: crianca ? crianca.avatar : (L[L.length - 1].b || '?'),
        iniciadas: L.length,
        concluidas: concl.length,
        semDica: concl.filter(x => !x.h).length,
        saiu: L.filter(x => x.f === 'saiu' || x.f === 'recomeçou').length,
        t1: this.mediana(L.map(x => x.t1)),
        fora: L.length ? L.reduce((s, x) => s + x.v, 0) / L.length : 0,
        ouviu: L.reduce((s, x) => s + x.o, 0),
        deNovo: L.filter(x => x.j).length,
        sessoes: new Set(L.map(x => x.s)).size
      };
    });
  },
  /* Atividades onde mais saíram no meio ou precisaram de dica. */
  pontosDificeis(n) {
    const m = new Map();
    this.registros().forEach(x => {
      const k = m.get(x.a) || { a: x.a, vezes: 0, saidas: 0, dicas: 0, fora: 0 };
      k.vezes++; if (x.f === 'saiu' || x.f === 'recomeçou') k.saidas++; k.dicas += x.h; k.fora += x.v;
      m.set(x.a, k);
    });
    return [...m.values()].filter(k => k.saidas || k.dicas).sort((p, q) => (q.saidas * 3 + q.dicas) - (p.saidas * 3 + p.dicas)).slice(0, n || 8);
  },
  csv() {
    const cab = ['sessão', 'criança', 'atividade', 'título', 'categoria', 'perfil da atividade', 'segundos até o 1º toque', 'duração (s)',
      'rodadas feitas', 'rodadas', 'erros', 'dicas', 'toques fora dos alvos', 'ouviu de novo', 'como terminou', 'jogou de novo'];
    const sessoes = [...new Set(this.registros().map(x => x.s))].sort((a, b) => a - b);
    const esc = v => { const s = String(v == null ? '' : v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const linhas = this.registros().map(x => {
      const atv = CONTEUDO.porId[x.a] || {};
      return [sessoes.indexOf(x.s) + 1, x.b, x.a, atv.titulo || '', (CAT[atv.categoria] || {}).nome || '', CONFIG.faixas[atv.perfil] || '',
        this.seg(x.t1), this.seg(x.d), x.r, x.R, x.e, x.h, x.v, x.o, x.f, x.j ? 'sim' : 'não'].map(esc).join(';');
    });
    return '﻿' + [cab.join(';')].concat(linhas).join('\n');
  }
};
document.addEventListener('pointerdown', e => Teste.toque(e), true);

/* =====================================================================
   APRESENTAÇÃO — TELAS E NAVEGAÇÃO
   ===================================================================== */
const App = {
  tela: '', cat: null, instrucao: null,
  montar(nome, el) {
    if (nome !== 'jogo') Jogo.sair(); else Voz.parar();
    $$('.fantasma,.particula').forEach(x => x.remove());
    const app = $('#app');
    app.innerHTML = '';
    app.appendChild(el);
    this.tela = nome;
  },
  repetir() {
    const i = this.instrucao;
    if (!i) return;
    if (this.tela === 'jogo') { Teste.ouviu(); Telas.balaoInstrucao(i.texto, true); }
    Voz.falar(i.texto, i.lang);
  }
};

/* ---------- Barra superior ---------- */
function botaoCadeado() {
  const b = h('button', { class: 'btn-icone cadeado', 'aria-label': 'Área dos responsáveis: segure por 2 segundos' }, deSvg(icone('cadeado')), h('span', { class: 'anel' }));
  let t = null;
  const parar = () => { clearTimeout(t); t = null; b.classList.remove('segurando'); };
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { b.setPointerCapture(e.pointerId); } catch (_) { }
    b.classList.add('segurando');
    t = setTimeout(() => { parar(); Responsaveis.portao(); }, 2000);
  });
  b.addEventListener('pointerup', parar);
  b.addEventListener('pointercancel', parar);
  return b;
}
function botaoRepetir() {
  const b = h('button', { class: 'btn-repetir', 'aria-label': 'Ouvir de novo' }, Mascote.el(), deSvg(icone('som', '#fff')));
  b.addEventListener('click', () => { Som.tocar('toque'); App.repetir(); });
  return b;
}
function botaoIcone(nome, rotulo, acao) {
  const b = h('button', { class: 'btn-icone', 'aria-label': rotulo }, deSvg(icone(nome)));
  b.addEventListener('click', () => { Som.tocar('toque'); acao(); });
  return b;
}
function botaoAvatar() {
  const c = criancaAtiva();
  const b = h('button', { class: 'avatar', '--av': c.cor, 'aria-label': 'Trocar de criança' }, c.avatar);
  b.addEventListener('click', () => { if (EST.criancas.length > 1) Telas.quem(); else Voz.falar('Oi! Vamos brincar?'); });
  return b;
}
function barra(...itens) { return h('div', { class: 'barra' }, ...itens); }
const espaco = () => h('div', { class: 'espaco' });

/* Área rolável das telas de navegação (no celular, a lista pode passar da tela). */
const rolagem = (...filhos) => h('div', { class: 'rolagem' }, ...filhos);
function cabecalho(titulo, sub, icCat) {
  return h('div', { class: 'cabecalho' },
    icCat ? h('span', { class: 'ic-cat peq', '--c': CAT[icCat].cor, '--ct': CAT[icCat].topo, html: iconeCategoria(icCat, '#fff') }) : null,
    h('div', { class: 'textos' }, h('h1', { class: 'titulo-grande' }, titulo), sub ? h('p', { class: 'subtitulo' }, sub) : null));
}

/* Abertura animada (Remotion): entra no lugar do Léo parado quando as animações já carregaram. */
function aberturaEl() {
  const caixa = h('div', { class: 'abertura-anim' }, Mascote.el());
  const ligar = () => {
    if (caixa._anim || !window.GutAnim || movimentoReduzido() || !caixa.isConnected) return;
    caixa.innerHTML = ''; caixa.classList.add('viva');
    try { caixa._anim = window.GutAnim.abertura(caixa); } catch (e) { caixa.classList.remove('viva'); caixa.appendChild(Mascote.el()); }
  };
  setTimeout(ligar, 0);
  window.addEventListener('gutanim-pronto', () => setTimeout(ligar, 0), { once: true });
  return caixa;
}

const Telas = {
  inicio() {
    aplicarCorCategoria(null);
    const botao = h('button', { class: 'btn-primario pulsar', 'aria-label': 'Toque para começar' }, deSvg(icone('play', '#fff')), 'Começar');
    botao.addEventListener('click', () => {
      Som.destravar(); Voz.destravar(); Voz.iniciar(); Teste.novaSessao();
      App.comecou = true;
      Som.tocar('acerto');
      Sessao.verificarNova();
      if (Sessao.esgotou()) return Telas.descanso();
      if (EST.criancas.length > 1) Telas.quem(); else Telas.mapa(true);
    });
    const nome = /^\[/.test(CONFIG.nome) ? null : CONFIG.nome;
    const t = h('div', { class: 'tela inicio' },
      barra(espaco(), botaoCadeado()),
      rolagem(h('div', { class: 'centro' }, aberturaEl(),
        nome ? h('h1', { class: 'nome-app' }, nome) : null,
        botao,
        h('p', { class: 'nota-adulto' }, 'Responsáveis: segurem o cadeado por 2 segundos para escolher a idade e as configurações.'))));
    App.instrucao = null;
    App.montar('inicio', t);
  },

  quem() {
    aplicarCorCategoria(null);
    const lista = h('div', { class: 'quem' });
    EST.criancas.forEach((c, i) => {
      const b = h('button', { class: 'avatar', '--av': c.cor, 'aria-label': 'Criança ' + (i + 1) }, c.avatar);
      b.addEventListener('click', () => { EST.ativa = i; salvar(true); Som.tocar('toque'); Telas.mapa(true); });
      lista.appendChild(b);
    });
    App.instrucao = { texto: 'Quem vai brincar agora? Toque no seu bichinho.' };
    App.montar('quem', h('div', { class: 'tela' }, barra(espaco(), botaoRepetir(), botaoCadeado()),
      rolagem(h('div', { class: 'centro' }, h('h1', { class: 'titulo-grande' }, 'Quem vai brincar?'), lista))));
    Voz.falar(App.instrucao.texto);
  },

  mapa(saudar) {
    aplicarCorCategoria(null);
    App.cat = null;
    const c = criancaAtiva();
    const cats = CATEGORIAS.filter(k => k.etapa <= ETAPA_ATUAL && categoriaLigada(c, k.id) && CONTEUDO.todas.some(a => a.categoria === k.id));
    const grade = h('div', { class: 'grade-cat' });
    cats.forEach(k => {
      const b = h('button', { class: 'cat-tile', 'aria-label': k.nome },
        h('span', { class: 'ic-cat', '--c': k.cor, '--ct': k.topo, html: iconeCategoria(k.id, '#fff') }), h('span', { class: 'nome' }, k.nome));
      b.addEventListener('click', () => { Som.tocar('toque'); Telas.categoria(k.id, true); });
      grade.appendChild(b);
    });
    if (!cats.length) grade.appendChild(h('p', { class: 'balao' }, 'Nenhuma categoria ligada. Os responsáveis podem ligar na área do cadeado.'));
    const total = Object.keys(c.figurinhas).length;
    App.instrucao = { texto: 'Escolha um jogo. Toque em uma figura.' };
    App.montar('mapa', h('div', { class: 'tela' },
      barra(botaoAvatar(), espaco(), botaoIcone('album', 'Álbum de figurinhas', () => Telas.album()), botaoRepetir(), botaoCadeado()),
      rolagem(h('div', { class: 'estreito' }, cabecalho('Escolha um jogo', total ? `${total} ${total === 1 ? 'figurinha' : 'figurinhas'} no álbum` : 'Toque em uma figura para começar'), grade))));
    Voz.falar([saudar ? 'Oi! Eu sou o Léo.' : null, App.instrucao.texto]);
  },

  categoria(id, anunciar) {
    aplicarCorCategoria(id);
    App.cat = id;
    const k = CAT[id], c = criancaAtiva(), nivel = nivelDe(c, id);
    const lista = CONTEUDO.de(id, nivel);
    if (lista[0]) Gravacoes.preparar(lista[0].id);
    const grade = h('div', { class: 'grade-ativ' });
    let sugerida = false, feitas = 0;
    lista.forEach(atv => {
      const feita = !!c.figurinhas[atv.id];
      if (feita) feitas++;
      const b = h('button', { class: 'ativ-tile', 'aria-label': atv.titulo },
        h('span', { class: 'mec', html: icone(atv.mecanica) }),
        h('span', { class: 'fig' + (feita ? '' : ' vazia') }, El(atv.figura)),
        h('span', { class: 'titulo' }, atv.titulo));
      if (feita) Efeitos.selo(b);
      else if (!sugerida) { sugerida = true; b.classList.add('pulsar'); }
      b.addEventListener('click', () => { Som.tocar('toque'); Jogo.iniciar(atv); });
      grade.appendChild(b);
    });
    App.instrucao = { texto: 'Escolha uma atividade. Quando terminar, você ganha a figurinha.' };
    App.montar('categoria', h('div', { class: 'tela' },
      barra(botaoIcone('voltar', 'Voltar ao início', () => Telas.mapa()), espaco(),
        botaoIcone('album', 'Álbum de figurinhas', () => Telas.album(id)), botaoRepetir(), botaoCadeado()),
      rolagem(cabecalho(k.nome, `${feitas} de ${lista.length} figurinhas · ${CONFIG.faixas[nivel]}`, id), grade)));
    Voz.falar([anunciar ? k.nome + '!' : null, App.instrucao.texto]);
  },

  jogo(atv) {
    aplicarCorCategoria(atv.categoria);
    App.cat = atv.categoria;
    const t = h('div', { class: 'tela' },
      barra(botaoIcone('voltar', 'Voltar às atividades', () => Telas.categoria(atv.categoria)),
        h('div', { class: 'progresso-rodadas', 'aria-hidden': 'true' }),
        espaco(), botaoRepetir(), botaoCadeado()),
      h('div', { class: 'balao instrucao oculto', 'aria-live': 'polite' }),
      h('div', { class: 'palco' }));
    App.montar('jogo', t);
  },

  pontosRodada(total, atual) {
    const box = $('.progresso-rodadas'); if (!box) return;
    box.innerHTML = '';
    for (let i = 0; i < total; i++) box.appendChild(h('span', { class: i < atual ? 'feito' : i === atual ? 'agora' : '' }));
  },

  /* Sem voz disponível, a instrução aparece escrita (para o adulto ler para a criança). */
  balaoInstrucao(texto, forcar) {
    const b = $('.balao.instrucao'); if (!b) return;
    b.textContent = semMarcas(Array.isArray(texto) ? texto.filter(Boolean).join(' ') : texto);
    b.classList.toggle('oculto', Voz.disponivel('pt-BR') && !forcar);
  },

  fimAtividade(atv, nova, mudanca) {
    const nome = atv.figuraNome || nomeDe(atv.figura);
    const esgotou = Sessao.esgotou();
    const botoes = h('div', { class: 'botoes-fim' });
    const btn = (ic, rot, acao, principal) => {
      const b = h('button', { class: 'btn-fim' + (principal ? ' principal' : ''), 'aria-label': rot }, deSvg(icone(ic)), rot);
      b.addEventListener('click', () => { Som.tocar('toque'); acao(); });
      botoes.appendChild(b);
    };
    if (esgotou) btn('casa', 'Até logo', () => Telas.descanso(), true);
    else {
      btn('refazer', 'De novo', () => Jogo.iniciar(atv));
      btn('grade', 'Outra atividade', () => Telas.categoria(atv.categoria), true);
      btn('album', 'Álbum', () => Telas.album(atv.categoria));
    }
    const fig = h('div', { class: 'figurinha-grande' }, El(atv.figura));
    const folha = h('div', { class: 'folha', role: 'dialog', 'aria-label': 'Atividade concluída' },
      Mascote.el('feliz'), h('h2', null, nova ? 'Figurinha nova!' : 'Muito bem!'), fig,
      h('p', { class: 'subtitulo' }, 'Figurinha ' + nome), botoes);
    const sob = h('div', { class: 'sobreposicao' }, folha);
    $('#app').appendChild(sob);
    if (window.GutAnim && !movimentoReduzido()) {
      const festa = h('div', { class: 'festa-anim', 'aria-hidden': 'true' });
      folha.insertBefore(festa, folha.firstChild);
      try { window.GutAnim.comemoracao(festa, (CAT[atv.categoria] || {}).cor || '#FF9F0A'); } catch (e) { festa.remove(); }
    }
    Som.tocar('figurinha');
    Efeitos.particulas(fig, 14);
    /* Partes separadas: cada uma pode ter a sua gravação ("Figurinha X" é a mesma fala do álbum). */
    const fala = nova ? ['Parabéns! Você ganhou uma figurinha nova!', 'Figurinha ' + nome] : ['Parabéns! Você completou de novo.', 'Esta figurinha já está no seu álbum.'];
    if (mudanca === 'subiu') fala.push('Você está craque! Agora tem desafios novos.');
    if (mudanca === 'desceu') fala.push('Separei atividades novas para você.');
    fala.push(esgotou ? 'Agora é hora de descansar.' : 'O que você quer fazer agora?');
    App.instrucao = { texto: fala };
    App.tela = 'fim';
    Voz.falar(fala);
  },

  album(catInicial) {
    const c = criancaAtiva();
    const cats = CATEGORIAS.filter(k => k.etapa <= ETAPA_ATUAL && CONTEUDO.todas.some(a => a.categoria === k.id));
    let atual = catInicial && CAT[catInicial] ? catInicial : (cats[0] || {}).id;
    const abas = h('div', { class: 'album-abas' });
    const pagina = h('div', { class: 'album-pagina' });
    const desenhar = () => {
      aplicarCorCategoria(atual);
      abas.innerHTML = '';
      cats.forEach(k => {
        const b = h('button', { class: 'album-aba' + (k.id === atual ? ' ativa' : ''), 'aria-label': k.nome, html: iconeCategoria(k.id) });
        b.addEventListener('click', () => { atual = k.id; Som.tocar('virar'); Voz.falar(k.nome); desenhar(); });
        abas.appendChild(b);
      });
      pagina.innerHTML = '';
      const nivel = nivelDe(c, atual);
      const doNivel = CONTEUDO.de(atual, nivel);
      const outras = CONTEUDO.todas.filter(a => a.categoria === atual && a.perfil !== nivel && c.figurinhas[a.id]);
      doNivel.concat(outras).forEach(atv => {
        const tem = !!c.figurinhas[atv.id];
        const s = h('button', { class: 'slot' + (tem ? '' : ' vazia'), 'aria-label': tem ? (atv.figuraNome || 'figurinha') : 'figurinha a conquistar' }, El(atv.figura));
        s.addEventListener('click', () => {
          if (tem) { Efeitos.pular(s); Voz.falar('Figurinha ' + (atv.figuraNome || nomeDe(atv.figura))); }
          else Voz.falar('Esta figurinha está esperando por você. Complete a atividade para ganhar.');
        });
        pagina.appendChild(s);
      });
      requestAnimationFrame(ajustarAlbum);
    };
    /* Todas as figurinhas cabem na página: escolhe o número de colunas que dá o maior tamanho. */
    const ajustarAlbum = () => {
      const n = pagina.children.length; if (!n) return;
      const cs = getComputedStyle(pagina), g = 18;
      const W = pagina.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const H = pagina.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      let melhor = { tam: 0, cols: 5 };
      for (let c = 3; c <= 12; c++) {
        const linhas = Math.ceil(n / c), tam = Math.min((W - (c - 1) * g) / c, (H - (linhas - 1) * g) / linhas);
        if (tam > melhor.tam) melhor = { tam, cols: c };
      }
      const tam = Math.max(40, Math.floor(Math.min(melhor.tam, 200)));
      pagina.style.gridTemplateColumns = `repeat(${melhor.cols}, ${tam}px)`;
      pagina.style.justifyContent = 'center';
      [...pagina.children].forEach(s => { s.style.width = s.style.height = tam + 'px'; s.style.maxWidth = s.style.maxHeight = 'none'; s.style.fontSize = Math.round(tam * 0.5) + 'px'; });
    };
    App.instrucao = { texto: 'Este é o seu álbum de figurinhas. Toque numa figurinha para ouvir o nome.' };
    const total = Object.keys(c.figurinhas).length;
    App.montar('album', h('div', { class: 'tela' },
      barra(botaoIcone('voltar', 'Voltar', () => (App.cat ? Telas.categoria(App.cat) : Telas.mapa())), espaco(), botaoRepetir(), botaoCadeado()),
      cabecalho('Álbum', `${total} ${total === 1 ? 'figurinha conquistada' : 'figurinhas conquistadas'}`), abas, pagina));
    desenhar();
    Voz.falar(App.instrucao.texto);
  },

  descanso() {
    aplicarCorCategoria(null);
    if (!EST.sessao.encerradaEm) { EST.sessao.encerradaEm = Date.now(); salvar(true); }
    const t = h('div', { class: 'tela descanso' },
      barra(espaco(), botaoCadeado()),
      rolagem(h('div', { class: 'centro' }, Mascote.el('dormindo'),
        h('h1', { class: 'titulo-grande' }, 'Hora de descansar'),
        h('p', { class: 'subtitulo' }, 'Você brincou bastante. Até mais tarde!'))));
    App.instrucao = { texto: 'Hora de descansar! Você brincou bastante hoje. Até mais tarde!' };
    App.montar('descanso', t);
    Voz.falar(App.instrucao.texto);
  }
};

/* =====================================================================
   ÁREA DOS RESPONSÁVEIS — portão (segurar o cadeado + multiplicação de 5 a 10 por extenso) e painel
   ===================================================================== */
function porExtenso(n) {
  const u = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
    'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const d = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  if (n < 20) return u[n];
  return d[Math.floor(n / 10)] + (n % 10 ? ' e ' + u[n % 10] : '');
}
const minutos = ms => Math.round((ms || 0) / 60000);

const Responsaveis = {
  confirmarApagar: false, confirmarTeste: false,

  portao() {
    Jogo.sair('adulto');
    aplicarCorCategoria(null);
    /* Multiplicação de dois números de 5 a 10, escrita por extenso. */
    const sorteio = () => 5 + Math.floor(Math.random() * 6);
    const a = sorteio(), b = sorteio();
    const resposta = String(a * b);
    let digitado = '';
    const visor = h('div', { class: 'visor', 'aria-live': 'polite' }, '');
    const aviso = h('p', { style: { margin: 0, minHeight: '26px', fontSize: '18px', fontWeight: '700', color: '#55617F' } }, '');
    const teclado = h('div', { class: 'teclado' });
    const atualizar = () => { visor.textContent = digitado || ' '; };
    const tecla = (rot, acao, cls) => { const t = h('button', { class: 'tecla' + (cls ? ' ' + cls : '') }, rot); t.addEventListener('click', acao); teclado.appendChild(t); };
    for (let i = 1; i <= 9; i++) tecla(String(i), () => { if (digitado.length < 4) { digitado += i; atualizar(); } });
    tecla('Apagar', () => { digitado = digitado.slice(0, -1); atualizar(); }, 'acao');
    tecla('0', () => { if (digitado.length < 4) { digitado += '0'; atualizar(); } });
    tecla('Entrar', () => {
      if (digitado === resposta) Responsaveis.painel();
      else { aviso.textContent = 'Resposta diferente. Tente outra conta.'; setTimeout(() => Responsaveis.portao(), 1200); }
    }, 'acao entrar');
    const cancelar = h('button', { class: 'btn-texto' }, 'Voltar ao jogo');
    cancelar.addEventListener('click', () => Responsaveis.sair());
    App.instrucao = null;
    App.montar('portao', h('div', { class: 'tela' },
      h('div', { class: 'rolagem' }, h('div', { class: 'centro' }, h('div', { class: 'portao' },
        h('div', { class: 'pergunta' }, 'Área dos responsáveis', h('span', { class: 'sub' }, 'Digite o resultado de'), h('b', null, `${porExtenso(a)} vezes ${porExtenso(b)}`)),
        visor, aviso, teclado, cancelar)))));
    atualizar();
  },

  sair() {
    this.confirmarApagar = false; this.confirmarTeste = false;
    if (Sessao.esgotou() && App.comecou) return Telas.descanso();
    if (App.comecou) Telas.mapa(); else Telas.inicio();
  },

  painel() {
    aplicarCorCategoria(null);
    const c = criancaAtiva();
    const cfg = EST.config;
    const r = () => Responsaveis.painel();
    const reverAulas = h('button', { class: 'btn-texto' }, 'Mostrar todas de novo');
    reverAulas.addEventListener('click', () => { c.aulas = {}; salvar(true); r(); });
    const chave = (ligada, acao, desab) => {
      const k = h('button', { class: 'chave' + (ligada ? ' ligada' : ''), role: 'switch', 'aria-checked': ligada ? 'true' : 'false', disabled: desab || null });
      k.addEventListener('click', () => { acao(!ligada); salvar(true); r(); });
      return k;
    };
    const segmentos = (opcoes, atual, acao) => h('div', { class: 'segmentos' }, opcoes.map(([v, rot]) => {
      const b = h('button', { class: v === atual ? 'ativo' : '' }, rot);
      b.addEventListener('click', () => { acao(v); salvar(true); r(); });
      return b;
    }));
    const linha = (rotulo, controle, nota) => h('div', { class: 'linha-ctrl' }, h('div', { class: 'rot' }, rotulo, nota ? h('span', { class: 'nota' }, nota) : null), controle);

    /* Crianças: só avatar e cor */
    const criancas = h('div', { class: 'avatares' }, EST.criancas.map((x, i) => {
      const b = h('button', { class: i === EST.ativa ? 'ativo' : '', style: { background: x.cor }, 'aria-label': 'Criança ' + (i + 1) }, x.avatar);
      b.addEventListener('click', () => { EST.ativa = i; salvar(true); r(); });
      return b;
    }));
    if (EST.criancas.length < CONFIG.maxCriancas) {
      const add = h('button', { 'aria-label': 'Adicionar criança', style: { fontSize: '34px', fontWeight: '900' } }, '+');
      add.addEventListener('click', () => { EST.criancas.push(novaCrianca(EST.criancas.length)); EST.ativa = EST.criancas.length - 1; salvar(true); r(); });
      criancas.appendChild(add);
    }
    const avatares = h('div', { class: 'avatares' }, AVATARES.map(av => {
      const b = h('button', { class: av === c.avatar ? 'ativo' : '' }, av);
      b.addEventListener('click', () => { c.avatar = av; salvar(true); r(); });
      return b;
    }));
    const cores = h('div', { class: 'cores' }, CORES_AVATAR.map(cor => {
      const b = h('button', { class: cor === c.cor ? 'ativo' : '', style: { background: cor }, 'aria-label': 'cor' });
      b.addEventListener('click', () => { c.cor = cor; salvar(true); r(); });
      return b;
    }));
    let remover = null;
    if (EST.criancas.length > 1) {
      remover = h('button', { class: 'btn-texto perigo' }, 'Remover esta criança');
      remover.addEventListener('click', () => { EST.criancas.splice(EST.ativa, 1); EST.ativa = 0; salvar(true); r(); });
    }

    /* Categorias */
    const linhasCat = CATEGORIAS.map(k => {
      const tem = k.etapa <= ETAPA_ATUAL && CONTEUDO.todas.some(a => a.categoria === k.id);
      const ic = h('span', { class: 'ic-cat', '--c': k.cor, '--ct': k.topo, html: iconeCategoria(k.id, '#fff'), style: { width: '30px', borderRadius: '7px', boxShadow: 'none' } });
      return linha(h('span', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, ic, k.nome),
        chave(tem && categoriaLigada(c, k.id), v => { c.categorias[k.id] = v; }, !tem), tem ? null : `chega na etapa ${k.etapa}`);
    });

    /* Progresso por categoria */
    const cats = CATEGORIAS.filter(k => CONTEUDO.todas.some(a => a.categoria === k.id));
    const tabela = h('table', null,
      h('tr', null, h('th', null, 'Categoria'), h('th', null, 'Nível atual'), h('th', null, 'Concluídas no nível'), h('th', null, 'Figurinhas'), h('th', null, 'Tempo de uso')),
      cats.map(k => {
        const nv = nivelDe(c, k.id), doNivel = CONTEUDO.de(k.id, nv);
        const feitas = doNivel.filter(a => c.figurinhas[a.id]).length;
        const total = CONTEUDO.todas.filter(a => a.categoria === k.id && c.figurinhas[a.id]).length;
        return h('tr', null, h('td', null, k.nome), h('td', null, CONFIG.faixas[nv]), h('td', null, `${feitas} de ${doNivel.length}`), h('td', null, String(total)), h('td', null, `${minutos(c.tempo[k.id])} min`));
      }));

    /* Itens com mais dificuldade */
    const difs = Object.entries(c.erros).sort((x, y) => y[1] - x[1]).slice(0, 10);
    const listaDif = difs.length ? h('ul', null, difs.map(([k, n]) => {
      const [id, i] = k.split('#'), atv = CONTEUDO.porId[id];
      if (!atv) return null;
      return h('li', null, `${atv.titulo} (${CONFIG.faixas[atv.perfil]}, ${CAT[atv.categoria].nome}) — rodada ${+i + 1}: ${resumoRodada(atv, atv.rodadas[+i])} — ${n} ${n === 1 ? 'tentativa' : 'tentativas'} a refazer`);
    })) : h('p', null, 'Ainda não há registros.');

    /* Conteúdo marcado para revisão */
    const rev = [];
    CONTEUDO.todas.forEach(a => {
      if (a.revisar) rev.push(`${a.id} · ${a.titulo}: ${a.revisar}`);
      a.rodadas.forEach((rd, i) => { if (rd.revisar) rev.push(`${a.id} · rodada ${i + 1}: ${rd.revisar}`); });
    });

    const apagar = h('button', { class: 'btn-texto ' + (this.confirmarApagar ? 'confirmar' : 'perigo') }, this.confirmarApagar ? 'Sim, apagar tudo' : 'Apagar todos os dados');
    apagar.addEventListener('click', () => {
      if (!this.confirmarApagar) { this.confirmarApagar = true; return r(); }
      this.confirmarApagar = false;
      Armazem.apagar(); EST = estadoPadrao(); salvar(true); Jogo.series = {};
      App.comecou = false; Telas.inicio();
    });
    const liberar = h('button', { class: 'btn-texto' }, 'Liberar nova sessão agora');
    liberar.addEventListener('click', () => { Sessao.liberar(); r(); });
    const testar = h('button', { class: 'btn-texto' }, 'Ouvir exemplo');
    testar.addEventListener('click', () => { Som.destravar(); Voz.destravar(); Voz.falar('Oi! Eu sou o Léo. Que bom te ver aqui. Vamos aprender brincando?'); });
    /* Escolha da voz: só as vozes naturais que o aparelho oferece (as caricatas ficam de fora). */
    const vozesPt = Voz.opcoes('pt-BR');
    const seletor = h('select', { class: 'seletor', 'aria-label': 'Voz em português' },
      h('option', { value: '' }, 'Automática' + (vozesPt[0] ? ` (${vozesPt[0].name})` : ' (padrão do aparelho)')),
      vozesPt.map(v => h('option', { value: v.voiceURI || v.name }, v.name)));
    seletor.value = cfg.vozNome && vozesPt.some(v => (v.voiceURI || v.name) === cfg.vozNome) ? cfg.vozNome : '';
    seletor.addEventListener('change', () => { cfg.vozNome = seletor.value; salvar(true); Voz.escolher(); Voz.falar('Oi! Eu sou o Léo. Que bom te ver aqui. Vamos aprender brincando?'); });
    const notaVoz = Gravacoes.total
      ? `Narração gravada com voz sintética (modelo Kokoro-82M, licença Apache 2.0, voz "Alex"): ${Gravacoes.total} frases. A voz do aparelho, escolhida abaixo, só entra se alguma gravação faltar ou não carregar.`
      : 'A qualidade depende do aparelho: o Safari só oferece as vozes que já vêm instaladas. Vozes baixadas depois nos Ajustes podem não aparecer aqui.';
    /* Na versão publicada com link, a narração é baixada aos poucos; no arquivo único, vem toda dentro dele. */
    const semInternet = !Gravacoes.indice || !!document.getElementById('pacote-comum');
    /* Teste com crianças (Fase 1): resumo do registro, cópia em CSV e apagar */
    const resumoT = Teste.resumoPorCrianca();
    const tabelaT = resumoT.length ? h('div', { class: 'tabela-rolagem' }, h('table', null,
      h('tr', null, ['Criança', 'Sessões', 'Atividades iniciadas', 'Concluídas', 'Concluídas sem dica', 'Saiu no meio', '1º toque após a instrução (mediana)', 'Toques fora dos alvos (média)', 'Ouviu de novo', 'Jogou de novo'].map(t => h('th', null, t))),
      resumoT.map(x => h('tr', null, [x.bicho, x.sessoes, x.iniciadas, x.concluidas, x.semDica, x.saiu, x.t1 == null ? '—' : Teste.seg(x.t1) + ' s',
        x.fora.toFixed(1).replace('.', ','), x.ouviu, x.deNovo].map(v => h('td', null, String(v)))))))
      : h('p', { class: 'nota-valor', style: { margin: '6px 0' } }, cfg.modoTeste ? 'Nenhuma atividade registrada ainda.' : 'Ligue o modo de teste antes de a criança começar a jogar.');
    const dificeis = Teste.pontosDificeis(8);
    const listaT = dificeis.length ? h('div', null, h('p', { class: 'nota-valor', style: { margin: '10px 0 0' } }, 'Onde mais saíram no meio ou precisaram de dica:'),
      h('ul', null, dificeis.map(k => {
        const atv = CONTEUDO.porId[k.a] || {};
        return h('li', null, `${atv.titulo || k.a} (${CAT[atv.categoria] ? CAT[atv.categoria].nome : ''}, ${CONFIG.faixas[atv.perfil] || ''}): jogada ${k.vezes} ${k.vezes === 1 ? 'vez' : 'vezes'}, saiu no meio ${k.saidas}, ${k.dicas} ${k.dicas === 1 ? 'dica' : 'dicas'}`);
      }))) : null;
    const areaCsv = h('textarea', { class: 'csv', readonly: true, hidden: true, 'aria-label': 'Registro do teste em CSV' });
    const copiar = h('button', { class: 'btn-texto' }, 'Copiar registro (CSV)');
    copiar.addEventListener('click', () => {
      const t = Teste.csv();
      const mostrar = () => { areaCsv.value = t; areaCsv.hidden = false; areaCsv.focus(); areaCsv.select(); copiar.textContent = 'Selecione e copie o texto abaixo'; };
      try { navigator.clipboard.writeText(t).then(() => { copiar.textContent = 'Copiado! Cole numa planilha.'; }, mostrar); } catch (e) { mostrar(); }
    });
    /* No arquivo único dá para baixar; na página publicada com link, o navegador bloqueia downloads e fica só a cópia. */
    let baixar = null;
    if (semInternet || Offline.ativo) {
      baixar = h('button', { class: 'btn-texto' }, 'Baixar arquivo CSV');
      baixar.addEventListener('click', () => {
        try {
          const url = URL.createObjectURL(new Blob([Teste.csv()], { type: 'text/csv;charset=utf-8' }));
          const a = h('a', { href: url, download: `teste-gutkids-${new Date().toISOString().slice(0, 10)}.csv` });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (e) { copiar.click(); }
      });
    }
    const apagarT = h('button', { class: 'btn-texto ' + (this.confirmarTeste ? 'confirmar' : 'perigo') }, this.confirmarTeste ? 'Sim, apagar o registro' : 'Apagar registro do teste');
    apagarT.addEventListener('click', () => { if (!this.confirmarTeste) { this.confirmarTeste = true; return r(); } this.confirmarTeste = false; Teste.apagar(); r(); });
    const nTeste = Teste.registros().length;

    /* Versão instalável: baixar toda a narração para usar sem internet */
    let grupoOffline = null;
    if (Offline.ativo) {
      const estado = h('span', { class: 'nota-valor' }, 'Verificando…');
      const baixarTudo = h('button', { class: 'btn-texto' }, `Baixar a narração toda (${window.GUTKIDS_AUDIO_MB || '?'} MB)`);
      const mostrar = st => { estado.textContent = st.total && st.salvos >= st.total ? 'Tudo pronto: o jogo funciona sem internet neste aparelho.' : `${st.salvos} de ${st.total} partes da narração já estão neste aparelho.`; baixarTudo.hidden = !!(st.total && st.salvos >= st.total); };
      Offline.situacao().then(mostrar);
      baixarTudo.addEventListener('click', async () => {
        baixarTudo.disabled = true;
        try { await Offline.baixarTudo((n, t) => { estado.textContent = `Baixando: ${n} de ${t}…`; }); }
        catch (e) { estado.textContent = 'Não deu para baixar tudo agora. Confira a internet e tente de novo.'; baixarTudo.disabled = false; return; }
        mostrar(await Offline.situacao());
      });
      grupoOffline = h('div', { class: 'grupo' }, h('h2', null, 'Uso sem internet'), h('section', null, linha('Narração', h('div', { class: 'botoes-teste' }, estado, baixarTudo),
        'O jogo já fica no aparelho depois de aberto uma vez. A narração de cada categoria é baixada quando a criança a abre; para usar sem internet, baixe tudo antes.')));
    }

    const voltar = h('button', { class: 'btn-texto primario' }, 'Voltar ao jogo');
    /* Grupo no estilo dos Ajustes: título fora do cartão, linhas dentro, nota de rodapé opcional. */
    const grupo = (titulo, ...conteudo) => h('div', { class: 'grupo' }, titulo ? h('h2', null, titulo) : null, h('section', null, ...conteudo));
    voltar.addEventListener('click', () => Responsaveis.sair());

    const painel = h('div', { class: 'painel' },
      h('h1', { class: 'titulo-grande' }, 'Responsáveis'),
      h('p', { class: 'introducao' }, `${CONFIG.nome} · versão ${CONFIG.versao}. ${semInternet ? 'Funciona sem internet, sem' : 'Sem'} anúncios, sem compras e sem coleta de dados: o progresso fica só neste aparelho.`),
      Armazem.ok ? null : h('p', { class: 'introducao', style: { color: 'var(--perigo)', fontWeight: '600' } }, 'Atenção: o armazenamento deste navegador está indisponível (por exemplo, em navegação privada). O jogo funciona, mas o progresso não será guardado.'),
      grupo(null, linha('Voltar para a criança', voltar)),
      grupo('Criança',
        linha('Perfis (identificados só por bichinho e cor)', criancas),
        linha('Bichinho da criança selecionada', avatares),
        linha('Cor', cores),
        linha('Faixa de idade', segmentos(ORDEM_NIVEIS.map(k => [k, CONFIG.faixas[k]]), c.faixa, v => { c.faixa = v; c.nivel = {}; }),
          'Define o nível de entrada em todas as categorias. O jogo ajusta o nível sozinho (até um acima ou abaixo).'),
        remover ? linha('', remover) : null),
      grupo('Categorias', linhasCat),
      grupo('Sessão, sons e voz',
        linha('Duração da sessão', segmentos([[10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min']], +cfg.duracao, v => { cfg.duracao = v; })),
        linha(`Tempo usado nesta sessão: ${minutos(EST.sessao.usadoMs)} de ${cfg.duracao} min`, liberar),
        linha('Efeitos sonoros', chave(cfg.sons, v => { cfg.sons = v; })),
        linha('Voz que lê as instruções', chave(cfg.voz, v => { cfg.voz = v; if (!v) Voz.parar(); })),
        Voz.temSintese ? linha('Voz', seletor) : linha('Voz', h('span', { class: 'nota-valor' }, 'indisponível neste navegador')),
        linha('Velocidade da fala', segmentos([['normal', 'Normal'], ['devagar', 'Mais devagar']], cfg.vozRitmo === 'devagar' ? 'devagar' : 'normal', v => { cfg.vozRitmo = v; })),
        linha('', testar, notaVoz)),
      grupo('Aulinhas do Léo',
        linha('Mostrar a aulinha antes da atividade', chave(cfg.aulas !== false, v => { cfg.aulas = v; }),
          'Antes da primeira rodada, o Léo resolve um exemplo numa animação. Cada aulinha aparece uma vez por criança.'),
        linha(`Aulinhas já vistas por esta criança: ${Object.keys(c.aulas || {}).length}`, reverAulas)),
      grupo('Progresso da criança selecionada', h('div', { class: 'tabela-rolagem' }, tabela)),
      grupo('Itens com mais dificuldade', listaDif),
      grupoOffline,
      grupo('Teste com crianças',
        linha('Modo de teste', chave(cfg.modoTeste, v => { cfg.modoTeste = v; }),
          'Registra cada atividade jogada: tempo até o primeiro toque depois da instrução, toques fora dos alvos, pedidos para ouvir de novo, erros, dicas, se a criança concluiu ou saiu no meio e se jogou de novo. Fica só neste aparelho; nada é enviado.'),
        tabelaT, listaT,
        nTeste ? linha(`${nTeste} ${nTeste === 1 ? 'atividade registrada' : 'atividades registradas'}`, h('div', { class: 'botoes-teste' }, copiar, baixar, apagarT)) : null,
        areaCsv),
      grupo(`Conteúdo marcado para revisão (${rev.length})`, rev.length ? h('ul', null, rev.map(t => h('li', null, t))) : h('p', null, 'Nenhum item.')),
      Fotos.total ? grupo(`Créditos das imagens (${Fotos.total})`, h('ul', null, Object.values(Fotos.mapa).map(f =>
        h('li', null, `${f.titulo ? f.titulo + ': ' : ''}foto de ${f.autor}, ${f.licenca}. Fonte: ${f.fonte}`)))) : null,
      grupo('Dados', linha('Apaga crianças, progresso, figurinhas, registro de teste e configurações deste aparelho.', apagar)));
    App.instrucao = null;
    App.montar('responsaveis', h('div', { class: 'tela' }, painel));
  }
};

/* Resumo de uma rodada para o relatório (o que era esperado). */
function resumoRodada(atv, rd) {
  if (!rd) return '';
  try {
    switch (atv.mecanica) {
      case 'tocar': case 'sequencia': return 'resposta esperada: ' + (nomeDe(rd.opcoes[rd.certa]) || '—');
      case 'contar': return 'resposta esperada: ' + rd.certa;
      case 'montar': return 'palavra: ' + (rd.palavra || rd.alvo.join(''));
      case 'tracar': return 'traçar ' + rd.forma;
      case 'ligar': case 'memoria': return rd.pares.map(p => nomeDe(p[0])).filter(Boolean).join(', ');
      case 'classificar': return 'grupos: ' + rd.grupos.map(g => nomeDe(g)).join(' / ');
      case 'programar': return 'caminho até ' + (nomeDe(rd.alvo) || 'o objetivo');
      case 'grade': return 'completar a grade';
    }
  } catch (e) { }
  return '';
}

/* =====================================================================
   ROTEIRO DE GRAVAÇÃO — lista todas as frases que o jogo pode falar, com o nome do arquivo de cada uma.
   Usado pela ferramenta de build/teste (não aparece para a criança).
   Cada linha: arquivo (idioma + resumo do texto), idioma, tipo, texto e onde aparece.
   ===================================================================== */
const FALAS_FIXAS = [
  'Oi! Eu sou o Léo.', 'Oi! Vamos brincar?', 'Oi! Eu sou o Léo. Que bom te ver aqui. Vamos aprender brincando?',
  'Quem vai brincar agora? Toque no seu bichinho.',
  'Escolha um jogo. Toque em uma figura.',
  'Escolha uma atividade. Quando terminar, você ganha a figurinha.',
  'Este é o seu álbum de figurinhas. Toque numa figurinha para ouvir o nome.',
  'Esta figurinha está esperando por você. Complete a atividade para ganhar.',
  'Hora de descansar! Você brincou bastante hoje. Até mais tarde!',
  'Parabéns! Você ganhou uma figurinha nova!', 'Parabéns! Você completou de novo.', 'Esta figurinha já está no seu álbum.',
  'Você está craque! Agora tem desafios novos.', 'Separei atividades novas para você.',
  'Agora é hora de descansar.', 'O que você quer fazer agora?',
  'Vamos tentar esta de novo.', 'Olha a dica:',
  'Opa, ali não dá para passar. Vamos tentar de novo?', 'Ainda não chegou. Vamos tentar de novo?'
];

function roteiroGravacao() {
  const itens = new Map();
  const ordemTipo = { fixa: 0, 'instrução': 1, dica: 2, 'reforço': 3, nome: 4, número: 5 };
  const por = (texto, lang, tipo, onde) => {
    if (texto == null) return;
    texto = String(texto).trim();
    if (!texto) return;
    const k = Gravacoes.chave(texto, lang);
    let it = itens.get(k);
    if (!it) { it = { arquivo: k, idioma: lang.startsWith('en') ? 'en-US' : 'pt-BR', tipo, texto, onde: new Set() }; itens.set(k, it); }
    if (ordemTipo[tipo] < ordemTipo[it.tipo]) it.tipo = tipo;
    if (onde) it.onde.add(onde);
  };
  /* Frases com trechos em inglês entre chaves viram um item por trecho, cada um no seu idioma. */
  const porFala = (texto, lang, tipo, onde) => { if (texto != null) segmentosFala(texto, lang).forEach(sg => por(sg.t, sg.lang, tipo, onde)); };
  const PREFIXOS = /^(emoji|txt|num|ilu|forma|grupo|relogio|dinheiro|dezena|astro|lua|escala|pos|mundo|regioes|estado|sistema|peca|sombra|metade|matriz|balanca|blocos|monstro|dado):/;
  const nomes = (x, lang, onde) => {
    if (x == null) return;
    if (typeof x === 'string') { if (PREFIXOS.test(x)) por(nomeDe(x), lang, 'nome', onde); return; }
    if (typeof x === 'number') return;
    if (Array.isArray(x)) { x.forEach(y => nomes(y, lang, onde)); return; }
    if (typeof x === 'object') {
      if (typeof x.v === 'string' && PREFIXOS.test(x.v)) por(nomeDe(x), lang, 'nome', onde);
      Object.keys(x).forEach(k => { if (k !== 'v' && k !== 'nome' && k !== 'legenda') nomes(x[k], lang, onde); });
    }
  };
  FALAS_FIXAS.concat(FRASES_ACERTO, FRASES_TENTE, Object.values(AULAS_MEC).map(a => a.fala)).forEach(t => porFala(t, 'pt-BR', 'fixa', 'telas e retorno'));
  CATEGORIAS.forEach(k => { por(k.nome, 'pt-BR', 'nome', 'álbum'); por(k.nome + '!', 'pt-BR', 'nome', 'escolha de categoria'); });
  let maxContar = 0;
  CONTEUDO.todas.forEach(atv => {
    const lang = atv.categoria === 'ingles' ? 'en-US' : 'pt-BR';
    por('Figurinha ' + (atv.figuraNome || nomeDe(atv.figura)), 'pt-BR', 'nome', atv.id);
    if (atv.aula && atv.aula.fala) porFala(atv.aula.fala, 'pt-BR', 'instrução', atv.id);
    atv.rodadas.forEach(r => {
      porFala(r.fala || atv.instrucao, 'pt-BR', 'instrução', atv.id);
      porFala(r.dica || atv.dica, 'pt-BR', 'dica', atv.id);
      if (r.reforco) porFala(r.reforco, 'pt-BR', 'reforço', atv.id);
      nomes(r, lang, atv.id);
      if (atv.mecanica === 'montar') {
        (r.alvo || []).concat(r.extras || []).forEach(p => por(nomeDe('txt:' + p), lang, 'nome', atv.id));
        if (r.palavra) por(r.palavra, lang, 'nome', atv.id);
      }
      if (atv.mecanica === 'tracar') por(r.palavra || nomeDe('txt:' + r.forma), lang, 'nome', atv.id);
      if (atv.mecanica === 'contar') maxContar = Math.max(maxContar, (r.grupos || []).reduce((s, g) => s + (+g.n || 0), 0));
    });
  });
  for (let i = 1; i <= maxContar; i++) por(String(i), 'pt-BR', 'número', 'contagem');
  return [...itens.values()]
    .map(it => ({ arquivo: it.arquivo, idioma: it.idioma, tipo: it.tipo, texto: it.texto, ondes: [...it.onde], onde: [...it.onde].slice(0, 4).join(' ') + (it.onde.size > 4 ? ` (+${it.onde.size - 4})` : '') }))
    .sort((a, b) => ordemTipo[a.tipo] - ordemTipo[b.tipo] || a.onde.localeCompare(b.onde) || a.texto.localeCompare(b.texto));
}

/* Inventário das figuras (emoji e ilustrações) usadas no conteúdo: base da lista de fotos reais. */
function inventarioVisual() {
  const itens = new Map();
  const add = (x, onde) => {
    const s = specDe(x);
    if (!s || typeof s.v !== 'string') return;
    const [tipo, resto] = partesSpec(s.v);
    let chave = null;
    if (tipo === 'emoji') chave = resto.split(':')[0];
    else if (tipo === 'ilu') chave = 'ilu:' + resto;
    else if (tipo === 'grupo') chave = resto.split(':')[0];
    if (!chave) return;
    let it = itens.get(chave);
    if (!it) { it = { chave, nomes: new Set(), onde: new Set(), cats: new Set() }; itens.set(chave, it); }
    const nm = tipo === 'ilu' ? ILU_NOMES[resto] : s.nome;
    if (nm) it.nomes.add(nm);
    it.onde.add(onde.id); it.cats.add(onde.categoria);
  };
  const andar = (x, atv) => {
    if (x == null || typeof x === 'number') return;
    if (typeof x === 'string') { if (/^(emoji|ilu|grupo):/.test(x)) add(x, atv); return; }
    if (Array.isArray(x)) { x.forEach(y => andar(y, atv)); return; }
    if (typeof x === 'object') {
      if (typeof x.v === 'string' && /^(emoji|ilu|grupo):/.test(x.v)) add(x, atv);
      Object.keys(x).forEach(k => { if (!['v', 'nome', 'legenda'].includes(k)) andar(x[k], atv); });
    }
  };
  CONTEUDO.todas.forEach(atv => { andar(atv.figura, atv); atv.rodadas.forEach(r => andar(r, atv)); });
  return [...itens.values()].map(it => ({ chave: it.chave, nomes: [...it.nomes].join(' / '), categorias: [...it.cats].join(' '),
    onde: [...it.onde].slice(0, 5).join(' ') + (it.onde.size > 5 ? ` (+${it.onde.size - 5})` : ''), usos: it.onde.size }));
}

/* =====================================================================
   INICIALIZAÇÃO — bloqueio de gestos do Safari e primeira tela
   ===================================================================== */
(function iniciar() {
  /* Sem zoom por pinça, sem toque duplo para zoom, sem menu de contexto, sem seleção, sem rolagem elástica. */
  const deixarRolar = e => e.target && e.target.closest && e.target.closest('.painel, .rolagem');
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', e => { if (!deixarRolar(e) || e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('touchstart', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('selectstart', e => { if (!deixarRolar(e)) e.preventDefault(); });
  document.addEventListener('dragstart', e => e.preventDefault());

  /* Um erro inesperado nunca trava a criança: volta para a escolha de atividades. */
  window.addEventListener('error', e => {
    console.error(e.error || e.message);
    if (App.tela === 'jogo' && App.cat) { try { Telas.categoria(App.cat); } catch (_) { } }
  });
  window.addEventListener('pagehide', () => { Teste.fechar('fechou'); salvar(true); });

  App.comecou = false;
  Encaixe.iniciar();
  Voz.iniciar();
  Sessao.iniciar();
  Telas.inicio();
})();

/* =====================================================================
   VERSÃO INSTALÁVEL (PWA) — só vale quando o jogo é publicado num site próprio (build "pwa").
   Registra o service worker e permite baixar toda a narração para usar sem internet.
   No arquivo único e na página publicada com link, nada disto é ativado.
   ===================================================================== */
const Offline = {
  ativo: !!window.GUTKIDS_PWA && 'serviceWorker' in navigator && 'caches' in window && /^https?:$/.test(location.protocol),
  cache() { return 'gutkids-audio-' + (window.GUTKIDS_AUDIO || ''); },
  url: p => 'audio/' + p + '.mp3',
  iniciar() { if (this.ativo) navigator.serviceWorker.register('sw.js').catch(() => { }); },
  async situacao() {
    const ps = (Gravacoes.indice && Gravacoes.indice.p) || [];
    try { const c = await caches.open(this.cache()); let n = 0; for (const p of ps) if (await c.match(this.url(p))) n++; return { salvos: n, total: ps.length }; }
    catch (e) { return { salvos: 0, total: ps.length }; }
  },
  async baixarTudo(progresso) {
    const ps = (Gravacoes.indice && Gravacoes.indice.p) || [];
    const c = await caches.open(this.cache());
    let n = 0;
    for (const p of ps) {
      const u = this.url(p);
      if (!(await c.match(u))) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u + ': ' + r.status); await c.put(u, r); }
      n++; if (progresso) progresso(n, ps.length);
    }
  }
};
Offline.iniciar();

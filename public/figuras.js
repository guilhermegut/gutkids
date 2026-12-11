'use strict';
/* =====================================================================
   FIGURAS DO GUTKIDS 2
   Carregado depois do motor. Refaz os desenhos que estavam esquemáticos e cria as figuras de raciocínio:
     astro:terra …            planetas com volume, textura e atmosfera; a Terra usa o contorno real dos continentes
     mundo[:africa][:n]       mapa-múndi real, uma cor por continente (como no tabuleiro do Quem é o Especialista)
     regioes[:sul][:n]        mapa real do Brasil, uma cor por região
     peca:estrela:azul:mods   peça de lógica. mods, separados por vírgula: p | m | t0.6 (tamanho), r90 (giro em graus),
                              x (espelhada), listras | bolinhas | vazado (preenchimento)
     sombra:estrela:mods      a mesma peça como sombra
     metade:coracao:rosa:e    metade esquerda (e) ou direita (d) de uma peça simétrica, com a linha do espelho
     matriz:2|a|b|c|?         quadro de 2 ou 3 colunas; cada casa é outra figura; "?" é a casa a descobrir
     balanca:a;a|b|e          balança de dois pratos. Lados separados por "|", figuras por ";" (3*figura repete).
                              Estado: e (esquerdo desce), d (direito desce), = (equilíbrio)
     blocos:21/11[:cor]       pilha de cubos vista de canto; cada algarismo é a altura de uma casa, "/" muda de fila
     monstro:verde:2:chifres,dentes   monstrinho com 1 a 3 olhos e atributos (chifres, dentes, antenas, pintas, oculos, chapeu)
     dado:5                   face de dado
   ===================================================================== */
(function () {
  const COR = (c) => CORES_NOMES[c] || c || '#3D8BFD';
  const n1 = (v) => +(+v).toFixed(1);
  let serie = 0;
  const novoId = (p) => p + (++serie);

  /* ---------- Degradês e filtros compartilhados ---------- */
  const DEFS = `
<clipPath id="gk-disco"><circle cx="50" cy="50" r="40"/></clipPath>
<clipPath id="gk-quadro"><rect x="1" y="1" width="98" height="98" rx="17"/></clipPath>
<clipPath id="gk-terra-clip"><path d="${GK_GEO.terra}"/></clipPath>
<radialGradient id="gk-luz" gradientUnits="userSpaceOnUse" cx="36" cy="31" r="66"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#000" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity=".58"/></radialGradient>
<radialGradient id="gk-sol" cx=".45" cy=".42" r=".6"><stop offset="0" stop-color="#FFF8C9"/><stop offset=".55" stop-color="#FFD23F"/><stop offset="1" stop-color="#FF9A1F"/></radialGradient>
<radialGradient id="gk-coroa"><stop offset=".55" stop-color="#FFC43D" stop-opacity=".55"/><stop offset="1" stop-color="#FFC43D" stop-opacity="0"/></radialGradient>
<radialGradient id="gk-mar" cx=".38" cy=".34" r=".8"><stop offset="0" stop-color="#4FB0FF"/><stop offset=".6" stop-color="#1F6FD6"/><stop offset="1" stop-color="#0E3F96"/></radialGradient>
<linearGradient id="gk-oceano" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F86DB"/><stop offset="1" stop-color="#1B5AA6"/></linearGradient>
<linearGradient id="gk-vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>
<linearGradient id="gk-anel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#BFA46D"/><stop offset=".5" stop-color="#F0DDB0"/><stop offset="1" stop-color="#BFA46D"/></linearGradient>
<filter id="gk-suave" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6"/></filter>
<filter id="gk-ondas" x="-6%" y="-6%" width="112%" height="112%"><feTurbulence type="fractalNoise" baseFrequency="0.03 0.1" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="gk-grao" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".42" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 -.28"/></filter>
<pattern id="gk-listras" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="14" fill="#fff" opacity=".62"/></pattern>
<pattern id="gk-bolinhas" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="3.4" fill="#fff" opacity=".72"/><circle cx="14" cy="14" r="3.4" fill="#fff" opacity=".72"/></pattern>`;
  try {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;left:-10px;top:-10px';
    s.innerHTML = '<defs>' + DEFS + '</defs>';
    document.body.insertBefore(s, document.body.firstChild);
  } catch (e) { /* sem degradês: as figuras continuam com as cores básicas */ }

  /* =====================================================================
     PLANETAS — cada um desenhado num disco de raio 40 e reduzido ao raio que o motor espera (tabela SIS)
     ===================================================================== */
  const Q = 'x="8" y="8" width="84" height="84"';
  const corpo = (r, base, miolo, o) => {
    o = o || {};
    const e = r / 40, cy = o.cy || 50;
    return `<g transform="translate(${n1(50 - 50 * e)} ${n1(cy - 50 * e)}) scale(${e.toFixed(3)})">` +
      (o.halo ? `<circle cx="50" cy="50" r="42" fill="none" stroke="${o.halo}" stroke-width="5" opacity=".55" filter="url(#gk-suave)"/>` : '') +
      `<g clip-path="url(#gk-disco)"><rect ${Q} fill="${base}"/>${miolo || ''}` +
      (o.grao ? `<rect ${Q} filter="url(#gk-grao)" opacity="${o.grao}"/>` : '') +
      `<rect ${Q} fill="url(#gk-luz)"/></g>` +
      `<ellipse cx="36" cy="29" rx="12" ry="6" fill="#fff" opacity=".22" transform="rotate(-36 36 29)"/></g>`;
  };
  const faixas = (lista) => `<g filter="url(#gk-ondas)">${lista.map(([y, h, cor, op]) => `<rect x="2" y="${y}" width="96" height="${h}" fill="${cor}"${op ? ` opacity="${op}"` : ''}/>`).join('')}</g>`;
  const cratera = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#000" opacity=".2"/><path d="M${n1(x - r * .9)} ${n1(y + r * .25)} A${r} ${r} 0 0 0 ${n1(x + r * .5)} ${n1(y + r * .85)}" stroke="#fff" stroke-width="${n1(r * .22)}" fill="none" opacity=".45" stroke-linecap="round"/>`;

  ASTROS.sol = () => {
    let raios = '';
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, R1 = 37, R2 = 47, w = .15;
      raios += `M${n1(50 + R1 * Math.cos(a - w))} ${n1(50 + R1 * Math.sin(a - w))}L${n1(50 + R2 * Math.cos(a))} ${n1(50 + R2 * Math.sin(a))}L${n1(50 + R1 * Math.cos(a + w))} ${n1(50 + R1 * Math.sin(a + w))}Z`;
    }
    return `<circle cx="50" cy="50" r="50" fill="url(#gk-coroa)"/><path d="${raios}" fill="#FFB52E" opacity=".9"/>` +
      `<circle cx="50" cy="50" r="34" fill="url(#gk-sol)"/>` +
      `<g clip-path="url(#gk-disco)" opacity=".5"><rect x="16" y="16" width="68" height="68" filter="url(#gk-grao)" style="color:#E86A00" fill="#E86A00" opacity=".35"/></g>` +
      `<circle cx="50" cy="50" r="34" fill="none" stroke="#FFF3B8" stroke-width="1.6" opacity=".7"/>` +
      `<ellipse cx="40" cy="36" rx="10" ry="5" fill="#fff" opacity=".35" transform="rotate(-36 40 36)"/>`;
  };
  ASTROS.mercurio = () => corpo(30, '#A39E98',
    cratera(34, 38, 8) + cratera(62, 58, 9.5) + cratera(58, 30, 4.5) + cratera(36, 66, 5.5) + cratera(74, 42, 3.2) + cratera(48, 52, 2.8) + cratera(22, 52, 3.4) + cratera(52, 78, 3.6),
    { grao: .5 });
  ASTROS.venus = () => corpo(37, '#F2D684',
    `<g filter="url(#gk-ondas)" fill="none" stroke-linecap="round"><path d="M6 30 Q30 14 52 30 T96 28" stroke="#FFF1C4" stroke-width="7" opacity=".85"/><path d="M4 52 Q28 38 50 52 T98 50" stroke="#E2B455" stroke-width="6" opacity=".6"/>` +
    `<path d="M6 72 Q30 58 54 72 T98 70" stroke="#FFF1C4" stroke-width="6" opacity=".75"/><path d="M20 14 Q40 6 60 14" stroke="#E2B455" stroke-width="4" opacity=".5"/><path d="M26 88 Q46 80 70 88" stroke="#E2B455" stroke-width="4" opacity=".5"/></g>`,
    { halo: '#FFE89A' });
  ASTROS.terra = () => corpo(40, 'url(#gk-mar)',
    `<path d="${GK_GEO.terra}" fill="#3FAE5C"/>` +
    `<path d="${GK_GEO.terra}" fill="#D8C27A" opacity=".35" transform="translate(1.2 .6)" clip-path="url(#gk-terra-clip)"/>` +
    `<g clip-path="url(#gk-terra-clip)" fill="#F4F9FC"><rect x="8" y="82" width="84" height="12"/><rect x="8" y="8" width="84" height="9"/></g>` +
    `<g fill="none" stroke="#fff" stroke-linecap="round" opacity=".8" filter="url(#gk-ondas)"><path d="M14 36 Q28 30 44 34" stroke-width="3.2"/><path d="M52 22 Q66 18 80 26" stroke-width="2.6"/><path d="M20 66 Q34 62 46 68" stroke-width="2.8"/><path d="M58 74 Q70 70 82 74" stroke-width="2.4"/><path d="M60 46 Q72 42 86 48" stroke-width="2"/></g>`,
    { halo: '#7CC8FF' });
  ASTROS.marte = () => corpo(33, '#C8562D',
    `<g filter="url(#gk-ondas)" fill="#8C391B" opacity=".75"><ellipse cx="36" cy="56" rx="15" ry="7"/><ellipse cx="66" cy="42" rx="10" ry="5"/><ellipse cx="58" cy="70" rx="9" ry="4"/><ellipse cx="26" cy="38" rx="6" ry="3.4"/></g>` +
    `<path d="M30 48 Q46 44 66 50" stroke="#6E2A12" stroke-width="2.2" fill="none" opacity=".55" stroke-linecap="round"/>` +
    `<ellipse cx="50" cy="12" rx="17" ry="6" fill="#FBF6EE"/><ellipse cx="50" cy="89.5" rx="11" ry="3.6" fill="#FBF6EE" opacity=".85"/>`,
    { grao: .32, halo: '#FFB08A' });
  ASTROS.jupiter = () => corpo(45, '#E3C9A2',
    faixas([[8, 9, '#C9A77C'], [17, 8, '#F0E0C4'], [25, 9, '#B67F4F'], [34, 6, '#EAD5B2'], [40, 8, '#D2A878'], [48, 7, '#F3E6CE'], [55, 10, '#A9713F'], [65, 7, '#E6CDA6'], [72, 8, '#C39A6C'], [80, 12, '#D9BE98']]) +
    `<ellipse cx="66" cy="60" rx="10" ry="5.6" fill="#C2552F"/><ellipse cx="66" cy="60" rx="10" ry="5.6" fill="none" stroke="#F0B894" stroke-width="1.4"/><ellipse cx="64" cy="59" rx="4.6" ry="2.2" fill="#E08A62" opacity=".8"/>`);
  ASTROS.saturno = () => {
    const anel = (meia) => `<path d="M3 52 A47 13 0 0 ${meia} 97 52" stroke="url(#gk-anel)" stroke-width="6.5" fill="none"/>` +
      `<path d="M12.5 52 A37.5 10 0 0 ${meia} 87.5 52" stroke="#A8895A" stroke-width="3.6" fill="none" opacity=".9"/>` +
      `<path d="M8.4 52 A41.6 11.4 0 0 ${meia} 91.6 52" stroke="#3B2F1C" stroke-width=".9" fill="none" opacity=".45"/>`;
    return `<g transform="rotate(-14 50 52)">${anel(1)}` +
      corpo(27, '#E6CC93', faixas([[14, 10, '#F2DFB2'], [30, 8, '#CFAF73'], [44, 7, '#EBD3A0'], [56, 9, '#C6A266'], [70, 10, '#DCC08A']]), { cy: 52 }) +
      `<path d="M24.5 55 A26 5.5 0 0 0 75.5 55" stroke="#2A2110" stroke-width="3" fill="none" opacity=".28"/>${anel(0)}</g>`;
  };
  ASTROS.urano = () => `<g transform="rotate(12 50 50)"><path d="M50 4 A8 46 0 0 0 50 96" stroke="#DFF6F8" stroke-width="2" fill="none" opacity=".7"/>` +
    corpo(32, '#9EDDE4', faixas([[26, 10, '#B9ECF0', .8], [48, 8, '#86CFD8', .7], [66, 9, '#B9ECF0', .7]]), { halo: '#C8F4F7' }) +
    `<path d="M50 4 A8 46 0 0 1 50 96" stroke="#F1FCFD" stroke-width="2" fill="none" opacity=".9"/></g>`;
  ASTROS.netuno = () => corpo(32, '#3559D8',
    faixas([[20, 8, '#4B74EA', .8], [42, 9, '#2743B8', .7], [64, 8, '#4B74EA', .7]]) +
    `<ellipse cx="38" cy="56" rx="10" ry="5.4" fill="#1B2F8E" opacity=".85"/>` +
    `<g stroke="#fff" stroke-linecap="round" fill="none" opacity=".85"><path d="M52 36 Q62 33 72 37" stroke-width="2.6"/><path d="M28 46 Q36 44 44 47" stroke-width="2"/><path d="M56 70 Q64 68 72 71" stroke-width="2"/></g>`,
    { halo: '#8FA8FF' });
  ASTROS.plutao = () => corpo(20, '#D6BFA2',
    `<path d="M50 78 C30 62 26 50 32 42 C38 35 46 38 50 46 C54 38 64 35 70 42 C76 52 70 64 50 78Z" fill="#F6EDE0"/>` +
    `<g fill="#8A6A50" opacity=".8"><ellipse cx="24" cy="52" rx="8" ry="14"/><circle cx="40" cy="24" r="5"/><ellipse cx="74" cy="76" rx="9" ry="5"/></g>`,
    { grao: .3 });

  /* ---------- Foto real do astro, quando existe (fotos/fontes.json): entra no lugar do desenho ----------
     A foto vem recortada com o astro encostado nas bordas. Nos cartões ela aparece sobre um quadro escuro, como
     no espaço; na fila do Sistema Solar, o preto da foto some sobre o céu (mistura "screen"). */
  const RAIO = { sol: 34, mercurio: 30, venus: 37, terra: 40, marte: 33, jupiter: 45, saturno: 48, urano: 32, netuno: 32, plutao: 20 };
  const desenho = Object.assign({}, ASTROS);
  const fotoAstro = (k) => (typeof Fotos !== 'undefined' && Fotos.de('astro:' + k)) || null;
  const imagem = (f, k, estilo) => { const r = RAIO[k] || 40, cy = k === 'saturno' ? 52 : 50; return `<image href="${f.src}" x="${50 - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" preserveAspectRatio="xMidYMid meet"${estilo ? ` style="${estilo}"` : ''}/>`; };
  Object.keys(desenho).forEach((k) => { ASTROS[k] = () => { const f = fotoAstro(k); return f ? imagem(f, k, 'mix-blend-mode:screen') : desenho[k](); }; });
  VISUAIS.astro = (k) => {
    const f = fotoAstro(k);
    return `<svg viewBox="0 0 100 100" aria-hidden="true">${f ? `<rect x="1" y="1" width="98" height="98" rx="17" fill="#000"/><g clip-path="url(#gk-quadro)">${imagem(f, k)}</g>` : (desenho[k] || desenho.terra)()}</svg>`;
  };

  /* =====================================================================
     MAPA-MÚNDI REAL — uma cor por continente; o destaque acende um continente ou um oceano
     ===================================================================== */
  const TXT = 'font-family="ui-rounded,\'Nunito Variable\',system-ui,sans-serif" font-weight="800" text-anchor="middle" dominant-baseline="central"';
  const CONTINENTES = [
    ['america-norte', '#FF9F2E', 'América do Norte'], ['america-sul', '#3CC45F', 'América do Sul'], ['europa', '#7C79F5', 'Europa'],
    ['africa', '#F7C531', 'África'], ['asia', '#FF5A4F', 'Ásia'], ['oceania', '#C27BF5', 'Oceania'], ['antartida', '#EEF1F6', 'Antártida']
  ];
  const OCEANOS = [['oc-pacifico', 'Pacífico'], ['oc-atlantico', 'Atlântico'], ['oc-indico', 'Índico'], ['oc-artico', 'Ártico'], ['oc-antartico', 'Antártico']];
  const rotulo = (x, y, texto, tam, cor, contorno) => {
    const linhas = texto.includes(' do ') ? [texto.split(' do ')[0], 'do ' + texto.split(' do ')[1]] : [texto];
    return linhas.map((l, k) => `<text x="${x}" y="${n1(y + (k - (linhas.length - 1) / 2) * tam * 1.1)}" font-size="${tam}" fill="${cor}" stroke="${contorno}" stroke-width="${n1(tam * .34)}" stroke-linejoin="round" paint-order="stroke" ${TXT}>${l}</text>`).join('');
  };
  /* Com a foto de satélite (fotos/fontes.json, chave "mapa:mundo", projeção equirretangular) o mapa-múndi fica real:
     a foto inteira, com o continente pedido aceso e o resto escurecido. Sem a foto, vale o desenho colorido. */
  let nMapa = 0;
  const mundoFoto = (f, dest, nomes) => {
    const G = GK_GEO.eq, destCont = dest && !dest.startsWith('oc-');
    const aceso = (id) => dest === id || (dest === 'america' && id.startsWith('america'));
    const id = 'gk-mapa-' + (++nMapa);
    const img = `<image href="${f.src}" x="0" y="0" width="200" height="100" preserveAspectRatio="none"/>`;
    let t = `<clipPath id="${id}"><rect x="0" y="0" width="200" height="100" rx="8"/></clipPath><g clip-path="url(#${id})">${img}`;
    if (destCont) {
      const d = CONTINENTES.filter(([c]) => aceso(c)).map(([c]) => G.continentes[c]).join('');
      t += `<rect x="0" y="0" width="200" height="100" fill="#04122B" opacity=".62"/><clipPath id="${id}c"><path d="${d}"/></clipPath><g clip-path="url(#${id}c)">${img}</g>`
        + `<path d="${d}" fill="#FFE27A" fill-opacity=".12" stroke="#FFD84D" stroke-width="1.1" stroke-linejoin="round"/>`;
    }
    OCEANOS.forEach(([o]) => { if (dest === o) { const [x, y] = G.rotulos[o]; t += `<ellipse cx="${x}" cy="${y}" rx="22" ry="10" fill="#fff" opacity=".16"/><ellipse cx="${x}" cy="${y}" rx="22" ry="10" fill="none" stroke="#FFD84D" stroke-width="1.3"/>`; } });
    if (nomes) CONTINENTES.forEach(([c, cor, nm]) => { const [x, y] = G.rotulos[c]; t += rotulo(x, y, nm, c === 'europa' || c === 'oceania' ? 5.4 : 6, '#fff', '#0B1B36'); });
    OCEANOS.forEach(([o, nm]) => { if (nomes || dest === o) { const [x, y] = G.rotulos[o]; t += rotulo(x, y, nm, 5, dest === o ? '#FFE27A' : '#CFE6FF', '#0B2A5C'); } });
    return `<svg viewBox="0 0 200 100" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</g></svg>`;
  };
  VISUAIS.mundo = (resto) => {
    const [dest, flag] = (resto || '').split(':');
    const nomes = flag === 'n';
    const fotoMapa = typeof Fotos !== 'undefined' && GK_GEO.eq && Fotos.de('mapa:mundo');
    if (fotoMapa) return mundoFoto(fotoMapa, dest, nomes);
    const destCont = dest && !dest.startsWith('oc-');
    const aceso = (id) => !destCont || dest === id || (dest === 'america' && id.startsWith('america'));
    let t = '<rect x="0" y="0" width="200" height="124" rx="10" fill="url(#gk-oceano)"/>';
    t += '<g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width=".5">' + [24, 44, 62, 80, 100].map((y) => `<path d="M6 ${y} H194"/>`).join('') + [40, 70, 100, 130, 160].map((x) => `<path d="M${x} 6 V118"/>`).join('') + '</g>';
    OCEANOS.forEach(([id]) => { if (dest === id) { const [x, y] = GK_GEO.rotulos[id]; t += `<ellipse cx="${x}" cy="${y}" rx="22" ry="11" fill="#fff" opacity=".2"/><ellipse cx="${x}" cy="${y}" rx="22" ry="11" fill="none" stroke="#FFD84D" stroke-width="1.4"/>`; } });
    CONTINENTES.forEach(([id, cor]) => { t += `<path d="${GK_GEO.continentes[id]}" fill="#041634" opacity=".4" transform="translate(.9 1.3)"/>`; });
    CONTINENTES.forEach(([id, cor]) => {
      const on = aceso(id), c = on ? cor : '#9FB0C6';
      t += `<path d="${GK_GEO.continentes[id]}" fill="${c}" stroke="${c}" stroke-width=".5" stroke-linejoin="round"${on ? '' : ' opacity=".55"'}/>`;
      if (on && destCont) t += `<path d="${GK_GEO.continentes[id]}" fill="none" stroke="#fff" stroke-width=".9" stroke-linejoin="round" opacity=".9"/>`;
    });
    if (nomes) CONTINENTES.forEach(([id, cor, nm]) => { const [x, y] = GK_GEO.rotulos[id]; t += rotulo(x, y, nm, id === 'europa' || id === 'oceania' ? 6 : 6.6, '#fff', '#16233F'); });
    OCEANOS.forEach(([id, nm]) => { if (nomes || dest === id) { const [x, y] = GK_GEO.rotulos[id]; t += rotulo(x, y, nm, 5.6, dest === id ? '#FFE27A' : '#CFE6FF', '#12407E'); } });
    return `<svg viewBox="0 0 200 124" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</svg>`;
  };

  /* ---------- Brasil por regiões (contorno real dos estados) ---------- */
  const REGIOES = [['norte', '#2FAE6A', 'Norte'], ['nordeste', '#FF8F1F', 'Nordeste'], ['centro-oeste', '#E0A800', 'Centro-Oeste'], ['sudeste', '#3D8BFD', 'Sudeste'], ['sul', '#8B6CEF', 'Sul']];
  VISUAIS.regioes = (resto) => {
    const [dest, flag] = (resto || '').split(':');
    const nomes = flag === 'n';
    let t = '<rect x="-6" y="-4" width="108" height="108" rx="10" fill="#E9F2FB"/>';
    REGIOES.forEach(([id]) => { t += `<path d="${GK_GEO.regioes[id]}" fill="#1B3A63" opacity=".22" transform="translate(.8 1.2)"/>`; });
    REGIOES.forEach(([id, cor]) => {
      const on = !dest || dest === id, c = on ? cor : '#C9D1DC';
      t += `<path d="${GK_GEO.regioes[id]}" fill="${c}" stroke="${c}" stroke-width=".9" stroke-linejoin="round"/>`;
    });
    if (nomes) REGIOES.forEach(([id, cor, nm]) => { const [x, y] = GK_GEO.centros[id]; t += rotulo(x, y, nm, nm.length > 8 ? 5 : 6, '#fff', '#1B2A44'); });
    return `<svg viewBox="-6 -4 108 108" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</svg>`;
  };

  /* ---------- Mapa político do Brasil (divisas reais dos 26 estados e do DF) ----------
     estado:        mapa inteiro, com as siglas          estado:SP      São Paulo em destaque
     estado:SP:n    destaque com a sigla escrita */
  const UF_REGIAO = { AC: 'norte', AM: 'norte', AP: 'norte', PA: 'norte', RO: 'norte', RR: 'norte', TO: 'norte',
    AL: 'nordeste', BA: 'nordeste', CE: 'nordeste', MA: 'nordeste', PB: 'nordeste', PE: 'nordeste', PI: 'nordeste', RN: 'nordeste', SE: 'nordeste',
    DF: 'centro-oeste', GO: 'centro-oeste', MS: 'centro-oeste', MT: 'centro-oeste', ES: 'sudeste', MG: 'sudeste', RJ: 'sudeste', SP: 'sudeste', PR: 'sul', RS: 'sul', SC: 'sul' };
  const UF_MIUDOS = ['DF', 'SE', 'AL', 'RN', 'PB', 'ES', 'RJ', 'PE', 'SC', 'AP'];
  VISUAIS.estado = (resto) => {
    const [uf0, flag] = (resto || '').split(':'), U = (uf0 || '').toUpperCase();
    const cor = (k) => (REGIOES.find(([r]) => r === UF_REGIAO[k]) || REGIOES[0])[1];
    const E = GK_GEO.estados || {}, C = GK_GEO.ufCentros || {};
    let t = '<rect x="-6" y="-4" width="108" height="108" rx="10" fill="#DCEBFA"/>';
    Object.keys(E).forEach((k) => { t += `<path d="${E[k]}" fill="#1B3A63" opacity=".2" transform="translate(.8 1.2)"/>`; });
    Object.keys(E).forEach((k) => {
      const on = !U || U === k;
      t += `<path d="${E[k]}" fill="${on ? cor(k) : '#EEF1F5'}" stroke="${U && !on ? '#B7C0CD' : '#fff'}" stroke-width=".55" stroke-linejoin="round"/>`;
    });
    if (U && E[U]) {
      t += `<path d="${E[U]}" fill="${cor(U)}" stroke="#16233F" stroke-width="1.1" stroke-linejoin="round"/>`;
      if (UF_MIUDOS.includes(U) && C[U]) t += `<circle cx="${C[U][0]}" cy="${C[U][1]}" r="7.5" fill="none" stroke="#E5484D" stroke-width="1.4"/>`;
      if (flag === 'n' && C[U]) t += rotulo(C[U][0], C[U][1] + (UF_MIUDOS.includes(U) ? -11 : 0), U, 6.4, '#fff', '#16233F');
    } else {
      Object.keys(C).forEach((k) => { t += rotulo(C[k][0], C[k][1], k, UF_MIUDOS.includes(k) ? 2.5 : 3.6, '#fff', '#16233F'); });
    }
    return `<svg viewBox="-6 -4 108 108" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</svg>`;
  };

  /* =====================================================================
     PEÇAS DE LÓGICA
     ===================================================================== */
  const poligono = (n, R, r2, giro) => {
    let d = '';
    const total = r2 ? n * 2 : n;
    for (let i = 0; i < total; i++) {
      const a = (giro || -90) * Math.PI / 180 + i * 2 * Math.PI / total, raio = r2 && i % 2 ? r2 : R;
      d += (i ? 'L' : 'M') + n1(50 + raio * Math.cos(a)) + ' ' + n1(50 + raio * Math.sin(a));
    }
    return d + 'Z';
  };
  const FORMAS = {
    circulo: 'M50 12A38 38 0 1 1 49.9 12Z',
    quadrado: 'M22 14H78A8 8 0 0 1 86 22V78A8 8 0 0 1 78 86H22A8 8 0 0 1 14 78V22A8 8 0 0 1 22 14Z',
    retangulo: 'M14 27H86A7 7 0 0 1 93 34V66A7 7 0 0 1 86 73H14A7 7 0 0 1 7 66V34A7 7 0 0 1 14 27Z',
    triangulo: 'M50 13L90 82H10Z',
    losango: 'M50 8L88 50L50 92L12 50Z',
    estrela: poligono(5, 42, 18),
    hexagono: poligono(6, 40, 0, 0),
    coracao: 'M50 88C20 64 9 46 9 32C9 19 19 10 31 10C39 10 46 14 50 22C54 14 61 10 69 10C81 10 91 19 91 32C91 46 80 64 50 88Z',
    gota: 'M50 8C50 8 20 44 20 61A30 30 0 0 0 80 61C80 44 50 8 50 8Z',
    lua: 'M64 9A42 42 0 1 0 91 64A33 33 0 0 1 64 9Z',
    seta: 'M9 37H52V16L92 50L52 84V63H9Z',
    cruz: 'M36 12H64V36H88V64H64V88H36V64H12V36H36Z',
    ele: 'M22 10H50V62H82V90H22Z',
    efe: 'M24 9H80V33H50V44H70V66H50V91H24Z',
    raio: 'M60 6L20 56H45L38 94L80 42H55Z',
    casa: 'M50 10L90 46H78V88H22V46H10Z'
  };
  const lerMods = (lista) => {
    const m = { k: 1, giro: 0, x: false, pad: '' };
    (lista || '').split(',').filter(Boolean).forEach((p) => {
      if (p === 'p') m.k = .55; else if (p === 'm') m.k = .78; else if (p === 'x') m.x = true;
      else if (/^r-?\d+$/.test(p)) m.giro = +p.slice(1);
      else if (/^t\d*\.?\d+$/.test(p)) m.k = Math.max(.2, Math.min(1, +p.slice(1)));
      else if (p === 'listras' || p === 'bolinhas' || p === 'vazado') m.pad = p;
    });
    return m;
  };
  const transfPeca = (m) => `translate(50 50) rotate(${m.giro}) scale(${m.x ? -m.k : m.k} ${m.k}) translate(-50 -50)`;
  function miolo(forma, cor, mods) {
    const d = FORMAS[forma] || FORMAS.circulo, c = COR(cor), m = lerMods(mods);
    if (m.pad === 'vazado') return `<g transform="${transfPeca(m)}"><path d="${d}" fill="#fff" stroke="${c}" stroke-width="9" stroke-linejoin="round"/></g>`;
    return `<g transform="${transfPeca(m)}"><path d="${d}" fill="${c}" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>` +
      (m.pad ? `<path d="${d}" fill="url(#gk-${m.pad})"/>` : '') +
      `<path d="${d}" fill="url(#gk-vol)"/><path d="${d}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="2" stroke-linejoin="round"/></g>`;
  }
  const caixa = (t, vb) => `<svg viewBox="${vb || '0 0 100 100'}" aria-hidden="true">${t}</svg>`;
  VISUAIS.peca = (resto) => { const [f, cor, mods] = resto.split(':'); return caixa(miolo(f, cor, mods)); };
  VISUAIS.sombra = (resto) => {
    const [f, mods] = resto.split(':'), m = lerMods(mods), d = FORMAS[f] || FORMAS.circulo;
    return caixa(`<g transform="${transfPeca(m)}"><path d="${d}" fill="#3B4258" stroke="#3B4258" stroke-width="4" stroke-linejoin="round"/></g>`);
  };
  VISUAIS.metade = (resto) => {
    const [f, cor, lado] = resto.split(':'), id = novoId('gkm');
    return caixa(`<clipPath id="${id}"><rect x="${lado === 'd' ? 50 : 0}" y="0" width="50" height="100"/></clipPath><g clip-path="url(#${id})">${miolo(f, cor, '')}</g>` +
      `<path d="M50 4V96" stroke="#8E8E93" stroke-width="2.4" stroke-dasharray="5 5" stroke-linecap="round"/>`);
  };
  VISUAIS.dado = (resto) => {
    const [n, cor] = resto.split(':'), P = { 1: [[50, 50]], 2: [[30, 30], [70, 70]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[30, 30], [70, 30], [30, 70], [70, 70]],
      5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]] };
    return caixa(`<rect x="10" y="10" width="80" height="80" rx="16" fill="#fff" stroke="#C7C7CC" stroke-width="3"/><rect x="10" y="10" width="80" height="80" rx="16" fill="url(#gk-vol)" opacity=".5"/>` +
      (P[+n] || P[1]).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${COR(cor || 'preto')}"/>`).join(''));
  };

  /* ---------- Uma figura dentro de outra (casas da matriz, pratos da balança) ---------- */
  function dentro(spec, x, y, lado) {
    spec = String(spec == null ? '' : spec).trim();
    if (!spec) return '';
    const i = spec.indexOf(':'), tipo = i < 0 ? 'txt' : spec.slice(0, i), resto = i < 0 ? spec : spec.slice(i + 1);
    const texto = (s, tam) => `<text x="${n1(x + lado / 2)}" y="${n1(y + lado / 2)}" font-size="${n1(tam)}" fill="#1C1C1E" ${TXT}>${s}</text>`;
    if (tipo === 'emoji') return texto(resto.split(':')[0], lado * .7);
    if (tipo === 'num' || tipo === 'txt') return texto(resto, lado * (resto.length > 2 ? .34 : .56));
    let svg = tipo === 'forma' ? svgForma(...resto.split(':')) : VISUAIS[tipo] ? VISUAIS[tipo](resto) : '';
    if (!svg) return '';
    return svg.replace('<svg ', `<svg x="${n1(x)}" y="${n1(y)}" width="${n1(lado)}" height="${n1(lado)}" `);
  }
  const expandir = (lista) => String(lista || '').split(';').filter(Boolean).flatMap((s) => { const m = /^(\d+)\*(.+)$/.exec(s.trim()); return m ? Array(+m[1]).fill(m[2]) : [s.trim()]; });

  VISUAIS.matriz = (resto) => {
    const partes = resto.split('|'), cols = +partes[0] || 2, casas = partes.slice(1), linhas = Math.ceil(casas.length / cols), L = 60, G = 6;
    let t = `<rect x="0" y="0" width="${cols * L + (cols + 1) * G}" height="${linhas * L + (linhas + 1) * G}" rx="12" fill="rgba(118,118,128,.14)"/>`;
    casas.forEach((c, k) => {
      const x = G + (k % cols) * (L + G), y = G + Math.floor(k / cols) * (L + G);
      if (c.trim() === '?') t += `<rect x="${x}" y="${y}" width="${L}" height="${L}" rx="9" fill="#fff" stroke="var(--cat,#5E5CE6)" stroke-width="3" stroke-dasharray="7 5"/><text x="${x + L / 2}" y="${y + L / 2 + 1}" font-size="34" fill="var(--cat,#5E5CE6)" ${TXT}>?</text>`;
      else t += `<rect x="${x}" y="${y}" width="${L}" height="${L}" rx="9" fill="#fff"/>` + dentro(c, x + 7, y + 7, L - 14);
    });
    return caixa(t, `0 0 ${cols * L + (cols + 1) * G} ${linhas * L + (linhas + 1) * G}`);
  };

  VISUAIS.balanca = (resto) => {
    const [esq, dir, estado] = resto.split('|');
    const ang = estado === 'e' ? -9 : estado === 'd' ? 9 : 0, rad = ang * Math.PI / 180, B = 62, px = 100, py = 34;
    const ponta = (s) => [px + s * B * Math.cos(rad), py + s * B * Math.sin(rad)];
    const prato = (lista, s) => {
      const [x, y] = ponta(s), itens = expandir(lista), n = itens.length, porLinha = n <= 3 ? Math.max(n, 1) : Math.ceil(n / 2), linhas = Math.ceil(n / porLinha) || 1;
      const lado = Math.min(26, 64 / porLinha), yp = y + 46;
      let t = `<path d="M${n1(x)} ${n1(y)} L${n1(x - 30)} ${n1(yp)} M${n1(x)} ${n1(y)} L${n1(x + 30)} ${n1(yp)}" stroke="#8E8E93" stroke-width="1.6" fill="none"/>` +
        `<path d="M${n1(x - 36)} ${n1(yp)} H${n1(x + 36)} Q${n1(x + 30)} ${n1(yp + 11)} ${n1(x)} ${n1(yp + 11)} Q${n1(x - 30)} ${n1(yp + 11)} ${n1(x - 36)} ${n1(yp)}Z" fill="#FFB340" stroke="#C97A12" stroke-width="1.6" stroke-linejoin="round"/>`;
      itens.forEach((it, k) => {
        const lin = Math.floor(k / porLinha), naLinha = Math.min(porLinha, n - lin * porLinha), col = k % porLinha;
        t += dentro(it, x - naLinha * lado / 2 + col * lado, yp - (linhas - lin) * lado + 1, lado);
      });
      return t;
    };
    const [x1, y1] = ponta(-1), [x2, y2] = ponta(1);
    const t = `<path d="M100 34 L84 118 H116Z" fill="#C7C7CC"/><rect x="66" y="114" width="68" height="10" rx="5" fill="#8E8E93"/>` +
      `<path d="M${n1(x1)} ${n1(y1)} L${n1(x2)} ${n1(y2)}" stroke="#636366" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="34" r="7" fill="#FF9F0A" stroke="#C97A12" stroke-width="1.6"/>` +
      prato(esq, -1) + prato(dir, 1);
    return `<svg viewBox="0 0 200 128" aria-hidden="true" style="height:100%;width:auto;max-width:100%">${t}</svg>`;
  };

  VISUAIS.blocos = (resto) => {
    const [mapa, cor] = resto.split(':'), filas = mapa.split('/').map((f) => [...f].map((ch) => +ch || 0));
    const c = COR(cor || 'azul'), S = 22, dx = S * .866, dy = S * .5;
    let t = '', minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    const cubo = (ox, oy) => {
      const topo = `M${n1(ox)} ${n1(oy - S)}L${n1(ox + dx)} ${n1(oy - S + dy)}L${n1(ox)} ${n1(oy - S + 2 * dy)}L${n1(ox - dx)} ${n1(oy - S + dy)}Z`;
      const esq = `M${n1(ox - dx)} ${n1(oy - S + dy)}L${n1(ox)} ${n1(oy - S + 2 * dy)}L${n1(ox)} ${n1(oy + 2 * dy)}L${n1(ox - dx)} ${n1(oy + dy)}Z`;
      const dir = `M${n1(ox + dx)} ${n1(oy - S + dy)}L${n1(ox)} ${n1(oy - S + 2 * dy)}L${n1(ox)} ${n1(oy + 2 * dy)}L${n1(ox + dx)} ${n1(oy + dy)}Z`;
      minX = Math.min(minX, ox - dx); maxX = Math.max(maxX, ox + dx); minY = Math.min(minY, oy - S); maxY = Math.max(maxY, oy + 2 * dy);
      const borda = 'stroke="#fff" stroke-width="1.3" stroke-linejoin="round"';
      return `<path d="${topo}" fill="${c}" ${borda}/><path d="${topo}" fill="#fff" opacity=".34"/><path d="${esq}" fill="${c}" ${borda}/><path d="${dir}" fill="${c}" ${borda}/><path d="${dir}" fill="#000" opacity=".24"/>`;
    };
    filas.forEach((fila, r) => fila.forEach((alt, col) => { for (let k = 0; k < alt; k++) t += cubo((col - r) * dx, (col + r) * dy - k * S); }));
    const m = 5;
    return caixa(t, `${n1(minX - m)} ${n1(minY - m)} ${n1(maxX - minX + 2 * m)} ${n1(maxY - minY + 2 * m)}`);
  };

  VISUAIS.monstro = (resto) => {
    const [cor, olhosS, attrsS] = resto.split(':'), c = COR(cor), olhos = Math.max(1, Math.min(3, +olhosS || 2)), at = new Set((attrsS || '').split(',').filter(Boolean));
    const corpoD = 'M50 20C74 20 84 38 84 58C84 80 72 90 50 90C28 90 16 80 16 58C16 38 26 20 50 20Z';
    let t = '';
    if (at.has('antenas')) t += `<path d="M38 24Q34 10 28 8M62 24Q66 10 72 8" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="28" cy="8" r="5" fill="#FFD84D"/><circle cx="72" cy="8" r="5" fill="#FFD84D"/>`;
    if (at.has('chifres')) t += `<path d="M26 34L18 10L38 24Z M74 34L82 10L62 24Z" fill="#FFF3D6" stroke="#C9B48A" stroke-width="2" stroke-linejoin="round"/>`;
    t += `<path d="${corpoD}" fill="${c}"/>`;
    if (at.has('pintas')) t += `<g fill="#fff" opacity=".45"><circle cx="28" cy="66" r="5"/><circle cx="72" cy="70" r="6"/><circle cx="64" cy="82" r="3.4"/><circle cx="34" cy="80" r="3"/></g>`;
    t += `<path d="${corpoD}" fill="url(#gk-vol)"/><path d="${corpoD}" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="2.4"/>`;
    const xs = olhos === 1 ? [50] : olhos === 2 ? [37, 63] : [29, 50, 71], ro = olhos === 1 ? 13 : olhos === 2 ? 10.5 : 8.6;
    xs.forEach((x) => { t += `<circle cx="${x}" cy="46" r="${ro}" fill="#fff" stroke="#000" stroke-opacity=".15" stroke-width="1.4"/><circle cx="${x + 1}" cy="47.5" r="${n1(ro * .5)}" fill="#1E2A4A"/><circle cx="${n1(x + ro * .3)}" cy="${n1(46 - ro * .3)}" r="${n1(ro * .2)}" fill="#fff"/>`; });
    if (at.has('oculos')) { t += xs.map((x) => `<circle cx="${x}" cy="46" r="${ro + 2.6}" fill="none" stroke="#1E2A4A" stroke-width="3"/>`).join('') + (xs.length > 1 ? `<path d="M${xs[0] + ro + 2.6} 46H${xs[1] - ro - 2.6}" stroke="#1E2A4A" stroke-width="3"/>` : ''); }
    t += `<path d="M34 68Q50 82 66 68" stroke="#1E2A4A" stroke-width="3.4" fill="${at.has('dentes') ? '#1E2A4A' : 'none'}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (at.has('dentes')) t += `<path d="M40 70.5L44 77L48 72.5Z M52 72.5L56 77L60 70.5Z" fill="#fff"/>`;
    if (at.has('chapeu')) t += `<path d="M30 24H70L62 4H38Z" fill="#1E2A4A"/><rect x="24" y="21" width="52" height="7" rx="3.5" fill="#1E2A4A"/><rect x="38" y="15" width="24" height="5" fill="#FF453A"/>`;
    return caixa(t);
  };

  /* Para as animações (Remotion) e os testes: desenha qualquer figura do conteúdo como SVG em texto. */
  window.GutFiguras = {
    svg(spec) { try { return El(spec).innerHTML; } catch (e) { return ''; } },
    leo(classe) { return Mascote.svg(classe || ''); },
    tracos(forma) { try { return (TRACADOS[forma] || TRACADOS.I).map((t) => amostrar(t, 4)); } catch (e) { return []; } },
    categorias: () => CATEGORIAS.map((k) => ({ id: k.id, nome: k.nome, cor: k.cor, topo: k.topo, icone: iconeCategoria(k.id) }))
  };
})();

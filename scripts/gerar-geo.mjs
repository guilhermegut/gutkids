import { geoOrthographic, geoNaturalEarth1, geoEquirectangular, geoPath, geoArea } from 'd3-geo';
import { feature, merge } from 'topojson-client';
import pc from 'polygon-clipping';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const land = require('world-atlas/land-110m.json');
const topo = require('world-atlas/countries-110m.json');
const paises = require('world-countries');
const brasil = (await import('@svg-maps/brazil')).default;

const arred = (d, casas = 1) => d.replace(/-?\d+\.\d+/g, (n) => String(+(+n).toFixed(casas)));

// ---------- Terra: projeção ortográfica centrada na América do Sul ----------
const orto = geoOrthographic().scale(40).translate([50, 50]).rotate([52, 12]).clipAngle(90).precision(0.4);
const terra = feature(land, land.objects.land);
const terraD = arred(geoPath(orto).digits(1)(terra));

// ---------- Continentes ----------
const porNum = new Map(paises.map((p) => [p.ccn3, p]));
const contDe = (id) => {
  const p = porNum.get(String(id).padStart(3, '0'));
  if (!p) return null;
  if (p.region === 'Americas') return p.subregion === 'South America' ? 'america-sul' : 'america-norte';
  return { Europe: 'europa', Africa: 'africa', Asia: 'asia', Oceania: 'oceania', Antarctic: 'antartida' }[p.region] || null;
};
const geos = topo.objects.countries.geometries;
const semCont = geos.filter((g) => !contDe(g.id)).map((g) => g.properties?.name);
// correções para territórios sem código no mapa
const manual = { 'N. Cyprus': 'asia', Kosovo: 'europa', Somaliland: 'africa' };
const grupo = (g) => contDe(g.id) || manual[g.properties?.name] || null;
const proj = geoNaturalEarth1().fitExtent([[5, 5], [195, 119]], { type: 'Sphere' }).precision(0.3);
const caminho = geoPath(proj).digits(1);
const continentes = {};
const russia = geos.find((g) => g.properties?.name === 'Russia');
for (const c of ['america-norte', 'america-sul', 'europa', 'africa', 'asia', 'oceania', 'antartida']) {
  const gs = geos.filter((g) => grupo(g) === c && g !== russia);
  continentes[c] = arred(caminho(merge(topo, gs)) || '');
}
// Rússia dividida nos Urais (60° L): a parte oeste fica com a Europa, o resto com a Ásia.
const rus = feature(topo, russia).geometry;
const caixa = (a, b) => [[[a, -89], [b, -89], [b, 89], [a, 89], [a, -89]]];
// A Rússia cruza o meridiano de 180°: as longitudes negativas (ponta da Chukotka) passam a contar acima de 180,
// para o contorno ficar contínuo antes dos cortes; a parte além de 180° é desenhada depois na borda esquerda.
const coords = (rus.type === 'Polygon' ? [rus.coordinates] : rus.coordinates).map((poli) => poli.map((anel) => anel.map(([lo, la]) => [lo < 0 ? lo + 360 : lo, la])));
const alem180 = (multi) => multi.map((poli) => poli.map((anel) => anel.map(([lo, la]) => [Math.max(-180, lo - 360), la])));
const plano = (multi) => multi.map((poli) => poli.map((anel) => 'M' + anel.slice(0, -1).map((p) => proj(p).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('')).join('');
continentes.europa += plano(pc.intersection(coords, [caixa(0, 60)]));
continentes.asia += plano(pc.intersection(coords, [caixa(60, 180)])) + plano(alem180(pc.intersection(coords, [caixa(180, 200)])));
// a Groenlândia e a Antártida ficam como estão; a Antártida ganha a faixa de baixo do mapa

// ---------- Regiões do Brasil (estados unidos por região, contorno simplificado) ----------
const REG = { norte: ['ac', 'am', 'ap', 'pa', 'ro', 'rr', 'to'], nordeste: ['al', 'ba', 'ce', 'ma', 'pb', 'pe', 'pi', 'rn', 'se'],
  'centro-oeste': ['df', 'go', 'ms', 'mt'], sudeste: ['es', 'mg', 'rj', 'sp'], sul: ['pr', 'rs', 'sc'] };
function aneis(d) { // caminho relativo "m dx,dy dx,dy ... z" -> anéis absolutos
  const out = []; let x = 0, y = 0, atual = null, cmd = null;
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  for (let i = 0; i < toks.length;) {
    const t = toks[i];
    if (/[a-zA-Z]/.test(t)) {
      cmd = t; i++;
      if (cmd === 'z' || cmd === 'Z') { if (atual) { out.push(atual); x = atual[0][0]; y = atual[0][1]; atual = null; } }
      continue;
    }
    const a = +toks[i], b = +toks[i + 1];
    if (cmd === 'm') { x += a; y += b; atual = [[x, y]]; cmd = 'l'; i += 2; }
    else if (cmd === 'M') { x = a; y = b; atual = [[x, y]]; cmd = 'L'; i += 2; }
    else if (cmd === 'l') { x += a; y += b; atual.push([x, y]); i += 2; }
    else if (cmd === 'L') { x = a; y = b; atual.push([x, y]); i += 2; }
    else if (cmd === 'h') { x += a; atual.push([x, y]); i += 1; }
    else if (cmd === 'H') { x = a; atual.push([x, y]); i += 1; }
    else if (cmd === 'v') { y += a; atual.push([x, y]); i += 1; }
    else if (cmd === 'V') { y = a; atual.push([x, y]); i += 1; }
    else throw new Error('comando ' + cmd);
  }
  if (atual) out.push(atual);
  return out;
}
function simplificar(pts, tol) { // Douglas-Peucker
  if (pts.length < 4) return pts;
  const d2 = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = Math.max(0, Math.min(1, t)); return (p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2; };
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const pilha = [[0, pts.length - 1]];
  while (pilha.length) { const [i, j] = pilha.pop(); let m = -1, mx = tol * tol; for (let k = i + 1; k < j; k++) { const d = d2(pts[k], pts[i], pts[j]); if (d > mx) { mx = d; m = k; } } if (m > 0) { keep[m] = 1; pilha.push([i, m], [m, j]); } }
  return pts.filter((_, k) => keep[k]);
}
const ESC = 100 / 639; // cabe em 96 x 100
const regioes = {}; const centros = {}; const estados = {}; const ufCentros = {};
for (const [r, ufs] of Object.entries(REG)) {
  let d = ''; let sx = 0, sy = 0, sa = 0;
  for (const uf of ufs) for (const anel of aneis(brasil.locations.find((l) => l.id === uf).path)) {
    const s = simplificar(anel.concat([anel[0]]), 1.2);
    if (s.length < 4) continue;
    const area = Math.abs(s.reduce((acc, p, i) => acc + p[0] * s[(i + 1) % s.length][1] - s[(i + 1) % s.length][0] * p[1], 0)) / 2;
    if (area < 25) continue;
    sx += area * s.reduce((a, p) => a + p[0], 0) / s.length; sy += area * s.reduce((a, p) => a + p[1], 0) / s.length; sa += area;
    const trecho = 'M' + s.slice(0, -1).map((p) => `${+(p[0] * ESC).toFixed(1)} ${+(p[1] * ESC).toFixed(1)}`).join('L') + 'Z';
    d += trecho;
    // cada estado também fica guardado sozinho (mapa político e destaque de um estado)
    const U = uf.toUpperCase();
    estados[U] = (estados[U] || '') + trecho;
    const cx = s.reduce((a, p) => a + p[0], 0) / s.length * ESC, cy = s.reduce((a, p) => a + p[1], 0) / s.length * ESC;
    if (!ufCentros[U] || area > ufCentros[U][2]) ufCentros[U] = [+cx.toFixed(1), +cy.toFixed(1), area];
  }
  regioes[r] = d; centros[r] = [+(sx / sa * ESC).toFixed(1), +(sy / sa * ESC).toFixed(1)];
}
function enxugar(d, tol, areaMin) {
  let out = '';
  for (const parte of d.split('M').filter(Boolean)) {
    const pts = parte.replace(/Z/g, '').split('L').map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
    if (pts.length < 3) continue;
    const area = Math.abs(pts.reduce((acc, p, i) => acc + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0)) / 2;
    if (area < areaMin) continue;
    const s = simplificar(pts.concat([pts[0]]), tol).slice(0, -1);
    if (s.length < 3) continue;
    out += 'M' + s.map((p) => `${+p[0].toFixed(1)} ${+p[1].toFixed(1)}`).join('L') + 'Z';
  }
  return out;
}
const terraE = enxugar(terraD, 0.3, 1.2);
for (const k of Object.keys(continentes)) continentes[k] = enxugar(continentes[k], 0.22, 0.35);
const R = (lon, lat) => proj([lon, lat]).map((v) => +v.toFixed(1));
const rotulos = { 'america-norte': R(-102, 46), 'america-sul': R(-59, -12), europa: R(24, 52), africa: R(20, 6), asia: R(92, 44), oceania: R(134, -25), antartida: R(30, -79),
  'oc-pacifico': R(-140, -8), 'oc-atlantico': R(-30, 14), 'oc-indico': R(78, -28), 'oc-artico': R(-170, 76), 'oc-antartico': R(-110, -60) };
for (const k of Object.keys(ufCentros)) ufCentros[k] = ufCentros[k].slice(0, 2);
// ---------- Mundo em projeção equirretangular (200 x 100), para sobrepor à foto de satélite ----------
const projEq = geoEquirectangular().scale(100 / Math.PI).translate([100, 50]).precision(0.3);
const caminhoEq = geoPath(projEq).digits(1);
const planoEq = (multi) => multi.map((poli) => poli.map((anel) => 'M' + anel.slice(0, -1).map((p) => projEq(p).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('')).join('');
const contEq = {};
for (const c of ['america-norte', 'america-sul', 'europa', 'africa', 'asia', 'oceania', 'antartida']) {
  const gs = geos.filter((g) => grupo(g) === c && g !== russia);
  contEq[c] = arred(caminhoEq(merge(topo, gs)) || '');
}
contEq.europa += planoEq(pc.intersection(coords, [caixa(0, 60)]));
contEq.asia += planoEq(pc.intersection(coords, [caixa(60, 180)])) + planoEq(alem180(pc.intersection(coords, [caixa(180, 200)])));
for (const k of Object.keys(contEq)) contEq[k] = enxugar(contEq[k], 0.2, 0.3);
const RE = (lon, lat) => projEq([lon, lat]).map((v) => +v.toFixed(1));
const rotEq = { 'america-norte': RE(-102, 46), 'america-sul': RE(-59, -12), europa: RE(20, 50), africa: RE(20, 6), asia: RE(92, 44), oceania: RE(134, -25), antartida: RE(30, -80),
  'oc-pacifico': RE(-140, -8), 'oc-atlantico': RE(-32, 14), 'oc-indico': RE(78, -28), 'oc-artico': RE(-150, 80), 'oc-antartico': RE(-110, -62), brasil: RE(-52, -11) };
const saida = { rotulos, terra: terraE, continentes, regioes, centros, estados, ufCentros, eq: { continentes: contEq, rotulos: rotEq } };
writeFileSync('geo.json', JSON.stringify(saida));
console.log('sem continente:', semCont);
console.log('terra', terraE.length, Object.fromEntries(Object.entries(continentes).map(([k, v]) => [k, v.length])), Object.fromEntries(Object.entries(regioes).map(([k, v]) => [k, v.length])), centros);

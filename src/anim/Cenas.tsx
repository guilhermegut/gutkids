// Composições Remotion do GutKids: abertura, comemoração da figurinha e aulinhas (o Léo mostra como se faz
// antes de a criança tentar). Tocadas dentro do jogo pelo @remotion/player.
// Remotion é usado sob a licença gratuita para pessoas físicas e equipes de até 3 pessoas.
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONTE = "ui-rounded, 'SF Pro Rounded', 'Nunito Variable', system-ui, sans-serif";
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const SUAVE = Easing.bezier(0.16, 1, 0.3, 1);
const PALETA = ['#FF6B4A', '#3D8BFD', '#2FAE6A', '#F5C400', '#8B6CEF', '#FF8F1F', '#F06FA8'];

export type Spec = string | { v: string; nome?: string; g?: number };
const texto = (s: Spec) => (typeof s === 'string' ? s : s.v);
const figuras = () => window.GutFiguras;

/** Uma figura do conteúdo ("peca:estrela:azul", "emoji:🐶"...) desenhada pelo motor do jogo. */
export const Fig = ({ spec, lado, estilo }: { spec: Spec; lado: number; estilo?: CSSProperties }) => {
  const v = texto(spec);
  const caixa: CSSProperties = { width: lado, height: lado, display: 'grid', placeItems: 'center', ...estilo };
  if (v.startsWith('emoji:')) return <div style={{ ...caixa, fontSize: lado * 0.72, lineHeight: 1 }}>{v.slice(6).split(':')[0]}</div>;
  if (v.startsWith('num:') || v.startsWith('txt:')) {
    const t = v.slice(4);
    return <div style={{ ...caixa, fontFamily: FONTE, fontWeight: 800, color: '#1C1C1E', fontSize: lado * (t.length > 2 ? 0.3 : 0.56) }}>{t}</div>;
  }
  return <div className="gk-fig" style={caixa} dangerouslySetInnerHTML={{ __html: figuras()?.svg(spec) ?? '' }} />;
};

const Cartao = ({ children, lado, x, y, escala = 1, anel, opacidade = 1, largo }: { children?: ReactNode; lado: number; x: number; y: number; escala?: number; anel?: string; opacidade?: number; largo?: number }) => (
  <div style={{
    position: 'absolute', left: x - (largo ?? lado) / 2, top: y - lado / 2, width: largo ?? lado, height: lado, borderRadius: lado * 0.22, background: '#fff',
    boxShadow: anel ? `0 0 0 ${Math.max(4, lado * 0.05)}px ${anel}, 0 10px 26px rgba(0,0,0,.12)` : '0 6px 20px rgba(0,0,0,.10)', display: 'grid', placeItems: 'center',
    transform: `scale(${escala})`, opacity: opacidade,
  }}>{children}</div>
);

/** Marca do toque: o "dedo" que mostra onde tocar ou arrastar. */
const Dedo = ({ x, y, aperto = 0, opacidade = 1 }: { x: number; y: number; aperto?: number; opacidade?: number }) => (
  <div style={{ position: 'absolute', left: x - 34, top: y - 34, width: 68, height: 68, opacity: opacidade, pointerEvents: 'none' }}>
    <div style={{ position: 'absolute', inset: -aperto * 16, borderRadius: '50%', border: '5px solid rgba(255,255,255,.95)', opacity: aperto * 0.9 }} />
    <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(28,28,30,.34)', border: '5px solid #fff', boxShadow: '0 6px 16px rgba(0,0,0,.25)', transform: `scale(${1 - aperto * 0.18})` }} />
  </div>
);

const Leo = ({ lado, estilo }: { lado: number; estilo?: CSSProperties }) => (
  <div className="gk-leo" style={{ width: lado, height: lado, ...estilo }} dangerouslySetInnerHTML={{ __html: figuras()?.leo('') ?? '' }} />
);

// =====================================================================  ABERTURA
export const Abertura = () => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const cats = figuras()?.categorias() ?? [];
  const cx = width / 2, cy = height * 0.47, rx = width * 0.4, ry = height * 0.33;
  const volta = 600; // uma volta a cada 20 s
  const entra = spring({ frame, fps, config: { damping: 11, mass: 0.9 } });
  const pulo = Math.sin(frame / 14) * 6;
  const itens = cats.map((c, i) => {
    const a = (frame / volta) * Math.PI * 2 + (i * Math.PI * 2) / cats.length - Math.PI / 2;
    const prof = Math.sin(a);
    const s = spring({ frame: frame - 10 - i * 4, fps, config: { damping: 12 } });
    return { ...c, x: cx + Math.cos(a) * rx, y: cy + prof * ry, esc: (0.7 + 0.3 * (prof + 1) / 2) * s, prof };
  });
  const bola = (it: (typeof itens)[number]) => {
    const lado = height * 0.17 * it.esc;
    return (
      <div key={it.id} style={{
        position: 'absolute', left: it.x - lado / 2, top: it.y - lado / 2, width: lado, height: lado, borderRadius: lado * 0.28,
        background: `linear-gradient(160deg, ${it.topo}, ${it.cor})`, boxShadow: '0 8px 20px rgba(0,0,0,.16)', display: 'grid', placeItems: 'center', opacity: 0.55 + 0.45 * (it.prof + 1) / 2,
      }}>
        <div style={{ width: '62%', height: '62%', color: '#fff' }} dangerouslySetInnerHTML={{ __html: it.icone }} />
      </div>
    );
  };
  return (
    <AbsoluteFill>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="rgba(60,60,67,.18)" strokeWidth={2} strokeDasharray="3 10" strokeLinecap="round" transform={`rotate(${frame * 0.1} ${cx} ${cy})`} />
      </svg>
      {itens.filter((it) => it.prof < 0).map(bola)}
      <div style={{ position: 'absolute', left: cx - height * 0.26, top: cy - height * 0.3 + pulo, transform: `scale(${entra})`, transformOrigin: '50% 80%' }}>
        <Leo lado={height * 0.52} />
      </div>
      {itens.filter((it) => it.prof >= 0).map(bola)}
    </AbsoluteFill>
  );
};

// =====================================================================  COMEMORAÇÃO
export type ComemoracaoProps = { cor: string };
export const Comemoracao = ({ cor }: ComemoracaoProps) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const cx = width / 2, cy = height * 0.46;
  const s = spring({ frame, fps, config: { damping: 12 } });
  const some = interpolate(frame, [70, 100], [1, 0], clamp);
  const raios = Array.from({ length: 12 }, (_, i) => i);
  const confete = Array.from({ length: 46 }, (_, i) => {
    const ang = random('a' + i) * Math.PI * 2, vel = 6 + random('v' + i) * 9, t = Math.max(0, frame - 4);
    const x = cx + Math.cos(ang) * vel * t * (1 - t / 260), y = cy + Math.sin(ang) * vel * t * 0.9 + 0.11 * t * t;
    return { x, y, cor: i % 5 === 0 ? cor : PALETA[i % PALETA.length], giro: frame * (4 + random('g' + i) * 10), lado: 9 + random('l' + i) * 10, redondo: i % 3 === 0 };
  });
  return (
    <AbsoluteFill style={{ opacity: some }}>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        <g transform={`translate(${cx} ${cy}) rotate(${frame * 0.9}) scale(${s})`} opacity={0.5}>
          {raios.map((i) => <path key={i} d={`M0 0 L${-18} ${-height * 0.6} L${18} ${-height * 0.6} Z`} fill={i % 2 ? cor : '#FFD84D'} opacity={0.35} transform={`rotate(${i * 30})`} />)}
        </g>
      </svg>
      {confete.map((c, i) => (
        <div key={i} style={{ position: 'absolute', left: c.x, top: c.y, width: c.lado, height: c.redondo ? c.lado : c.lado * 0.55, background: c.cor, borderRadius: c.redondo ? '50%' : 2, transform: `rotate(${c.giro}deg)` }} />
      ))}
    </AbsoluteFill>
  );
};

// =====================================================================  AULINHAS
export type Exemplo = {
  itens?: Spec[]; opcoes?: Spec[]; certa?: number; estimulo?: Spec[];
  grupos?: Spec[]; pares?: Spec[][]; alvo?: string[]; extras?: string[]; quadro?: Spec[][]; forma?: string;
  grade?: [number, number]; inicio?: [number, number]; objetivo?: [number, number]; obstaculos?: [number, number][]; personagem?: string; alvoFig?: string; obstaculo?: string;
};
export type AulaProps = { mecanica: string; exemplo: Exemplo; cor: string };

const Palco = ({ children, cor }: { children: ReactNode; cor: string }) => (
  <AbsoluteFill style={{ background: `linear-gradient(180deg, #fff, color-mix(in srgb, ${cor} 12%, #fff))`, borderRadius: 36, overflow: 'hidden', fontFamily: FONTE }}>{children}</AbsoluteFill>
);
/** Posição entre dois pontos com saída e chegada suaves. */
const entre = (frame: number, de: number, ate: number, a: number, b: number) => interpolate(frame, [de, ate], [a, b], { ...clamp, easing: SUAVE });
const largoDe = (s: Spec) => /^(balanca|mundo|regioes|estado|sistema|escala):/.test(texto(s));

/** tocar e sequência: mostra a fila ou o estímulo, "lê" os itens e toca na resposta certa. */
const Escolha = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const fila = exemplo.itens ?? exemplo.estimulo ?? [];
  const ops = exemplo.opcoes ?? [];
  const certa = exemplo.certa ?? 0;
  const temFila = fila.length > 0;
  const ladoF = fila.length === 1 ? 210 : Math.min(150, (width - 80) / Math.max(fila.length, 1) - 18), yF = fila.length === 1 ? height * 0.27 : height * 0.3;
  const ladoO = Math.min(170, (width - 120) / Math.max(ops.length, 1) - 26), yO = temFila ? height * 0.72 : height * 0.52;
  const larg = (s: Spec, lado: number) => (largoDe(s) ? lado * 1.56 : lado);
  const totalF = fila.reduce((a, s) => a + larg(s, ladoF) + 18, -18);
  let acum = (width - totalF) / 2;
  const xsF = fila.map((s) => { const w = larg(s, ladoF); const x = acum + w / 2; acum += w + 18; return x; });
  const xO = (i: number) => width / 2 + (i - (ops.length - 1) / 2) * (ladoO + 26);
  const vaga = fila.findIndex((s) => texto(s) === '?');
  const tLer0 = D * 0.14, tLer1 = D * 0.56, tIr = D * 0.6, tToque = D * 0.72, tVoa = D * 0.8;
  const toque = interpolate(frame, [tToque - 4, tToque, tToque + 8], [0, 1, 0], clamp);
  const acertou = frame >= tToque;
  const voo = vaga >= 0 ? entre(frame, tVoa, tVoa + 18, 0, 1) : 0;
  const dedoX = entre(frame, tIr, tToque - 4, width * 0.82, xO(certa)), dedoY = entre(frame, tIr, tToque - 4, height * 0.98, yO + 10);
  return (
    <>
      {fila.map((s, i) => {
        const entra = spring({ frame: frame - 4 - i * 4, fps, config: { damping: 13 } });
        const vez = temFila && vaga !== i ? interpolate(frame, [tLer0 + (i * (tLer1 - tLer0)) / fila.length, tLer0 + ((i + 0.5) * (tLer1 - tLer0)) / fila.length, tLer0 + ((i + 1) * (tLer1 - tLer0)) / fila.length], [0, 1, 0], clamp) : 0;
        if (i === vaga) {
          return (
            <div key={i} style={{ position: 'absolute', left: xsF[i] - ladoF / 2, top: yF - ladoF / 2, width: ladoF, height: ladoF, borderRadius: ladoF * 0.22, border: `5px dashed ${cor}`, boxSizing: 'border-box', display: 'grid', placeItems: 'center', color: cor, fontSize: ladoF * 0.5, fontWeight: 800, transform: `scale(${entra})`, background: 'rgba(255,255,255,.7)' }}>
              {voo < 0.95 ? '?' : null}
            </div>
          );
        }
        return <Cartao key={i} lado={ladoF} largo={larg(s, ladoF)} x={xsF[i]} y={yF} escala={entra * (1 + vez * 0.14)} anel={vez > 0.3 ? cor : undefined}><Fig spec={s} lado={ladoF * 0.78} estilo={largoDe(s) ? { width: ladoF * 1.4 } : undefined} /></Cartao>;
      })}
      {ops.map((s, i) => {
        const entra = spring({ frame: frame - 14 - i * 5, fps, config: { damping: 13 } });
        const ehCerta = i === certa;
        const x = ehCerta && vaga >= 0 ? xO(i) + (xsF[vaga] - xO(i)) * voo : xO(i);
        const y = ehCerta && vaga >= 0 ? yO + (yF - yO) * voo : yO;
        const lado = ehCerta && vaga >= 0 ? ladoO + (ladoF - ladoO) * voo : ladoO;
        const pulo = ehCerta && acertou ? 1 + 0.1 * Math.max(0, Math.sin((frame - tToque) / 4)) * (1 - voo) : 1;
        return <Cartao key={'o' + i} lado={lado} x={x} y={y} escala={entra * pulo} anel={ehCerta && acertou ? '#34C759' : undefined} opacidade={!ehCerta && acertou ? 0.45 : 1}><Fig spec={s} lado={lado * 0.78} /></Cartao>;
      })}
      <Dedo x={dedoX} y={dedoY} aperto={toque} opacidade={interpolate(frame, [tIr - 6, tIr, tToque + 10, tToque + 18], [0, 1, 1, 0], clamp)} />
    </>
  );
};

/** classificar: duas peças são arrastadas, uma de cada vez, até a caixa certa. */
const Arrasto = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const grupos = exemplo.grupos ?? [], itens = (exemplo.itens ?? []).slice(0, 2);
  const larguraCaixa = Math.min(330, (width - 80) / Math.max(grupos.length, 1) - 30), xG = (g: number) => width / 2 + (g - (grupos.length - 1) / 2) * (larguraCaixa + 30), yG = height * 0.68;
  const lado = 120, xI = (i: number) => width / 2 + (i - (itens.length - 1) / 2) * (lado + 40), yI = height * 0.2;
  return (
    <>
      {grupos.map((g, i) => (
        <div key={i} style={{ position: 'absolute', left: xG(i) - larguraCaixa / 2, top: yG - 115, width: larguraCaixa, height: 230, borderRadius: 28, border: `4px dashed ${cor}`, boxSizing: 'border-box', background: 'rgba(255,255,255,.6)', transform: `scale(${spring({ frame: frame - i * 5, fps, config: { damping: 14 } })})` }}>
          <div style={{ position: 'absolute', left: '50%', top: -34, transform: 'translateX(-50%)', background: '#fff', borderRadius: 20, boxShadow: '0 4px 14px rgba(0,0,0,.1)', padding: 6 }}><Fig spec={g} lado={62} /></div>
        </div>
      ))}
      {itens.map((it, i) => {
        const t0 = D * (0.28 + i * 0.32), t1 = t0 + D * 0.2;
        const g = typeof it === 'object' ? it.g ?? 0 : 0;
        const x = entre(frame, t0, t1, xI(i), xG(g) + (i - 0.5) * 30), y = entre(frame, t0, t1, yI, yG + 20);
        const pegou = frame >= t0 - 6 && frame <= t1 + 4;
        return (
          <div key={i}>
            <Cartao lado={lado} x={x} y={y} escala={spring({ frame: frame - 8 - i * 5, fps, config: { damping: 13 } }) * (pegou ? 1.08 : 1)} anel={frame > t1 ? '#34C759' : undefined}><Fig spec={it} lado={lado * 0.78} /></Cartao>
            <Dedo x={x + 26} y={y + 34} aperto={pegou ? 0.5 : 0} opacidade={interpolate(frame, [t0 - 14, t0 - 6, t1 + 4, t1 + 12], [0, 1, 1, 0], clamp)} />
          </div>
        );
      })}
    </>
  );
};

/** ligar: uma linha sai de cada figura da esquerda e chega ao seu par, do outro lado. */
const Ligar = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const pares = (exemplo.pares ?? []).slice(0, 3), n = pares.length, lado = Math.min(150, (height - 80) / Math.max(n, 1) - 24);
  const y = (i: number) => height / 2 + (i - (n - 1) / 2) * (lado + 24), xE = width * 0.24, xD = width * 0.76;
  const ordemD = pares.map((_, i) => (i + 1) % n); // os pares aparecem desencontrados
  const linhaDe = (i: number) => ordemD.indexOf(i);
  return (
    <>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        {pares.map((_, i) => {
          const t0 = D * (0.25 + (i * 0.6) / n), p = entre(frame, t0, t0 + (D * 0.45) / n, 0, 1);
          const x1 = xE + lado / 2 + 8, y1 = y(i), x2 = xD - lado / 2 - 8, y2 = y(linhaDe(i));
          return p > 0 ? <line key={i} x1={x1} y1={y1} x2={x1 + (x2 - x1) * p} y2={y1 + (y2 - y1) * p} stroke={p >= 1 ? '#34C759' : cor} strokeWidth={10} strokeLinecap="round" /> : null;
        })}
      </svg>
      {pares.map((p, i) => <Cartao key={'e' + i} lado={lado} x={xE} y={y(i)} escala={spring({ frame: frame - i * 4, fps, config: { damping: 13 } })}><Fig spec={p[0]} lado={lado * 0.78} /></Cartao>)}
      {ordemD.map((k, pos) => <Cartao key={'d' + pos} lado={lado} x={xD} y={y(pos)} escala={spring({ frame: frame - 6 - pos * 4, fps, config: { damping: 13 } })}><Fig spec={pares[k][1]} lado={lado * 0.78} /></Cartao>)}
      {pares.map((_, i) => {
        const t0 = D * (0.25 + (i * 0.6) / n), t1 = t0 + (D * 0.45) / n;
        return <Dedo key={'f' + i} x={entre(frame, t0, t1, xE + lado / 2 + 8, xD - lado / 2 - 8)} y={entre(frame, t0, t1, y(i), y(linhaDe(i))) + 10} aperto={0.4} opacidade={interpolate(frame, [t0 - 8, t0, t1, t1 + 8], [0, 1, 1, 0], clamp)} />;
      })}
    </>
  );
};

/** memória: duas cartas viram e mostram um par. */
const Cartas = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const pares = (exemplo.pares ?? []).slice(0, 2);
  const cartas = [pares[0]?.[0], pares[1]?.[0], pares[1]?.[1], pares[0]?.[1]].filter(Boolean) as Spec[];
  const lado = 170, x = (i: number) => width / 2 + (i - (cartas.length - 1) / 2) * (lado + 28), yC = height / 2;
  const vira = [D * 0.25, 9e9, 9e9, D * 0.5];
  return (
    <>
      {cartas.map((s, i) => {
        const p = entre(frame, vira[i], vira[i] + 12, 0, 1), frente = p > 0.5, par = frame > D * 0.62 && (i === 0 || i === 3);
        return (
          <div key={i} style={{ position: 'absolute', left: x(i) - lado / 2, top: yC - lado / 2, width: lado, height: lado, borderRadius: 30, display: 'grid', placeItems: 'center',
            background: frente ? '#fff' : `linear-gradient(160deg, color-mix(in srgb, ${cor} 70%, #fff), ${cor})`, boxShadow: par ? '0 0 0 8px #34C759, 0 10px 26px rgba(0,0,0,.12)' : '0 6px 20px rgba(0,0,0,.12)',
            transform: `scale(${spring({ frame: frame - i * 4, fps, config: { damping: 13 } }) * (par ? 1 + 0.06 * Math.sin((frame - D * 0.62) / 4) : 1)}) scaleX(${Math.abs(1 - 2 * p)})` }}>
            {frente ? <Fig spec={s} lado={lado * 0.76} /> : <div style={{ fontSize: lado * 0.42, color: '#fff', fontWeight: 800 }}>★</div>}
          </div>
        );
      })}
      {[0, 3].map((i) => <Dedo key={i} x={x(i) + 20} y={yC + 40} aperto={interpolate(frame, [vira[i] - 4, vira[i], vira[i] + 8], [0, 1, 0], clamp)} opacidade={interpolate(frame, [vira[i] - 14, vira[i] - 6, vira[i] + 8, vira[i] + 16], [0, 1, 1, 0], clamp)} />)}
    </>
  );
};

/** programar: as setas entram na fita e o personagem dá um passo para cada seta. */
const Caminho = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const [W, H] = exemplo.grade ?? [3, 1], ini = exemplo.inicio ?? [0, 0], fim = exemplo.objetivo ?? [W - 1, 0];
  const bloqueio = new Set((exemplo.obstaculos ?? []).map(([a, b]) => `${a},${b}`));
  // caminho mais curto (busca em largura)
  const chave = (p: number[]) => `${p[0]},${p[1]}`;
  const veio = new Map<string, number[] | null>([[chave(ini), null]]);
  const filaB: number[][] = [ini];
  while (filaB.length) {
    const p = filaB.shift()!;
    if (p[0] === fim[0] && p[1] === fim[1]) break;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const q = [p[0] + dx, p[1] + dy];
      if (q[0] < 0 || q[1] < 0 || q[0] >= W || q[1] >= H || bloqueio.has(chave(q)) || veio.has(chave(q))) continue;
      veio.set(chave(q), p); filaB.push(q);
    }
  }
  const trilha: number[][] = [];
  for (let p: number[] | null | undefined = fim; p; p = veio.get(chave(p))) trilha.unshift(p);
  const passos = trilha.length - 1;
  const cel = Math.min(120, (width - 120) / W, (height * 0.56) / H), ox = (width - W * cel) / 2, oy = height * 0.08;
  const centro = (p: number[]) => [ox + p[0] * cel + cel / 2, oy + p[1] * cel + cel / 2];
  const tSetas = D * 0.12, tAnda = D * 0.5, durPasso = (D * 0.4) / Math.max(passos, 1);
  const k = Math.min(passos, Math.max(0, (frame - tAnda) / durPasso)), i0 = Math.floor(k), fr = k - i0;
  const a = centro(trilha[Math.min(i0, passos)]), b = centro(trilha[Math.min(i0 + 1, passos)]);
  const px = a[0] + (b[0] - a[0]) * fr, py = a[1] + (b[1] - a[1]) * fr - Math.abs(Math.sin(fr * Math.PI)) * 14;
  const giroSeta = (i: number) => { const dx = trilha[i + 1][0] - trilha[i][0], dy = trilha[i + 1][1] - trilha[i][1]; return dx === 1 ? 0 : dx === -1 ? 180 : dy === 1 ? 90 : -90; };
  const ladoS = 76, xS = (i: number) => width / 2 + (i - (passos - 1) / 2) * (ladoS + 14), yS = height * 0.84;
  return (
    <>
      {Array.from({ length: W * H }, (_, n) => {
        const x = n % W, y = Math.floor(n / W), pedra = bloqueio.has(`${x},${y}`);
        return (
          <div key={n} style={{ position: 'absolute', left: ox + x * cel + 4, top: oy + y * cel + 4, width: cel - 8, height: cel - 8, borderRadius: 18, background: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,.08)', display: 'grid', placeItems: 'center' }}>
            {pedra ? <Fig spec={exemplo.obstaculo ?? 'emoji:🪨'} lado={cel * 0.7} /> : x === fim[0] && y === fim[1] && k < passos ? <Fig spec={exemplo.alvoFig ?? 'emoji:⭐'} lado={cel * 0.7} /> : null}
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: px - cel * 0.4, top: py - cel * 0.4 }}><Fig spec={exemplo.personagem ?? 'emoji:🐰'} lado={cel * 0.8} /></div>
      {Array.from({ length: passos }, (_, i) => {
        const s = spring({ frame: frame - tSetas - i * 9, fps, config: { damping: 12 } });
        const ativa = frame >= tAnda && i === Math.min(i0, passos - 1) && k < passos;
        return (
          <div key={i} style={{ position: 'absolute', left: xS(i) - ladoS / 2, top: yS - ladoS / 2, width: ladoS, height: ladoS, borderRadius: 20, background: ativa ? '#34C759' : cor, boxShadow: '0 6px 16px rgba(0,0,0,.16)', display: 'grid', placeItems: 'center', transform: `scale(${s * (ativa ? 1.12 : 1)})` }}>
            <svg width={ladoS * 0.6} height={ladoS * 0.6} viewBox="0 0 100 100" style={{ transform: `rotate(${giroSeta(i)}deg)` }}><path d="M9 37H52V16L92 50L52 84V63H9Z" fill="#fff" /></svg>
          </div>
        );
      })}
    </>
  );
};

/** contar: cada figura é tocada e ganha o seu número; no fim, o toque vai para o total. */
const Contagem = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const itens = (exemplo.grupos ?? []).flatMap((g) => Array.from({ length: Math.min(typeof g === 'object' ? (g as { n?: number }).n ?? 1 : 1, 8) }, () => g));
  const ops = exemplo.opcoes ?? [], total = itens.length;
  const certa = Math.max(0, ops.findIndex((o) => texto(o).replace('num:', '') === String(total)));
  const lado = Math.min(130, (width - 100) / Math.max(total, 1) - 16), xI = (i: number) => width / 2 + (i - (total - 1) / 2) * (lado + 16), yI = height * 0.3;
  const ladoO = 130, xO = (i: number) => width / 2 + (i - (ops.length - 1) / 2) * (ladoO + 26), yO = height * 0.74;
  const t0 = D * 0.16, passo = (D * 0.42) / Math.max(total, 1), tToque = D * 0.76;
  const contados = Math.min(total, Math.max(0, Math.floor((frame - t0) / passo) + 1));
  const toque = interpolate(frame, [tToque - 4, tToque, tToque + 8], [0, 1, 0], clamp);
  return (
    <>
      {itens.map((g, i) => {
        const tI = t0 + i * passo, vez = interpolate(frame, [tI, tI + 6, tI + passo], [0, 1, 0], clamp), feito = frame >= tI;
        return (
          <div key={i}>
            <Cartao lado={lado} x={xI(i)} y={yI} escala={spring({ frame: frame - i * 3, fps, config: { damping: 13 } }) * (1 + vez * 0.14)} anel={feito ? cor : undefined}><Fig spec={g} lado={lado * 0.76} /></Cartao>
            {feito ? <div style={{ position: 'absolute', left: xI(i) - 24, top: yI + lado / 2 - 14, width: 48, height: 48, borderRadius: 24, background: cor, color: '#fff', fontWeight: 800, fontSize: 28, display: 'grid', placeItems: 'center', boxShadow: '0 4px 10px rgba(0,0,0,.2)' }}>{i + 1}</div> : null}
            <Dedo x={xI(i) + 18} y={yI + 22} aperto={vez} opacidade={interpolate(frame, [tI - 4, tI, tI + passo - 2, tI + passo + 4], [0, 1, 1, 0], clamp)} />
          </div>
        );
      })}
      {ops.map((o, i) => <Cartao key={'o' + i} lado={ladoO} x={xO(i)} y={yO} escala={spring({ frame: frame - 12 - i * 5, fps, config: { damping: 13 } })} anel={i === certa && frame >= tToque ? '#34C759' : undefined} opacidade={i !== certa && frame >= tToque ? 0.45 : 1}><Fig spec={o} lado={ladoO * 0.78} /></Cartao>)}
      {contados >= total ? <Dedo x={entre(frame, t0 + total * passo, tToque - 4, width * 0.8, xO(certa))} y={entre(frame, t0 + total * passo, tToque - 4, height * 0.96, yO + 10)} aperto={toque} opacidade={interpolate(frame, [tToque + 10, tToque + 18], [1, 0], clamp)} /> : null}
    </>
  );
};

/** montar: as peças certas saem da bandeja e ocupam as casas, na ordem. */
const Montagem = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const alvo = exemplo.alvo ?? [], extras = exemplo.extras ?? [];
  const bandeja = [...extras.map((t) => ({ t, casa: -1 })), ...alvo.map((t, casa) => ({ t, casa }))].sort((a, b) => ((a.casa * 7 + 3) % 5) - ((b.casa * 7 + 3) % 5));
  const lado = Math.min(140, (width - 120) / Math.max(bandeja.length, alvo.length, 1) - 20);
  const xC = (i: number) => width / 2 + (i - (alvo.length - 1) / 2) * (lado + 18), yC = height * 0.42;
  const xB = (i: number) => width / 2 + (i - (bandeja.length - 1) / 2) * (lado + 18), yB = height * 0.78;
  const fig = exemplo.estimulo?.[0];
  const peca = (t: string, x: number, y: number, escala: number, certo: boolean, k: string) => (
    <div key={k} style={{ position: 'absolute', left: x - lado / 2, top: y - lado / 2, width: lado, height: lado, borderRadius: lado * 0.2, background: '#fff', boxShadow: certo ? '0 0 0 6px #34C759, 0 8px 20px rgba(0,0,0,.12)' : '0 6px 18px rgba(0,0,0,.12)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: lado * (t.length > 2 ? 0.34 : 0.44), color: '#1C1C1E', transform: `scale(${escala})` }}>{t}</div>
  );
  return (
    <>
      {fig ? <div style={{ position: 'absolute', left: width / 2 - 55, top: height * 0.04 }}><Fig spec={fig} lado={110} /></div> : null}
      {alvo.map((_, i) => <div key={'c' + i} style={{ position: 'absolute', left: xC(i) - lado / 2, top: yC - lado / 2, width: lado, height: lado, borderRadius: lado * 0.2, border: `5px dashed ${cor}`, boxSizing: 'border-box', background: 'rgba(255,255,255,.6)' }} />)}
      {bandeja.map((p, i) => {
        const entra = spring({ frame: frame - 6 - i * 4, fps, config: { damping: 13 } });
        if (p.casa < 0) return peca(p.t, xB(i), yB, entra, false, 'b' + i);
        const t0 = D * (0.26 + (p.casa * 0.5) / Math.max(alvo.length, 1)), t1 = t0 + (D * 0.36) / Math.max(alvo.length, 1);
        const x = entre(frame, t0, t1, xB(i), xC(p.casa)), y = entre(frame, t0, t1, yB, yC);
        return (
          <div key={'b' + i}>
            {peca(p.t, x, y, entra, frame > t1, 'p')}
            <Dedo x={x + 22} y={y + 30} aperto={frame >= t0 - 4 && frame <= t1 ? 0.5 : 0} opacidade={interpolate(frame, [t0 - 12, t0 - 4, t1, t1 + 8], [0, 1, 1, 0], clamp)} />
          </div>
        );
      })}
    </>
  );
};

/** grade (sudoku): toca na casa vazia e depois na figura que ainda não apareceu na linha nem na coluna. */
const Quadro = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames: D } = useVideoConfig();
  const linhas = exemplo.quadro ?? [], n = linhas.length, ops = exemplo.opcoes ?? [], certa = exemplo.certa ?? 0;
  const cel = Math.min(120, (height * 0.56) / Math.max(n, 1)), ox = width / 2 - (n * cel) / 2, oy = height * 0.06;
  let vazia: [number, number] = [0, 0];
  linhas.forEach((l, i) => l.forEach((c, j) => { if (!c) vazia = [i, j]; }));
  const cx = ox + vazia[1] * cel + cel / 2, cy = oy + vazia[0] * cel + cel / 2;
  const ladoO = 120, xO = (i: number) => width / 2 + (i - (ops.length - 1) / 2) * (ladoO + 24), yO = height * 0.82;
  const t1 = D * 0.4, t2 = D * 0.7;
  const posto = frame >= t2 + 6;
  return (
    <>
      {linhas.flatMap((l, i) => l.map((c, j) => {
        const aqui = i === vazia[0] && j === vazia[1], mesma = !aqui && (i === vazia[0] || j === vazia[1]) && frame > D * 0.14 && frame < t1;
        return (
          <div key={`${i}-${j}`} style={{ position: 'absolute', left: ox + j * cel + 4, top: oy + i * cel + 4, width: cel - 8, height: cel - 8, borderRadius: 18, background: '#fff', display: 'grid', placeItems: 'center',
            boxShadow: aqui && frame >= t1 ? `0 0 0 6px ${posto ? '#34C759' : cor}` : mesma ? `0 0 0 4px color-mix(in srgb, ${cor} 55%, #fff)` : '0 2px 8px rgba(0,0,0,.08)', transform: `scale(${spring({ frame: frame - (i * n + j) * 2, fps, config: { damping: 14 } })})` }}>
            {aqui ? (posto ? <Fig spec={ops[certa]} lado={cel * 0.66} /> : null) : <Fig spec={c} lado={cel * 0.66} />}
          </div>
        );
      }))}
      {ops.map((o, i) => <Cartao key={i} lado={ladoO} x={xO(i)} y={yO} escala={spring({ frame: frame - 10 - i * 5, fps, config: { damping: 13 } })} anel={i === certa && frame >= t2 ? '#34C759' : undefined}><Fig spec={o} lado={ladoO * 0.76} /></Cartao>)}
      <Dedo x={frame < t1 + 10 ? entre(frame, t1 - 18, t1 - 4, width * 0.8, cx + 16) : entre(frame, t1 + 10, t2 - 4, cx + 16, xO(certa) + 10)} y={frame < t1 + 10 ? entre(frame, t1 - 18, t1 - 4, height * 0.96, cy + 20) : entre(frame, t1 + 10, t2 - 4, cy + 20, yO + 12)}
        aperto={Math.max(interpolate(frame, [t1 - 4, t1, t1 + 8], [0, 1, 0], clamp), interpolate(frame, [t2 - 4, t2, t2 + 8], [0, 1, 0], clamp))} opacidade={interpolate(frame, [t1 - 22, t1 - 16, t2 + 10, t2 + 18], [0, 1, 1, 0], clamp)} />
    </>
  );
};

/** traçar: o dedo sai da bolinha verde e segue o caminho pontilhado, um traço de cada vez. */
const Tracado = ({ exemplo, cor }: { exemplo: Exemplo; cor: string }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames: D } = useVideoConfig();
  const tracos = figuras()?.tracos(exemplo.forma ?? 'A') ?? [];
  const total = tracos.reduce((n, t) => n + t.length, 0) || 1;
  const k = Math.round(interpolate(frame, [D * 0.2, D * 0.86], [0, total], clamp));
  const esc = (height * 0.86) / 160, ox = width / 2 - 60 * esc, oy = height * 0.07;
  let resto = k, ponta: number[] | null = null;
  const feitos = tracos.map((t) => { const n = Math.max(0, Math.min(t.length, resto)); resto -= n; if (n > 0 && n < t.length) ponta = t[n - 1]; return t.slice(0, n); });
  const atual = tracos.find((_, i) => feitos[i].length < tracos[i].length);
  const inicio = atual ? atual[0] : null;
  const d = (pts: number[][]) => (pts.length ? 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L') : '');
  const dedo = ponta ?? inicio;
  return (
    <>
      <svg width={120 * esc} height={160 * esc} viewBox="0 0 120 160" style={{ position: 'absolute', left: ox, top: oy }}>
        {tracos.map((t, i) => <path key={'g' + i} d={d(t)} stroke="#EDEDF2" strokeWidth={22} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
        {tracos.map((t, i) => <path key={'p' + i} d={d(t)} stroke="#C7C7CC" strokeWidth={3.6} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="0.1 8" />)}
        {feitos.map((t, i) => (t.length > 1 ? <path key={'f' + i} d={d(t)} stroke={cor} strokeWidth={14} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null))}
        {inicio && !ponta ? <circle cx={inicio[0]} cy={inicio[1]} r={9} fill="#34C759" stroke="#fff" strokeWidth={3} /> : null}
      </svg>
      {dedo && k < total ? <Dedo x={ox + dedo[0] * esc + 14} y={oy + dedo[1] * esc + 18} aperto={0.5} opacidade={interpolate(frame, [D * 0.1, D * 0.18], [0, 1], clamp)} /> : null}
    </>
  );
};

export const MECANICAS_COM_AULA = ['tocar', 'sequencia', 'classificar', 'ligar', 'memoria', 'programar', 'contar', 'montar', 'grade', 'tracar'];

export const Aula = ({ mecanica, exemplo, cor }: AulaProps) => (
  <Palco cor={cor}>
    {mecanica === 'tracar' ? <Tracado exemplo={exemplo} cor={cor} />
      : mecanica === 'contar' ? <Contagem exemplo={exemplo} cor={cor} />
      : mecanica === 'montar' ? <Montagem exemplo={exemplo} cor={cor} />
      : mecanica === 'grade' ? <Quadro exemplo={exemplo} cor={cor} />
      : mecanica === 'classificar' ? <Arrasto exemplo={exemplo} cor={cor} />
      : mecanica === 'ligar' ? <Ligar exemplo={exemplo} cor={cor} />
        : mecanica === 'memoria' ? <Cartas exemplo={exemplo} cor={cor} />
          : mecanica === 'programar' ? <Caminho exemplo={exemplo} cor={cor} />
            : <Escolha exemplo={exemplo} cor={cor} />}
  </Palco>
);

// Ponte entre o motor do jogo (public/motor.js) e as animações Remotion. O motor chama window.GutAnim quando
// existe; se este arquivo ainda não carregou ou falhar, o jogo segue sem animação.
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Player, type PlayerRef } from '@remotion/player';
import { Abertura, Aula, Comemoracao, MECANICAS_COM_AULA, type AulaProps, type Spec } from './Cenas';

type Categoria = { id: string; nome: string; cor: string; topo: string; icone: string };
declare global {
  interface Window {
    GutFiguras?: { svg(spec: Spec): string; leo(classe?: string): string; categorias(): Categoria[]; tracos(forma: string): number[][][] };
    GutAnim?: typeof GutAnim;
  }
}

const comum = { fps: 30, autoPlay: true, controls: false, clickToPlay: false, acknowledgeRemotionLicense: true, numberOfSharedAudioTags: 0, initiallyMuted: true, style: { width: '100%', height: '100%' } } as const;

/** Raízes React abertas. As que ficaram em telas já desmontadas pelo motor são encerradas a cada nova animação. */
const abertas = new Map<Element, Root>();
function montar(el: Element, no: ReactNode) {
  for (const [alvo, raiz] of abertas) if (!alvo.isConnected) { try { raiz.unmount(); } catch { /* já encerrada */ } abertas.delete(alvo); }
  const raiz = createRoot(el);
  abertas.set(el, raiz);
  raiz.render(no);
  return () => { try { raiz.unmount(); } catch { /* já encerrada */ } abertas.delete(el); };
}

const GutAnim = {
  /** Mecânicas que têm aulinha animada. */
  mecanicas: MECANICAS_COM_AULA,

  /** Abertura: o Léo e os ícones dos módulos em órbita. Fica em laço enquanto a tela inicial estiver aberta. */
  abertura(el: Element) {
    return montar(el, <Player component={Abertura} durationInFrames={600} compositionWidth={900} compositionHeight={520} loop {...comum} />);
  },

  /** Comemoração da figurinha: raios e confete, uma vez. */
  comemoracao(el: Element, cor: string) {
    return montar(el, <Player component={Comemoracao} inputProps={{ cor }} durationInFrames={100} compositionWidth={600} compositionHeight={600} {...comum} />);
  },

  /** Aulinha: demonstração animada de um exemplo. "fim" resolve quando a animação termina. */
  aula(el: Element, dados: AulaProps & { segundos: number }) {
    const quadros = Math.round(Math.max(4, dados.segundos) * 30);
    let terminou: () => void = () => { };
    const fim = new Promise<void>((ok) => { terminou = ok; });
    const reserva = window.setTimeout(terminou, quadros * (1000 / 30) + 2500);
    const ligar = (p: PlayerRef | null) => {
      if (!p) return;
      p.addEventListener('ended', () => terminou());
      window.setTimeout(() => { try { if (p.getCurrentFrame() === 0 && !p.isPlaying()) p.play(); } catch { /* segue sem animação */ } }, 900);
    };
    const desmontar = montar(el, <Player ref={ligar} component={Aula} inputProps={{ mecanica: dados.mecanica, exemplo: dados.exemplo, cor: dados.cor }} durationInFrames={quadros} compositionWidth={960} compositionHeight={600} {...comum} />);
    return { fim, parar() { window.clearTimeout(reserva); terminou(); desmontar(); } };
  },
};

window.GutAnim = GutAnim;
window.dispatchEvent(new Event('gutanim-pronto'));

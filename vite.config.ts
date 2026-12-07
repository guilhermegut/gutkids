import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { montarDados } from './scripts/dados.mjs';

/* O motor do jogo (public/motor.js) lê o conteúdo e o índice da narração de dois blocos JSON na página.
   Este plugin monta os blocos a partir de conteudo/*.json e narracao/clips/ e copia os pacotes de áudio. */
function dadosDoJogo(): Plugin {
  let dados: Awaited<ReturnType<typeof montarDados>>;
  return {
    name: 'gutkids-dados',
    async buildStart() { dados = await montarDados(); },
    transformIndexHtml(html) {
      return html
        .replace('<!--GUTKIDS:DADOS-->', dados.blocos)
        .replaceAll('%GUTKIDS_VERSAO%', dados.versao)
        .replaceAll('%GUTKIDS_AUDIO%', dados.audio);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/audio\/([\w-]+)\.mp3/.exec(req.url || '');
        const p = m && dados?.pacotes.get(m[1]);
        if (!p) return next();
        res.setHeader('Content-Type', 'audio/mpeg');
        res.end(p);
      });
    },
    generateBundle() {
      for (const [nome, bytes] of dados.pacotes) this.emitFile({ type: 'asset', fileName: `audio/${nome}.mp3`, source: bytes });
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: dados.sw });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), dadosDoJogo()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 2000 },
});

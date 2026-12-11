# Aprender brincando (GutKids)

Jogo educativo em português do Brasil para crianças de 4 a 8 anos, jogado no iPad, com o coelho Léo. São 9 módulos (Alfabetização, Matemática, Animais, Português, Lógica, Astronomia, O mundo, O Brasil e Inglês), 3 faixas de idade (4–5, 6–7 e 8 anos), 216 atividades e 797 rodadas. A criança ouve a instrução, joga tocando, arrastando, ligando, traçando ou programando um caminho, e ganha figurinhas.

Endereço do jogo: `https://guilhermegut.github.io/gutkids/`. No iPad, abra no Safari e use Compartilhar → Adicionar à Tela de Início para instalar como app; depois de aberto uma vez, ele funciona sem internet (a narração é baixada na área dos responsáveis).

## Rodar

```
npm install
npm run dev        # servidor local
npm run build      # site estático em dist/
npm run teste      # abre as 216 atividades num Chrome sem janela e confere que todas montam
```

## Publicação

O workflow `.github/workflows/pages.yml` gera o site, roda o teste de navegador e publica no GitHub Pages a cada push na branch `main`. No repositório, em Settings → Pages, a origem deve ser "GitHub Actions".

## Narração na voz do autor

As falas são gravadas na voz clonada "Guilherme" (ElevenLabs). O workflow "Gravar narração" (rodado à mão em Actions) lê do próprio jogo a lista de falas (3.460 falas, cerca de 98 mil caracteres), grava só as que ainda não existem e guarda cada uma em `narracao/clips/`. Ele precisa do segredo `ELEVENLABS_API_KEY` (Settings → Secrets and variables → Actions); a chave nunca fica no repositório. Use a opção "Só estimar" para ver quantas falas e caracteres faltam sem gastar créditos, e "filtro" (por exemplo `log`) para gravar um módulo de cada vez.

Sem falas gravadas, o jogo fala com a voz do aparelho. Quando um texto do conteúdo muda, só aquela fala é regravada na rodada seguinte.

## Fotos reais

`fotos/fontes.json` lista as figuras que devem aparecer como foto (planetas e fauna brasileira, no primeiro lote). O workflow "Baixar fotos" encontra a imagem principal de cada item no Wikidata ou na Wikipédia em português, confere a licença na ficha do Wikimedia Commons (só domínio público e Creative Commons livres), recorta e grava o crédito em `fotos/creditos.json`. Os créditos aparecem na área dos responsáveis, e `fotos/conferencia.html`, no site, mostra todas as fotos para conferência humana. Sem foto, o jogo usa o desenho.

## Conteúdo

Cada módulo é um arquivo em `conteudo/` (por exemplo `conteudo/logica.json`), editável sem programar; `conteudo/_guia.json` explica os campos. O campo `revisar` marca o que ainda depende de validação de um pedagogo ou professor. O campo `aula` (opcional) define a aulinha da atividade: o que o Léo diz e o exemplo que ele resolve na animação. Os critérios didáticos estão em `docs/didatica.md`.

## Estrutura

```
conteudo/          atividades por módulo (JSON)
public/motor.js    motor do jogo: telas, mecânicas, voz, progresso, área dos responsáveis
public/figuras.js  figuras novas: planetas, mapas reais, peças de lógica, balança, cubos, monstrinhos
public/geo.js      contornos reais (gerado por scripts/gerar-geo.mjs)
src/anim/          animações Remotion: abertura, comemoração e aulinhas
src/estilo.css     tema original; src/novo.css, ajustes desta versão
scripts/           montagem dos dados, teste de navegador, narração, fotos, ícones
narracao/          falas gravadas (clips) e o manifesto
fotos/             lista das fotos e créditos
```

## Licenças e créditos

Contornos dos continentes: Natural Earth, domínio público, via `world-atlas` (ISC). Contornos dos estados do Brasil: `@svg-maps/brazil` (CC BY 4.0), simplificados e agrupados por região. Fonte Nunito (SIL OFL 1.1). Fotos: ver `fotos/creditos.json`.

Remotion é usado sob a licença gratuita para pessoas físicas e equipes de até 3 pessoas. Se o projeto passar a ser de uma empresa com 4 ou mais pessoas, é preciso a licença de empresa.

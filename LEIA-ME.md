# Busca Preço

Busca o **ASUS TUF A16 (FA607NUQ)** e o **TUF F16 (FX607VU)** com **RTX 4050 e 16GB** no Google Shopping e mostra onde está mais barato.

Site: https://artur-brasileiro.github.io/busca-preco/

## Como funciona

O GitHub Pages só serve arquivos e não roda código no servidor. Por isso quem faz a busca é o **GitHub Actions** (`.github/workflows/buscar.yml` → `scripts/buscar.mjs`), em 3 partes:

1. **Coletores** trazem ofertas no mesmo formato:
   - **Google Shopping** (`lib/google.mjs`): busca as fichas do Google e abre cada uma com a *Immersive Product API* da SerpAPI. Assim cada loja aparece com o título e o link do próprio anúncio, o preço à vista (campo `total`) e o parcelado (parcela × vezes).
   - **Lojas diretas** (`lib/lojas.mjs` + `lista.json`): visita anúncios exatos e lê o preço no Pix e o parcelado direto da página. Hoje só **KaBuM!** e **Fast Shop** deixam o robô ler. Magalu, Casas Bahia, Pichau, Amazon e Mercado Livre bloqueiam, mas entram pelo Google.
2. **Juiz** (`lib/versoes.mjs`): confere o código da versão no anúncio da loja.
   - ✅ Verificado: **RL019W / RL167** (A16 16GB) ou **RL053W / RL385 / RL007W** (F16 16GB).
   - ❌ Descartado: **RL035 / RL054 / RL008** (8GB), RAM diferente, V16, acessórios, usados, lojas estrangeiras e esgotados.
   - ❔ "Não confirmado": diz 16GB mas não tem código. Aparece separado na página.
   - **Telegram** (`lib/telegram.mjs` + `canais.json`): lê a versão web pública dos canais (`t.me/s/<canal>`) a cada 30 minutos (`.github/workflows/telegram.yml`), pega as mensagens dos últimos 7 dias que falam do TUF A16/F16 e extrai preço, cupom e link. Não gasta cota. Para acrescentar um canal público, coloque o nome dele em `canais.json`. Para desligar, crie a variável `TELEGRAM_ATIVO` = `false`.
3. **Junção** (`lib/juntar.mjs`): uma oferta por loja e versão, com as verificadas primeiro.

Cada busca gasta cerca de **8 consultas** da SerpAPI: 2 buscas + até 3 fichas por modelo. Para gastar menos, crie a variável `MAX_FICHAS` (ex.: `2`) em *Settings → Variables* e passe-a no `buscar.yml`. Lojas diretas não gastam nada.

| Arquivo | O que é |
|---|---|
| `site/index.html` | a página |
| `lista.json` | anúncios exatos que o robô visita (cole novos aqui) |
| `lib/versoes.mjs` | versões aceitas e códigos descartados |
| `site/data/diagnostico.json` | o que cada fonte trouxe ou recusou, e por quê |
| `test/filtro.test.mjs` | testes (`node test/filtro.test.mjs`) |

## Configuração (uma vez só)

1. **Chave da SerpAPI:** em *Settings → Secrets and variables → Actions → New repository secret*, crie o segredo `SERPAPI_KEY`.
2. **Botão "Buscar agora":** na primeira vez que você clicar, o site pede um token do GitHub (fine-grained, só para o repositório `busca-preco`, com permissão **Actions: Read and write**). O token fica salvo só naquele navegador.

## Monitor + WhatsApp (depois)

O monitor roda sozinho às **9h e às 20h** e avisa no WhatsApp quando o preço ficar igual ou abaixo do seu alvo. Ele não repete o mesmo aviso no mesmo dia, mas avisa de novo se o preço cair mais.

1. **CallMeBot:** abra https://www.callmebot.com/blog/free-api-whatsapp-messages/, salve o número do bot nos seus contatos e mande para ele `I allow callmebot to send me messages`. Ele responde com a sua apikey.
2. Em *Settings → Secrets and variables → Actions*:
   - Na aba **Secrets**, crie `WHATSAPP_NUMERO` (ex.: `+5562999999999`) e `CALLMEBOT_APIKEY`.
   - Na aba **Variables**, crie `MONITOR_ATIVO` = `true` e `ALERTA_PRECO` = `6500` (o seu alvo).

Para desligar, mude `MONITOR_ATIVO` para `false`. São 4 consultas por dia, cerca de 120 por mês, além das suas buscas manuais. Confira se cabe no seu plano da SerpAPI.

Com o monitor ligado, o Telegram também avisa no WhatsApp quando uma promoção nova ficar abaixo do alvo, uma vez por mensagem. Isso vale para as verificadas e para as que dizem 16GB sem o código.

## Se algo der errado
- **Mensagem de erro no site:** a chave acabou, está errada, ou o limite do mês estourou. Confira no painel da SerpAPI.
- **"A busca falhou no GitHub":** clique em "Ver detalhes" para abrir o log na aba Actions.
- **Anúncio errado aparecendo, ou um certo sumindo:** abra `site/data/diagnostico.json` para ver o motivo e ajuste as listas em `lib/versoes.mjs`.
- **Os modelos mudaram** (ex.: RTX 5050): edite `VERSOES` e `MODELOS` em `lib/versoes.mjs`.
- **O preço do Google pode ser o do Pix ou o parcelado.** Confirme sempre na loja antes de comprar.

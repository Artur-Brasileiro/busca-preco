# Busca Preço

Busca o **ASUS TUF A16 (FA607NUQ)** e o **TUF F16 (FX607VU)** com **RTX 4050 e 16GB** no Google Shopping e mostra onde está mais barato.

Site: https://artur-brasileiro.github.io/busca-preco/

## Como funciona

O GitHub Pages só serve arquivos e não roda código no servidor. Por isso quem faz a busca é o **GitHub Actions**:

1. Você clica em **Buscar agora** no site, ou em **Run workflow** na aba Actions.
2. O workflow `.github/workflows/buscar.yml` roda o `scripts/buscar.mjs`, que consulta a SerpAPI (Google Shopping) com a sua chave guardada nos segredos do repositório.
3. O resultado vai para `site/data/precos.json` e `site/data/historico.json`, e o site é republicado.

Leva cerca de 1 a 2 minutos. Cada busca gasta **2 consultas** da SerpAPI, uma por modelo.

| Arquivo | O que é |
|---|---|
| `site/index.html` | a página |
| `lib/precos.mjs` | filtro e ordenação. **Para trocar os modelos, edite o objeto `MODELOS`** |
| `scripts/buscar.mjs` | a busca, o histórico e o aviso no WhatsApp |
| `test/filtro.test.mjs` | testes do filtro (`node test/filtro.test.mjs`) |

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

## Se algo der errado
- **Mensagem de erro no site:** a chave acabou, está errada, ou o limite do mês estourou. Confira no painel da SerpAPI.
- **"A busca falhou no GitHub":** clique em "Ver detalhes" para abrir o log na aba Actions.
- **Anúncio errado aparecendo, ou um certo sumindo:** ajuste `tituloServe()` / `EXCLUIR` em `lib/precos.mjs`.
- **Os modelos mudaram** (ex.: RTX 5050): edite `MODELOS` e o `/4050/` em `lib/precos.mjs`.
- **O preço do Google pode ser o do Pix ou o parcelado.** Confirme sempre na loja antes de comprar.

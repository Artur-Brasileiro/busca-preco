# Vigia de ofertas (Telegram → WhatsApp)

A cada 5 minutos, um robô no GitHub Actions lê canais **públicos** de promoção do Telegram. Quando aparece uma oferta da sua **lista de desejos**, ele te manda mensagem no **WhatsApp**.

```
canais.json ──► lê as mensagens novas (t.me/s/<canal>, sem login)
desejos.json ─► confere cada mensagem (palavras obrigatórias, proibidas, preço máximo)
                └─► bateu? ──► WhatsApp (CallMeBot) com preço, cupom, loja e link
```

## Configurar o aviso pelo Telegram (recomendado)

1. No Telegram, abra o **@BotFather**, mande `/newbot`, escolha um nome e um usuário terminado em `bot`. Ele responde com um **token**.
2. Abra o seu bot novo e mande `/start`.
3. No GitHub: **Settings → Secrets and variables → Actions → New repository secret** → nome `TELEGRAM_BOT_TOKEN`, valor = o token.
4. **Actions → Vigia de ofertas → Run workflow**, marque *Só mandar uma mensagem de teste* → **Run workflow**. Chega um "✅ Vigia de ofertas conectado!".

## Configurar o WhatsApp (opcional; o CallMeBot às vezes fica lotado)

1. Salve nos contatos do celular o número do CallMeBot que aparece em https://www.callmebot.com/blog/free-api-whatsapp-messages/
2. Mande para esse contato, pelo WhatsApp: `I allow callmebot to send me messages`
3. Ele responde com a sua **apikey**.
4. No GitHub, abra **Settings → Secrets and variables → Actions → New repository secret** e crie dois segredos:
   - `WHATSAPP_NUMERO`: seu número com +55 e DDD, ex.: `+5562999999999`
   - `CALLMEBOT_APIKEY`: a apikey que ele mandou

Para testar, abra **Actions → Vigia de ofertas → Run workflow**. O log mostra o que foi lido e se algum aviso saiu.

## Lista de desejos (`desejos.json`)

```json
[
  {
    "nome": "Notebook ASUS TUF Gaming F16 com RTX 5060",
    "precisa":   ["tuf", "f16 | fx608", "5060"],
    "proibido":  ["8gb ram", "ram 8gb", "rv261", "usado"],
    "precoMaximo": 9500,
    "confirmaSe": ["rv260w", "rv150w", "16gb"]
  }
]
```

- **precisa**: todas as palavras têm que aparecer. `a | b` quer dizer "a **ou** b".
- **proibido**: se qualquer uma aparecer, a mensagem é ignorada.
- **precoMaximo**: ignora ofertas mais caras. Se a mensagem não tiver preço, ele avisa mesmo assim.
- **precoMinimo** (opcional): ignora valores baixos, como acessórios.
- **confirmaSe** (opcional): se aparecer, o aviso diz "✓ bate com a configuração". Se não aparecer, diz "⚠ confira".
- **atencaoSe** (opcional): lista de `{ "termos": [...], "texto": "..." }`. Se algum termo aparecer, o aviso chega mesmo assim, mas com esse texto no lugar do "✓" (ex.: avisar que é a versão JMI, com tela de 144Hz).
- **precoBom** (opcional): ofertas até esse valor ganham "🔥 PREÇO BOM" no topo do aviso. Não bloqueia nada.

Maiúsculas, acentos e espaços não importam: "16 GB", "16gb" e "RTX4050" funcionam. Para vigiar outra coisa, acrescente outro bloco `{ ... }` na lista. Dá para editar direto no GitHub, pelo lápis ✏️.

## Canais (`canais.json`)

Lista com o nome de cada canal **público**, que é o que vem depois de `t.me/`:

```json
["qualnotebook", "jptechnotebooks"]
```

Funciona com qualquer canal que abra em `https://t.me/s/<nome>`. Grupos privados não funcionam neste modo.

## Como funciona por dentro

| Arquivo | O que faz |
|---|---|
| `.github/workflows/vigia.yml` | roda a cada 5 min (o GitHub às vezes atrasa para 10–15 min) |
| `scripts/vigia.mjs` | lê os canais, confere a lista e manda o WhatsApp |
| `lib/telegram.mjs` | lê a página do canal e extrai preço (Pix/parcelado), cupom, loja e link |
| `lib/desejos.mjs` | confere uma mensagem contra um desejo |
| `vigia/avisados.json` | mensagens já avisadas, para não repetir |
| `.github/workflows/manter-vivo.yml` | um commit por mês para o GitHub não pausar o robô |
| `test/vigia.test.mjs` | testes com mensagens reais dos canais (`node test/vigia.test.mjs`) |

- Só avisa mensagens das **últimas 6 horas**, no máximo 6 avisos por rodada.
- **Para pausar:** Actions → Vigia de ofertas → ⋯ → *Disable workflow*.
- **Para simular sem mandar WhatsApp:** envie o código para o ramo `teste`. O resultado fica em `vigia/teste.json` daquele ramo.

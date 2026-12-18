// O vigia: roda no GitHub Actions a cada 5 min.
// Lê os canais do canais.json, confere cada mensagem nova contra o desejos.json
// e manda aviso no WhatsApp (CallMeBot) quando bate.
//
// Modo teste (TESTE=1): olha os últimos 7 dias, NÃO manda WhatsApp e grava vigia/teste.json.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { baixarCanal, detalhesDaOferta } from "../lib/telegram.mjs";
import { prepararDesejo, conferir } from "../lib/desejos.mjs";
import { formatarReais } from "../lib/precos.mjs";

const RAIZ = new URL("../", import.meta.url);
const ler = async (caminho, padrao) => {
  try { return JSON.parse(await readFile(new URL(caminho, RAIZ), "utf8")); } catch { return padrao; }
};
const salvar = async (caminho, dados) => {
  await mkdir(new URL("vigia/", RAIZ), { recursive: true });
  await writeFile(new URL(caminho, RAIZ), JSON.stringify(dados, null, 2) + "\n");
};
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const TESTE = process.env.TESTE === "1";
// Só avisa mensagens recentes (o GitHub às vezes atrasa a rodada; 6h cobre isso com folga)
const JANELA_HORAS = TESTE ? 24 * 7 : Number(process.env.JANELA_HORAS || 6);
const MAX_AVISOS_POR_RODADA = 6;

async function enviarWhatsApp(texto) {
  const phone = process.env.WHATSAPP_NUMERO;
  const apikey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apikey) {
    console.log("⚠ WhatsApp não configurado (segredos WHATSAPP_NUMERO e CALLMEBOT_APIKEY).");
    return false;
  }
  const resp = await fetch(`https://api.callmebot.com/whatsapp.php?${new URLSearchParams({ phone, text: texto, apikey })}`);
  const corpo = await resp.text().catch(() => "");
  const ok = resp.ok && !/error|invalid|wrong/i.test(corpo.slice(0, 300));
  console.log(`CallMeBot: ${resp.status} ${ok ? "enviado" : "FALHOU: " + corpo.replace(/<[^>]+>/g, " ").slice(0, 160)}`);
  return ok;
}

// Aviso pelo Telegram: um bot seu (criado no @BotFather) te manda a mensagem.
// Segredo: TELEGRAM_BOT_TOKEN. O chat é descoberto sozinho depois que você manda /start pro bot.
async function enviarTelegram(texto) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim().replace(/^bot/i, "");
  if (!token) return false;
  const api = `https://api.telegram.org/bot${token}`;
  let chat = process.env.TELEGRAM_CHAT_ID || (await ler("vigia/telegram-chat.json", {})).id;
  if (!chat) {
    const eu = await fetch(`${api}/getMe`).then((x) => x.json()).catch((e) => ({ description: e.message }));
    if (!eu.ok) {
      console.log(`⚠ Telegram: o token foi recusado (${eu.description || "erro"}). Confira o segredo TELEGRAM_BOT_TOKEN: cole só o código que o BotFather mandou, sem espaços.`);
      return false;
    }
    const r = await fetch(`${api}/getUpdates`).then((x) => x.json()).catch(() => ({}));
    if (r.ok === false && /webhook/i.test(r.description || "")) await fetch(`${api}/deleteWebhook`);
    const u = (r.result || []).reverse().find((x) => (x.message || x.my_chat_member)?.chat?.type === "private");
    if (!u) {
      console.log(`⚠ Telegram: o token está certo (bot @${eu.result.username}), mas ainda não achei mensagem sua para ele. Abra https://t.me/${eu.result.username}, aperte "Iniciar" (ou mande /start) e rode de novo.`);
      return false;
    }
    const msg = u.message || u.my_chat_member;
    chat = msg.chat.id;
    await salvar("vigia/telegram-chat.json", { id: chat });
    console.log("Telegram: chat encontrado e guardado.");
  }
  const resp = await fetch(`${api}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: texto.replace(/\*/g, "") }),
  });
  const j = await resp.json().catch(() => ({}));
  console.log(`Telegram: ${j.ok ? "enviado" : "FALHOU " + (j.description || resp.status)}`);
  return !!j.ok;
}

async function enviarAviso(texto) {
  const tg = await enviarTelegram(texto);
  const wa = await enviarWhatsApp(texto);
  return tg || wa;
}

function montarAviso(desejo, o, conf) {
  const linhas = [`🔔 *${desejo.nome}*`];
  if (conf.precoBom) linhas.push(`🔥 PREÇO BOM: até ${formatarReais(desejo.precoBom)}`);
  linhas.push("", o.titulo);
  if (o.precoVista == null && o.precoParcelado != null) {
    linhas.push(`💰 ${formatarReais(o.precoParcelado)} em ${o.parcelamento || "parcelas"}`);
  } else if (o.preco != null) {
    let p = `💰 ${formatarReais(o.preco)}${o.vistaConfirmada ? " no Pix/à vista" : ""}`;
    if (o.precoParcelado && o.precoVista && o.precoParcelado > o.precoVista + 1) p += ` · ou ${formatarReais(o.precoParcelado)} em ${o.parcelamento}`;
    linhas.push(p);
  } else {
    linhas.push("💰 preço não identificado, confira na mensagem");
  }
  if (o.cupom) linhas.push(`🎟 Cupom: ${o.cupom}`);
  if (o.loja) linhas.push(`🏬 ${o.loja}`);
  if (conf.atencao?.length) for (const a of conf.atencao) linhas.push(a);
  else linhas.push(conf.confirmado ? "✓ bate com a configuração que você quer" : "⚠ confira a configuração antes de comprar");
  if (o.link) linhas.push(`🛒 ${o.link}`);
  linhas.push(`📣 ${o.post}`);
  return linhas.join("\n");
}

// ---------------------------------------------------------------
if (process.env.TESTAR_AVISO === "true") {
  const ok = await enviarAviso("✅ Vigia de ofertas conectado! Quando aparecer algo da sua lista de desejos nos canais, eu te aviso aqui.");
  console.log(ok ? "Aviso de teste enviado." : "Nenhum aviso configurado funcionou. Veja as mensagens acima.");
  process.exit(ok ? 0 : 1);
}
const canais = await ler("canais.json", []);
const desejos = (await ler(process.env.DESEJOS || "desejos.json", [])).map(prepararDesejo);
const avisados = await ler("vigia/avisados.json", []);
const limite = Date.now() - JANELA_HORAS * 3600_000;

const encontrados = [];
const relatorio = [];
for (const canal of canais) {
  const r = { canal, mensagens: 0, naJanela: 0 };
  try {
    const msgs = await baixarCanal(canal, TESTE ? 6 : 2);
    r.mensagens = msgs.length;
    if (TESTE) r.amostras = msgs.filter((m) => m.texto).slice(-4).map((m) => ({ post: m.post, texto: m.texto.slice(0, 500), links: m.links }));
    for (const m of msgs) {
      if (!m.data || Date.parse(m.data) < limite || !m.texto) continue;
      r.naJanela++;
      for (const d of desejos) {
        const o = { ...detalhesDaOferta(m, { precoMinimo: d.precoMinimo || 0 }), post: m.post, canal, data: m.data };
        const conf = conferir(d, m.texto, o.preco);
        if (conf.bate) encontrados.push({ desejo: d, oferta: o, conf, texto: m.texto });
      }
    }
  } catch (e) {
    r.erro = e.message;
  }
  relatorio.push(r);
  console.log(`@${canal}: ${r.mensagens} mensagens lidas, ${r.naJanela} nas últimas ${JANELA_HORAS}h${r.erro ? ` | ERRO ${r.erro}` : ""}`);
}

const novos = encontrados.filter((e) => !avisados.includes(`${e.oferta.post}|${e.desejo.nome}`));
console.log(`${encontrados.length} ofertas batem com a lista de desejos, ${novos.length} ainda não avisadas.`);

if (TESTE) {
  await salvar("vigia/teste.json", {
    data: new Date().toISOString(),
    relatorio,
    encontrados: encontrados.map((e) => ({ desejo: e.desejo.nome, ...e.oferta, confirmado: e.conf.confirmado, aviso: montarAviso(e.desejo, e.oferta, e.conf), texto: e.texto })),
  });
  for (const e of encontrados) console.log("\n" + montarAviso(e.desejo, e.oferta, e.conf));
  process.exit(0);
}

let enviados = 0;
for (const e of novos.slice(0, MAX_AVISOS_POR_RODADA)) {
  const texto = montarAviso(e.desejo, e.oferta, e.conf);
  console.log("\n" + texto);
  if (await enviarAviso(texto)) {
    avisados.push(`${e.oferta.post}|${e.desejo.nome}`);
    enviados++;
  }
  await dormir(3000); // o CallMeBot não gosta de mensagens em rajada
}
if (enviados) await salvar("vigia/avisados.json", avisados.slice(-500));
console.log(`${enviados} aviso(s) enviado(s).`);

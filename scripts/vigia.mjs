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

function montarAviso(desejo, o, conf) {
  const linhas = [`🔔 *${desejo.nome}*`, "", o.titulo];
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
  linhas.push(conf.confirmado ? "✓ bate com a configuração que você quer" : "⚠ confira a configuração antes de comprar");
  if (o.link) linhas.push(`🛒 ${o.link}`);
  linhas.push(`📣 ${o.post}`);
  return linhas.join("\n");
}

// ---------------------------------------------------------------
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
  if (await enviarWhatsApp(texto)) {
    avisados.push(`${e.oferta.post}|${e.desejo.nome}`);
    enviados++;
  }
  await dormir(3000); // o CallMeBot não gosta de mensagens em rajada
}
if (enviados) await salvar("vigia/avisados.json", avisados.slice(-500));
console.log(`${enviados} aviso(s) enviado(s).`);

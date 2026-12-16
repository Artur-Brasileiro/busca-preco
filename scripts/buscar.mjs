// Roda no GitHub Actions: junta todas as fontes, grava site/data/*.json
// e (se configurado) manda aviso no WhatsApp pelo CallMeBot.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { coletarGoogle } from "../lib/google.mjs";
import { coletarLojas } from "../lib/lojas.mjs";
import { juntarOfertas, precoReferencia } from "../lib/juntar.mjs";
import { formatarReais } from "../lib/precos.mjs";

const PASTA = new URL("../site/data/", import.meta.url);
const UM_DIA = 24 * 60 * 60 * 1000;

async function ler(caminho, padrao) {
  try { return JSON.parse(await readFile(caminho, "utf8")); } catch { return padrao; }
}
async function salvar(nome, dados) {
  await mkdir(PASTA, { recursive: true });
  await writeFile(new URL(nome, PASTA), JSON.stringify(dados, null, 2) + "\n");
}

async function enviarWhatsApp(texto) {
  const phone = process.env.WHATSAPP_NUMERO;
  const apikey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apikey) return console.log("WhatsApp não configurado."), false;
  const resp = await fetch(`https://api.callmebot.com/whatsapp.php?${new URLSearchParams({ phone, text: texto, apikey })}`);
  console.log("CallMeBot respondeu", resp.status);
  return resp.ok;
}

const agora = new Date().toISOString();
const monitor = { ativo: process.env.MONITOR_ATIVO === "true", alvo: Number(process.env.ALERTA_PRECO) || null };
const anterior = await ler(new URL("precos.json", PASTA), { ofertas: [] });
const erros = [];

// --- Coletor: lojas da lista (grátis) ---
const lista = await ler(new URL("../lista.json", import.meta.url), []);
const lojas = await coletarLojas(lista);
const lidas = lojas.diagnostico.filter((d) => !d.erro).length;
console.log(`Lojas diretas: ${lidas}/${lista.length} lidas`);
for (const d of lojas.diagnostico) console.log(`  ${d.erro ? "✗" : "✓"} ${d.loja} ${d.versao}: ${d.erro || `vista ${d.vista} | parcelado ${d.parcelado}`}`);

// --- Coletor: Google Shopping (gasta cota da SerpAPI) ---
let google = { ofertas: [], erros: [], consultas: 0 };
if (process.env.SERPAPI_KEY) {
  google = await coletarGoogle(process.env.SERPAPI_KEY, {
    maxFichasPorModelo: Number(process.env.MAX_FICHAS || 4),
  });
  erros.push(...google.erros);
  console.log(`Google: ${google.ofertas.length} ofertas, ${google.consultas} consultas na SerpAPI`);
} else {
  erros.push("SERPAPI_KEY não cadastrada: Google Shopping ficou de fora.");
}

const ofertas = juntarOfertas([lojas.ofertas, google.ofertas]);
const fontes = {
  lojas: { lidas, total: lista.length },
  google: { ofertas: google.ofertas.length, consultas: google.consultas },
};
const fichasGoogle = google.fichas || [];
await salvar("diagnostico.json", { data: agora, lojas: lojas.diagnostico, google: { ...fontes.google, fichas: fichasGoogle }, erros });

if (ofertas.length === 0) {
  await salvar("precos.json", { ...anterior, erros: erros.length ? erros : ["Nenhuma oferta encontrada."], tentativaEm: agora, monitor, fontes });
  process.exit(0);
}
await salvar("precos.json", { ofertas, erros, atualizadoEm: agora, monitor, fontes });

// --- Histórico: menor preço verificado de cada modelo ---
const menor = (m) => {
  const o = ofertas.find((x) => x.modelo === m && x.status === "verificado");
  return o ? { preco: precoReferencia(o), loja: o.loja } : null;
};
const caminhoHist = new URL("historico.json", PASTA);
const historico = await ler(caminhoHist, []);
historico.push({ data: agora, A16: menor("A16"), F16: menor("F16") });
await salvar("historico.json", historico.slice(-300));

// --- Alerta (só ofertas verificadas) ---
const melhor = ofertas.find((o) => o.status === "verificado");
if (monitor.ativo && monitor.alvo && melhor && precoReferencia(melhor) <= monitor.alvo) {
  const caminhoAlerta = new URL("alerta.json", PASTA);
  const ultimo = await ler(caminhoAlerta, null);
  const repetido = ultimo && precoReferencia(melhor) >= ultimo.preco && Date.now() - Date.parse(ultimo.data) < UM_DIA;
  if (!repetido) {
    const p = precoReferencia(melhor);
    const texto =
      `🔔 ${melhor.nomeVersao}\n${formatarReais(p)}${melhor.precoVista ? " à vista/Pix" : ""}` +
      `${melhor.precoParcelado ? ` · ${formatarReais(melhor.precoParcelado)} parcelado` : ""}\n` +
      `Loja: ${melhor.loja}\nSeu alvo: ${formatarReais(monitor.alvo)}\n${melhor.link || ""}`;
    if (await enviarWhatsApp(texto)) await salvar("alerta.json", { preco: p, data: agora });
  }
}

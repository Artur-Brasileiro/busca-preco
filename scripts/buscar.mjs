// Roda dentro do GitHub Actions: busca os preços, grava site/data/*.json
// e (se configurado) manda aviso no WhatsApp pelo CallMeBot.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { buscarOfertas, formatarReais } from "../lib/precos.mjs";

const PASTA = new URL("../site/data/", import.meta.url);
const UM_DIA = 24 * 60 * 60 * 1000;

async function ler(nome, padrao) {
  try {
    return JSON.parse(await readFile(new URL(nome, PASTA), "utf8"));
  } catch {
    return padrao;
  }
}
async function salvar(nome, dados) {
  await mkdir(PASTA, { recursive: true });
  await writeFile(new URL(nome, PASTA), JSON.stringify(dados, null, 2) + "\n");
}

async function enviarWhatsApp(texto) {
  const phone = process.env.WHATSAPP_NUMERO;
  const apikey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apikey) {
    console.log("WhatsApp não configurado (WHATSAPP_NUMERO / CALLMEBOT_APIKEY).");
    return false;
  }
  const params = new URLSearchParams({ phone, text: texto, apikey });
  const resp = await fetch(`https://api.callmebot.com/whatsapp.php?${params}`);
  console.log("CallMeBot respondeu", resp.status);
  return resp.ok;
}

const agora = new Date().toISOString();
const monitor = {
  ativo: process.env.MONITOR_ATIVO === "true",
  alvo: Number(process.env.ALERTA_PRECO) || null,
};
const anterior = await ler("precos.json", { ofertas: [] });

const apiKey = process.env.SERPAPI_KEY;
if (!apiKey) {
  await salvar("precos.json", {
    ...anterior,
    erros: ["Falta cadastrar o segredo SERPAPI_KEY no GitHub (veja o LEIA-ME)."],
    tentativaEm: agora,
    monitor,
  });
  console.log("Sem SERPAPI_KEY: nada a buscar.");
  process.exit(0);
}

const { ofertas, erros } = await buscarOfertas(["A16", "F16"], apiKey);
console.log(`${ofertas.length} ofertas encontradas`, erros.length ? `| erros: ${erros.join(" | ")}` : "");

if (ofertas.length === 0 && erros.length > 0) {
  // Busca falhou: mantém as ofertas antigas na página e mostra o erro
  await salvar("precos.json", { ...anterior, erros, tentativaEm: agora, monitor });
  process.exit(0);
}

await salvar("precos.json", { ofertas, erros, atualizadoEm: agora, monitor });

// Histórico do menor preço de cada modelo
const menor = (m) => {
  const o = ofertas.find((x) => x.modelo === m);
  return o ? { preco: o.preco, loja: o.loja } : null;
};
const historico = await ler("historico.json", []);
historico.push({ data: agora, A16: menor("A16"), F16: menor("F16") });
await salvar("historico.json", historico.slice(-300));

// Aviso no WhatsApp (só com o monitor ligado e um preço-alvo definido)
if (monitor.ativo && monitor.alvo && ofertas.length) {
  const melhor = ofertas[0];
  const ultimo = await ler("alerta.json", null);
  const repetido =
    ultimo && melhor.preco >= ultimo.preco && Date.now() - Date.parse(ultimo.data) < UM_DIA;
  if (melhor.preco <= monitor.alvo && !repetido) {
    const texto =
      `🔔 ${melhor.modeloNome} (RTX 4050, 16GB) por ${formatarReais(melhor.preco)}\n` +
      `Loja: ${melhor.loja}\nSeu alvo: ${formatarReais(monitor.alvo)}\n${melhor.link || ""}`;
    if (await enviarWhatsApp(texto)) await salvar("alerta.json", { preco: melhor.preco, data: agora });
  }
}

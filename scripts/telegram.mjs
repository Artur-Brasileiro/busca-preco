// Roda no GitHub Actions a cada 30 min (e junto com o "Buscar agora"):
// lê os canais do canais.json, grava site/data/telegram.json e avisa promoções abaixo do alvo.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { coletarTelegram } from "../lib/telegram.mjs";
import { enviarWhatsApp } from "../lib/avisos.mjs";
import { formatarReais } from "../lib/precos.mjs";

const PASTA = new URL("../site/data/", import.meta.url);
const ler = async (u, padrao) => { try { return JSON.parse(await readFile(u, "utf8")); } catch { return padrao; } };
const salvar = async (nome, dados) => {
  await mkdir(PASTA, { recursive: true });
  await writeFile(new URL(nome, PASTA), JSON.stringify(dados, null, 2) + "\n");
};

const canais = await ler(new URL("../canais.json", import.meta.url), []);
const { ofertas, diagnostico } = await coletarTelegram(canais, { dias: Number(process.env.TELEGRAM_DIAS || 7) });
for (const d of diagnostico) {
  console.log(`@${d.canal}: ${d.mensagens} mensagens lidas, ${d.sobreTuf} falam de TUF, ${d.ofertas} ofertas${d.erro ? ` | ERRO ${d.erro}` : ""}`);
}
for (const o of ofertas) console.log(`  ${o.status} ${o.modelo} ${o.versao || ""} ${o.loja} vista=${o.precoVista} parc=${o.precoParcelado} cupom=${o.cupom} ${o.post}`);

// Só regrava (e gera commit) quando as ofertas mudam
const anterior = await ler(new URL("telegram.json", PASTA), { ofertas: [] });
const falhouTudo = diagnostico.length > 0 && diagnostico.every((d) => d.erro);
if (!falhouTudo && JSON.stringify(anterior.ofertas) !== JSON.stringify(ofertas)) {
  await salvar("telegram.json", { canais, atualizadoEm: new Date().toISOString(), ofertas });
  console.log("telegram.json atualizado");
}
if (process.env.DIAGNOSTICO === "1") await salvar("telegram-diagnostico.json", { data: new Date().toISOString(), diagnostico, ofertas });

// Aviso: promoções novas (verificadas ou "diz 16GB") abaixo do alvo, uma vez por mensagem
const alvo = Number(process.env.ALERTA_PRECO);
if (process.env.MONITOR_ATIVO === "true" && alvo) {
  const caminho = new URL("alerta-telegram.json", PASTA);
  const avisados = await ler(caminho, []);
  for (const o of ofertas) {
    const preco = o.precoVista ?? o.precoParcelado;
    if (o.status === "incerto" || preco > alvo || avisados.includes(o.post)) continue;
    const texto =
      `📣 Telegram @${o.canal}\n${o.nomeVersao || o.titulo}\n${formatarReais(preco)}` +
      `${o.cupom ? ` (cupom ${o.cupom})` : ""} · ${o.loja}\n` +
      `${o.status === "verificado" ? "✓ versão 16GB confirmada" : "⚠ diz 16GB, confira o código"}\n${o.link || o.post}`;
    if (await enviarWhatsApp(texto)) avisados.push(o.post);
  }
  await salvar("alerta-telegram.json", avisados.slice(-200));
}

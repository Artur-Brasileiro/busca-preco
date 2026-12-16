// Lê canais PÚBLICOS do Telegram pela versão web (https://t.me/s/<canal>), sem login.
import { reaisParaNumero, lerParcelamento } from "./precos.mjs";
import { normalizar } from "./desejos.mjs";

const CABECALHOS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "Accept-Language": "pt-BR,pt;q=0.9",
};

const LOJAS_POR_DOMINIO = [
  [/meli\.la|mercadolivre|mercadolibre|mercado livre/, "Mercado Livre"],
  [/amzn\.|amazon/, "Amazon"],
  [/shopee/, "Shopee"],
  [/magazineluiza|magalu|maga\.lu/, "Magalu"],
  [/kabum/, "KaBuM!"],
  [/casasbahia|casas bahia/, "Casas Bahia"],
  [/aliexpress|s\.click/, "AliExpress"],
  [/pichau/, "Pichau"],
  [/terabyte/, "Terabyte"],
  [/fastshop|fast shop/, "Fast Shop"],
  [/americanas/, "Americanas"],
  [/carrefour/, "Carrefour"],
];
const NAO_LOJA = /(^|\.)(t\.me|telegram\.(org|me)|whatsapp\.com|youtube\.com|youtu\.be|instagram\.com|quenotebookcomprar\.com\.br)$/;

function decodificar(html) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

/** Quebra o HTML de t.me/s/<canal> em mensagens. */
export function lerMensagens(html, canal) {
  const msgs = [];
  for (const parte of html.split(/<div class="tgme_widget_message_wrap/).slice(1)) {
    const post = parte.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const data = parte.match(/<time[^>]*datetime="([^"]+)"/)?.[1] || null;
    const bloco = parte.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] || "";
    const links = [...parte.matchAll(/href="(https?:\/\/[^"]+)"/g)]
      .map((m) => m[1].replace(/&amp;/g, "&"))
      .filter((u) => {
        try { return !NAO_LOJA.test(new URL(u).hostname); } catch { return false; }
      });
    msgs.push({
      canal,
      id: Number(post.split("/").pop()),
      post: `https://t.me/${post}`,
      data,
      texto: decodificar(bloco).trim(),
      links: [...new Set(links)],
    });
  }
  return msgs;
}

/** Baixa as últimas mensagens de um canal (cada página tem ~20). */
export async function baixarCanal(canal, paginas = 2) {
  const todas = [];
  let antes = null;
  for (let p = 0; p < paginas; p++) {
    const resp = await fetch(`https://t.me/s/${canal}${antes ? `?before=${antes}` : ""}`, {
      headers: CABECALHOS,
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const msgs = lerMensagens(await resp.text(), canal);
    if (!msgs.length) break;
    todas.push(...msgs);
    antes = Math.min(...msgs.map((m) => m.id));
  }
  return todas;
}

// Números de dinheiro: "R$ 6.649", "R$ 6839", "6949 REAIS", "POR: 6949", "OU 7699 EM ATE 12X"
const NUM = String.raw`(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d{3,6}(?:,\d{2})?)`;
const PADROES_DINHEIRO = [
  new RegExp(String.raw`R\$\s?` + NUM, "gi"),
  new RegExp(NUM + String.raw`\s*reais`, "gi"),
  new RegExp(String.raw`\bpor\s*:?\s*(?:✅\s*)?` + NUM, "gi"),
  new RegExp(String.raw`\bou\s+` + NUM + String.raw`(?=\s+(?:reais\s+)?em\s)`, "gi"),
];

function valoresDinheiro(texto) {
  const achados = new Map();
  for (const re of PADROES_DINHEIRO) {
    for (const m of texto.matchAll(re)) {
      const ini = m.index + m[0].lastIndexOf(m[1]);
      if (!achados.has(ini)) achados.set(ini, { valor: reaisParaNumero(m[1]), ini, fim: ini + m[1].length });
    }
  }
  return [...achados.values()].sort((a, b) => a.ini - b.ini).map((v) => {
    const antes = texto.slice(Math.max(0, v.ini - 25), v.ini).toLowerCase();
    const depois = texto.slice(v.fim, v.fim + 45).toLowerCase();
    const linhaDepois = depois.split("\n")[0];
    return {
      ...v,
      antigo: /\bde\s*(r\$)?\s*$/.test(antes), // "de R$ 6839" = preço antigo
      parcela: /\d{1,2}\s?x\s?(de\s*)?(r\$)?\s*$/.test(antes), // "10x de R$ 349"
      totalParcelado: /^\s*(reais)?\s*(\([^)]*\))?\s*(em|no)\s*(at[eé]\s*)?\d{1,2}\s?x/.test(depois),
      vista: /pix|[àa] vista/.test(linhaDepois) || /(pix|[àa] vista)[^\n]{0,15}$/.test(antes),
    };
  });
}

const NAO_E_CUPOM = new Set(["ESPECIAL", "ANUNCIO", "DESCONTO", "LOJA", "PRIME", "LINK", "AQUI", "SITE", "PRODUTO"]);
function acharCupom(texto) {
  const candidatos = [
    ...[...texto.matchAll(/cupo[mn]s?\s*:?\s*[“"']?([A-Za-z0-9_-]{4,})/gi)].map((m) => m[1]),
    ...[...texto.matchAll(/(?:c[óo]digo|cupo[mn])[^\n]*\n+\s*([A-Z0-9_-]{4,})\s*(?:\n|$)/gi)].map((m) => m[1]),
  ];
  return candidatos.find((c) => /^[A-Z0-9][A-Z0-9_-]{3,}$/.test(c) && /[A-Z]/.test(c) && !NAO_E_CUPOM.has(c)) || null;
}

/** Tira preço à vista/Pix, parcelado, cupom e loja do texto da mensagem. */
export function detalhesDaOferta(msg, { precoMinimo = 0 } = {}) {
  const texto = msg.texto;
  const ok = (v) => v != null && v > 0 && v >= precoMinimo;
  const valores = valoresDinheiro(texto).filter((v) => ok(v.valor) || v.parcela);

  const vista = valores.find((v) => v.vista && !v.antigo && !v.parcela && ok(v.valor));
  const parc = lerParcelamento(texto);
  const totalParc = valores.find((v) => v.totalParcelado && !v.antigo && ok(v.valor));
  let precoVista = vista?.valor ?? null;
  let precoParcelado = totalParc?.valor ?? (parc && ok(parc.total) ? parc.total : null);
  let parcelamento = parc ? `${parc.vezes}x de R$ ${parc.parcela.toFixed(2).replace(".", ",")}` : null;
  if (!parcelamento && totalParc) {
    const vezes = texto.slice(totalParc.fim, totalParc.fim + 40).match(/(\d{1,2})\s?x/i)?.[1];
    if (vezes) parcelamento = `${vezes}x`;
  }
  if (precoVista == null) {
    // sem "Pix/à vista" escrito: o preço "por" (não antigo, não parcela) vale como preço da oferta
    const comum = valores.find((v) => !v.antigo && !v.parcela && !v.totalParcelado && ok(v.valor));
    if (comum) precoVista = comum.valor;
  }

  const link = msg.links[0] || null;
  const alvo = normalizar(`${link || ""} ${texto}`);
  const loja = LOJAS_POR_DOMINIO.find(([r]) => r.test(alvo))?.[1] || null;
  const linhas = texto.split("\n").map((l) => l.trim());
  const titulo =
    linhas.find((l) => l.startsWith("💻")) ||
    linhas
      .find((l) => l.length > 12 && /[a-z]{3,}/i.test(l) && !/^(parcelado|apenas|cupom|resgate|💳|🔖)/i.test(l) && !/^[=\-_]+$/.test(l)) ||
    texto.slice(0, 100);

  return {
    titulo: titulo.replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 140),
    precoVista,
    vistaConfirmada: !!vista,
    precoParcelado,
    parcelamento,
    preco: precoVista ?? precoParcelado ?? null,
    cupom: acharCupom(texto),
    link,
    loja,
  };
}

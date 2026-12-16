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

/** Tira preço à vista/Pix, parcelado, cupom e loja do texto da mensagem. */
export function detalhesDaOferta(msg, { precoMinimo = 0 } = {}) {
  const texto = msg.texto;
  const ok = (v) => v != null && v > 0 && v >= precoMinimo;
  const valores = [...texto.matchAll(/R\$\s?([\d.]+(?:,\d{2})?)/g)].map((m) => reaisParaNumero(m[1])).filter(ok);

  const pix =
    texto.match(/R\$\s?([\d.]+(?:,\d{2})?)[^\n]{0,40}?(pix|[àa] vista)/i) ||
    texto.match(/(?:pix|[àa] vista)[^\n]{0,30}?R\$\s?([\d.]+(?:,\d{2})?)/i);
  let precoVista = pix ? reaisParaNumero(pix[1]) : null;
  if (!ok(precoVista)) precoVista = null;

  const parc = lerParcelamento(texto);
  const precoParcelado = parc && ok(parc.total) ? parc.total : null;
  if (!precoVista && valores.length) {
    const menor = Math.min(...valores);
    if (!precoParcelado || menor < precoParcelado - 1) precoVista = menor;
  }

  const cupom = texto.match(/cupo[mn]s?\s*:?\s*[“"']?([A-Z0-9_-]{4,})/i)?.[1] || null;
  const link = msg.links[0] || null;
  const alvo = normalizar(`${link || ""} ${texto}`);
  const loja = LOJAS_POR_DOMINIO.find(([r]) => r.test(alvo))?.[1] || null;
  const titulo = texto.split("\n").map((l) => l.trim()).find((l) => l.length > 15) || texto.slice(0, 100);

  return {
    titulo: titulo.slice(0, 140),
    precoVista,
    vistaConfirmada: !!pix,
    precoParcelado,
    parcelamento: parc ? `${parc.vezes}x de R$ ${parc.parcela.toFixed(2).replace(".", ",")}` : null,
    preco: precoVista ?? precoParcelado ?? null,
    cupom,
    link,
    loja,
  };
}

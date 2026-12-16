// Coletor 3: canais públicos do Telegram (versão web t.me/s/<canal>, sem login).
// Procura mensagens sobre o TUF A16/F16, passa pelo juiz e extrai preço, cupom e link.
import { MODELOS, julgar, normalizar } from "./versoes.mjs";
import { plausivel, lerParcelamento, reaisParaNumero } from "./precos.mjs";

const CABECALHOS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "Accept-Language": "pt-BR,pt;q=0.9",
};

const LOJAS_POR_DOMINIO = [
  [/meli\.la|mercadolivre|mercadolibre/, "Mercado Livre"],
  [/amzn\.|amazon/, "Amazon"],
  [/shopee/, "Shopee"],
  [/magazineluiza|magalu|maga\.lu/, "Magalu"],
  [/kabum/, "KaBuM!"],
  [/casasbahia/, "Casas Bahia"],
  [/aliexpress|s\.click/, "AliExpress"],
  [/pichau/, "Pichau"],
  [/terabyte/, "Terabyte"],
  [/fastshop/, "Fast Shop"],
  [/americanas/, "Americanas"],
];
const NAO_LOJA = /(^|\.)(t\.me|telegram\.|whatsapp\.com|youtube\.com|youtu\.be|instagram\.com|quenotebookcomprar\.com\.br)$/;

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

/** Quebra o HTML da página t.me/s/<canal> em mensagens. */
export function lerMensagens(html, canal) {
  const msgs = [];
  const partes = html.split(/<div class="tgme_widget_message_wrap/).slice(1);
  for (const parte of partes) {
    const post = parte.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const id = Number(post.split("/").pop());
    const data = parte.match(/<time[^>]*datetime="([^"]+)"/)?.[1] || null;
    const blocoTexto = parte.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] || "";
    const texto = decodificar(blocoTexto).trim();
    const links = [...parte.matchAll(/href="(https?:\/\/[^"]+)"/g)]
      .map((m) => m[1].replace(/&amp;/g, "&"))
      .filter((u) => {
        try { return !NAO_LOJA.test(new URL(u).hostname); } catch { return false; }
      });
    msgs.push({ canal, id, post: `https://t.me/${post}`, data, texto, links: [...new Set(links)] });
  }
  return msgs;
}

function lojaDoLink(link, texto) {
  const alvo = normalizar(`${link || ""} ${texto}`);
  const achada = LOJAS_POR_DOMINIO.find(([r]) => r.test(alvo));
  if (achada) return achada[1];
  try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return "Loja não informada"; }
}

/** Transforma uma mensagem sobre o TUF em oferta (ou null se não for do modelo certo). */
export function ofertaDaMensagem(msg) {
  const t = normalizar(msg.texto);
  if (!/\btuf\b/.test(t)) return null;
  const modelo = Object.keys(MODELOS).find((m) => MODELOS[m].padrao.test(t));
  if (!modelo) return null;
  const j = julgar(msg.texto, modelo);
  if (j.status === "descartar") return null;

  // Preços: à vista/Pix, parcelado e, se nada disso estiver claro, o menor "R$" plausível
  const valores = [...msg.texto.matchAll(/R\$\s?([\d.]+(?:,\d{2})?)/g)]
    .map((m) => reaisParaNumero(m[1]))
    .filter(plausivel);
  const pix = msg.texto.match(/R\$\s?([\d.]+(?:,\d{2})?)[^\n]{0,40}(pix|[àa] vista)/i) ||
    msg.texto.match(/(pix|[àa] vista)[^\n]{0,30}R\$\s?([\d.]+(?:,\d{2})?)/i);
  let precoVista = pix ? reaisParaNumero(pix[1].match(/\d/) ? pix[1] : pix[2]) : null;
  if (!plausivel(precoVista)) precoVista = null;
  const parc = lerParcelamento(msg.texto);
  const precoParcelado = parc && plausivel(parc.total) ? parc.total : null;
  if (!precoVista && valores.length) {
    const menor = Math.min(...valores);
    if (!precoParcelado || menor < precoParcelado - 1) precoVista = menor;
  }
  if (!precoVista && !precoParcelado) return null;

  const cupom = msg.texto.match(/cupo[mn]s?\s*:?\s*[“"']?([A-Z0-9_-]{4,})/i)?.[1] || null;
  const link = msg.links[0] || null;
  const titulo = msg.texto.split("\n").map((l) => l.trim()).find((l) => /tuf/i.test(l)) || msg.texto.slice(0, 120);

  return {
    fonte: "Telegram",
    canal: msg.canal,
    post: msg.post,
    data: msg.data,
    status: j.status,
    versao: j.versao?.id || null,
    nomeVersao: j.versao?.nome || null,
    modelo,
    loja: lojaDoLink(link, msg.texto),
    titulo: titulo.slice(0, 160),
    precoVista,
    vistaConfirmada: !!pix,
    precoParcelado,
    parcelamento: parc ? `${parc.vezes}x de R$ ${parc.parcela.toFixed(2).replace(".", ",")}` : null,
    cupom,
    link,
    texto: msg.texto.slice(0, 600),
  };
}

async function baixar(url) {
  const resp = await fetch(url, { headers: CABECALHOS, signal: AbortSignal.timeout(20000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.text();
}

/**
 * Lê as últimas mensagens de cada canal (algumas páginas para trás) e devolve as ofertas
 * de TUF dos últimos `dias`.
 */
export async function coletarTelegram(canais, { paginas = 6, dias = 7 } = {}) {
  const ofertas = [];
  const diagnostico = [];
  const limite = Date.now() - dias * 24 * 60 * 60 * 1000;
  for (const canal of canais) {
    const diag = { canal, mensagens: 0, sobreTuf: 0, ofertas: 0, maisAntiga: null, tuf: [] };
    try {
      let antes = null;
      for (let p = 0; p < paginas; p++) {
        const html = await baixar(`https://t.me/s/${canal}${antes ? `?before=${antes}` : ""}`);
        const msgs = lerMensagens(html, canal);
        if (!msgs.length) break;
        diag.mensagens += msgs.length;
        for (const m of msgs) {
          if (!diag.maisAntiga || (m.data && m.data < diag.maisAntiga)) diag.maisAntiga = m.data;
          const sobreTuf = /\btuf\b/i.test(m.texto);
          if (sobreTuf) diag.sobreTuf++;
          if (m.data && Date.parse(m.data) < limite) continue;
          const o = ofertaDaMensagem(m);
          if (o) { ofertas.push(o); diag.ofertas++; }
          if (sobreTuf) diag.tuf.push({ post: m.post, data: m.data, aceita: !!o, texto: m.texto.slice(0, 300) });
        }
        const maisAntiga = msgs.reduce((a, m) => (m.data && (!a || m.data < a.data) ? m : a), null);
        if (!maisAntiga || Date.parse(maisAntiga.data) < limite) break;
        antes = Math.min(...msgs.map((m) => m.id));
      }
    } catch (e) {
      diag.erro = e.message;
    }
    diagnostico.push(diag);
  }
  ofertas.sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  return { ofertas, diagnostico };
}

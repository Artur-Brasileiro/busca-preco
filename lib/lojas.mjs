// Coletor 2: visita direto os anúncios da lista.json e lê o preço à vista/Pix e o parcelado.
import { julgar, VERSOES } from "./versoes.mjs";
import { plausivel, lerParcelamento, reaisParaNumero } from "./precos.mjs";

const CABECALHOS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "Accept-Language": "pt-BR,pt;q=0.9",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

function textoVisivel(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

function jsonLd(html) {
  const blocos = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  const produtos = [];
  const visitar = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(visitar);
    if (/product/i.test([].concat(n["@type"]).join())) produtos.push(n);
    if (n["@graph"]) visitar(n["@graph"]);
  };
  for (const [, conteudo] of blocos) {
    try { visitar(JSON.parse(conteudo.trim())); } catch {}
  }
  return produtos[0] || null;
}

function titulo(html, produto) {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
  const t = html.match(/<title[^>]*>([^<]+)/i);
  return (produto?.name || og?.[1] || t?.[1] || "").trim();
}

// Procura "R$ X ... no Pix / à vista" e "R$ X ... à vista no PIX"
function precoVista(texto) {
  const padroes = [
    /R\$\s?([\d.]+,\d{2})\s*(?:(?!R\$)\S+\s){0,4}?(?:no|via|com|pelo)\s*pix/gi,
    /R\$\s?([\d.]+,\d{2})\s*(?:(?!R\$)\S+\s){0,3}?(?:a|à)\s*vista/gi,
    /(?:pix|a vista|à vista)(?:(?!\bou\b|R\$|\d+\s?x)[\s\S]){0,30}R\$\s?([\d.]+,\d{2})/gi,
  ];
  const achados = [];
  for (const p of padroes) for (const m of texto.matchAll(p)) {
    const v = reaisParaNumero(m[1]);
    if (plausivel(v)) achados.push(v);
  }
  return achados.length ? Math.min(...achados) : null;
}

function precoParcelado(texto) {
  const achados = [];
  for (const m of texto.matchAll(/(\d{1,2})\s?x\s?(?:de\s)?R\$\s?[\d.]+,\d{2}|R\$\s?[\d.]+,\d{2}\s*em\s*(?:at[eé]\s*)?\d{1,2}\s?x/gi)) {
    const p = lerParcelamento(m[0]);
    if (p && plausivel(p.total)) achados.push(p);
  }
  if (!achados.length) return null;
  // o parcelamento com mais vezes é o "preço cheio" anunciado
  return achados.sort((a, b) => b.vezes - a.vezes || a.total - b.total)[0];
}

export async function lerAnuncio(item) {
  const diag = { loja: item.loja, url: item.url, versao: item.versao };
  try {
    const ctrl = AbortSignal.timeout(20000);
    const resp = await fetch(item.url, { headers: CABECALHOS, redirect: "follow", signal: ctrl });
    diag.status = resp.status;
    const html = await resp.text();
    diag.bytes = html.length;
    if (!resp.ok) return { diag: { ...diag, erro: `HTTP ${resp.status}` } };

    const produto = jsonLd(html);
    const nome = titulo(html, produto);
    const texto = textoVisivel(html);
    const ofertaLd = [].concat(produto?.offers || [])[0];
    const precoLd = reaisParaNumero(ofertaLd?.price ?? ofertaLd?.lowPrice);
    const disponivel = !/OutOfStock|SoldOut|Discontinued/i.test(ofertaLd?.availability || "") &&
      !/produto (esgotado|indispon[ií]vel)|avise-me quando chegar/i.test(texto.slice(0, 20000));

    let vista = precoVista(texto);
    const parc = precoParcelado(texto);
    if (!vista && plausivel(precoLd) && (!parc || precoLd < parc.total)) vista = precoLd;
    const parcelado = parc?.total ?? (plausivel(precoLd) && precoLd !== vista ? precoLd : null);

    Object.assign(diag, { titulo: nome.slice(0, 160), jsonLd: !!produto, precoLd, vista, parcelado, disponivel });
    if (!disponivel) return { diag: { ...diag, erro: "indisponível" } };
    if (!vista && !parcelado) return { diag: { ...diag, erro: "não achei o preço na página" } };

    const versao = VERSOES.find((v) => v.id === item.versao);
    const j = julgar([nome, item.url], versao?.modelo);
    if (j.status === "descartar") return { diag: { ...diag, erro: `juiz descartou: ${j.motivo}` } };

    return {
      diag,
      oferta: {
        fonte: "Loja direta",
        status: "verificado", // o link da lista já é da versão exata
        versao: versao?.id || null,
        nomeVersao: versao?.nome || null,
        modelo: versao?.modelo,
        loja: item.loja,
        titulo: nome,
        precoVista: vista,
        vistaConfirmada: !!vista,
        precoParcelado: parcelado,
        parcelamento: parc ? `${parc.vezes}x de R$ ${parc.parcela.toFixed(2).replace(".", ",")}` : null,
        link: item.url,
      },
    };
  } catch (e) {
    return { diag: { ...diag, erro: e.name === "TimeoutError" ? "demorou demais" : e.message } };
  }
}

export async function coletarLojas(lista) {
  const resultados = await Promise.all(lista.map(lerAnuncio));
  return {
    ofertas: resultados.map((r) => r.oferta).filter(Boolean),
    diagnostico: resultados.map((r) => r.diag),
  };
}

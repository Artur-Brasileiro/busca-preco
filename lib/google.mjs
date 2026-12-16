// Coletor 1: Google Shopping via SerpAPI.
// Passo 1: busca as "fichas" de produto. Passo 2: abre cada ficha (Immersive Product API)
// para ver cada loja separadamente, com o título e o link da própria loja.
import { MODELOS, julgar } from "./versoes.mjs";
import { plausivel, lerParcelamento, reaisParaNumero } from "./precos.mjs";

const SERP = "https://serpapi.com/search.json";

async function serp(params, apiKey) {
  const resp = await fetch(`${SERP}?${new URLSearchParams({ ...params, api_key: apiKey })}`);
  const json = await resp.json().catch(() => ({}));
  if (json.error) {
    if (/hasn't returned any results/i.test(json.error)) return {};
    throw new Error(json.error);
  }
  if (!resp.ok) throw new Error(`SerpAPI respondeu ${resp.status}`);
  return json;
}

function fichasDaBusca(json) {
  const itens = [];
  for (const lista of [json.shopping_results, json.inline_shopping_results]) {
    if (Array.isArray(lista)) itens.push(...lista);
  }
  for (const cat of json.categorized_shopping_results || []) itens.push(...(cat.shopping_results || []));
  return itens;
}

function tokenDaFicha(item) {
  if (item.immersive_product_page_token) return item.immersive_product_page_token;
  try {
    return new URL(item.serpapi_immersive_product_api).searchParams.get("page_token");
  } catch {
    return null;
  }
}

// Links de anúncio às vezes vêm embrulhados num redirecionamento do Google
function linkReal(link) {
  try {
    const u = new URL(link);
    if (/(^|\.)google\./.test(u.hostname)) {
      for (const k of ["adurl", "url", "q"]) {
        const v = u.searchParams.get(k);
        if (v && /^https?:\/\//.test(v)) return v;
      }
    }
  } catch {}
  return link;
}

function lojaEstrangeira(link) {
  try {
    const h = new URL(link).hostname;
    if (h.endsWith(".br") || /(^|\.)google\./.test(h)) return false;
    return /\.(ae|us|uk|cn|in|mx|ar|cl|co|de|es|fr|it|jp|sa|pt|ca|au)$/.test(h) ||
      /(desertcart|aliexpress|ebay|temu|shein)\./.test(h) || /^(www\.)?amazon\.com$/.test(h);
  } catch {
    return false;
  }
}

function ofertaDaLoja(lojaOriginal, ficha, modelo) {
  const loja = { ...lojaOriginal, link: linkReal(lojaOriginal.link) };
  if (lojaEstrangeira(loja.link)) return { recusa: "loja estrangeira" };
  const textoLoja = [loja.title, loja.link, ...(loja.details_and_offers || []), ...(loja.tags || [])].join(" ");
  // Juiz olha o anúncio da LOJA primeiro; o título genérico do Google só ajuda a achar o modelo
  let j = julgar([loja.title || "", loja.link || ""], modelo);
  if (j.status === "incerto") {
    const jFicha = julgar(ficha.title || "", modelo);
    if (jFicha.status === "descartar") j = jFicha;
  }
  if (j.status === "descartar") return { recusa: j.motivo };

  if (/esgotado|indispon/i.test((loja.details_and_offers || []).join(" "))) return { recusa: "esgotado" };
  // No Brasil o Google às vezes mostra o valor da PARCELA como "preço" (ex.: 10x de R$ 849,90)
  // e o "total" como o preço à vista/Pix (+ frete, quando cobrado)
  const bruto = loja.extracted_price ?? reaisParaNumero(loja.price);
  const textos = [loja.installments_description, ...(loja.details_and_offers || []), ...(loja.tags || [])].filter(Boolean).join(" ");
  const parcTexto = lerParcelamento(textos);
  const vezes = Number(loja.monthly_payment_duration) || parcTexto?.vezes || null;
  const pixTexto = textos.match(/R\$\s?([\d.]+,\d{2})[^R$]{0,25}(pix|à vista|a vista)/i);
  let precoVista = pixTexto ? reaisParaNumero(pixTexto[1]) : null;
  let precoParcelado = null;
  let parcelamento = null;

  if (plausivel(bruto)) {
    if (!plausivel(precoVista)) precoVista = bruto;
    if (parcTexto && parcTexto.total > precoVista) {
      precoParcelado = parcTexto.total;
      parcelamento = `${parcTexto.vezes}x de R$ ${parcTexto.parcela.toFixed(2).replace(".", ",")}`;
    }
  } else if (bruto && vezes && plausivel(bruto * vezes)) {
    precoParcelado = Math.round(bruto * vezes * 100) / 100;
    parcelamento = `${vezes}x de R$ ${bruto.toFixed(2).replace(".", ",")}`;
    const frete = Number(loja.shipping_extracted) || 0;
    const total = (loja.extracted_total ?? reaisParaNumero(loja.total)) - frete;
    if (!precoVista && plausivel(total)) precoVista = Math.min(total, precoParcelado);
  }
  if (!plausivel(precoVista)) precoVista = null;
  if (!precoVista && !precoParcelado) return { recusa: `preço ${loja.price} (sem nº de parcelas)` };

  return {
    fonte: "Google Shopping",
    status: j.status,
    versao: j.versao?.id || null,
    nomeVersao: j.versao?.nome || null,
    modelo,
    loja: (loja.name || "Loja").trim(),
    titulo: loja.title || ficha.title || "",
    precoVista,
    vistaConfirmada: !!pixTexto || (!!precoParcelado && !!precoVista && precoVista < precoParcelado - 1),
    precoParcelado,
    parcelamento,
    link: loja.link || null,
  };
}

export async function coletarGoogle(apiKey, { maxFichasPorModelo = 3 } = {}) {
  const ofertas = [];
  const erros = [];
  const fichasLog = [];
  let consultas = 0;

  for (const [modelo, info] of Object.entries(MODELOS)) {
    try {
      const busca = await serp(
        { engine: "google_shopping", q: info.busca, gl: "br", hl: "pt", google_domain: "google.com.br" },
        apiKey
      );
      consultas++;
      // Só abre fichas que parecem o modelo certo (não gasta consulta com capa, outra GPU etc.)
      const vistas = new Set();
      const todas = fichasDaBusca(busca);
      fichasLog.push({ modelo, resultadosDaBusca: todas.length, titulos: todas.slice(0, 12).map((f) => f.title) });
      const fichas = todas
        .filter((f) => julgar(f.title, modelo).status !== "descartar")
        .filter((f) => {
          const tk = tokenDaFicha(f);
          if (!tk || vistas.has(tk)) return false;
          vistas.add(tk);
          return true;
        })
        .slice(0, maxFichasPorModelo);

      for (const ficha of fichas) {
        try {
          const det = await serp(
            { engine: "google_immersive_product", page_token: tokenDaFicha(ficha), more_stores: "true" },
            apiKey
          );
          consultas++;
          const lojas = det.product_results?.stores || [];
          const aceitas = [];
          const recusadas = [];
          for (const loja of lojas) {
            const o = ofertaDaLoja(loja, ficha, modelo);
            if (o.recusa) recusadas.push({ loja: loja.name, motivo: o.recusa, titulo: (loja.title || "").slice(0, 100) });
            else { ofertas.push(o); aceitas.push(`${o.loja}:${o.status}`); }
          }
          fichasLog.push({ modelo, ficha: ficha.title, lojas: lojas.length, aceitas, recusadas,
            amostraBruta: lojas.slice(0, 3).map(({ logo, ...resto }) => resto) });
        } catch (e) {
          erros.push(`Google (ficha ${modelo}): ${e.message}`);
        }
      }
    } catch (e) {
      erros.push(`Google ${modelo}: ${e.message}`);
    }
  }
  return { ofertas, erros, consultas, fichas: fichasLog };
}

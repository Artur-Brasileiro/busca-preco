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

  const preco = loja.extracted_price ?? reaisParaNumero(loja.price);
  if (!plausivel(preco)) return { recusa: `preço ${loja.price ?? loja.extracted_price}` };
  const parc = lerParcelamento(loja.installments_description || textoLoja);
  const ehPix = /pix|a vista|à vista/i.test(textoLoja);

  return {
    fonte: "Google Shopping",
    status: j.status,
    versao: j.versao?.id || null,
    nomeVersao: j.versao?.nome || null,
    modelo,
    loja: (loja.name || "Loja").trim(),
    titulo: loja.title || ficha.title || "",
    // O Google costuma mostrar o preço à vista; só fica "confirmado" se vier parcelamento maior ou a palavra Pix
    precoVista: preco,
    vistaConfirmada: ehPix || !!(parc && parc.total > preco),
    precoParcelado: parc && parc.total > preco ? parc.total : null,
    parcelamento: parc ? `${parc.vezes}x de R$ ${parc.parcela.toFixed(2).replace(".", ",")}` : null,
    link: loja.link || null,
  };
}

export async function coletarGoogle(apiKey, { maxFichasPorModelo = 4 } = {}) {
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
            if (o.recusa) recusadas.push({ loja: loja.name, motivo: o.recusa, titulo: loja.title, link: (loja.link || "").slice(0, 120), preco: loja.price, extra: loja.extracted_price });
            else { ofertas.push(o); aceitas.push(`${o.loja}:${o.status}`); }
          }
          fichasLog.push({ modelo, ficha: ficha.title, lojas: lojas.length, aceitas, recusadas });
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

// Lógica compartilhada: busca no Google Shopping (via SerpAPI), filtra e ordena.
// Para mudar os modelos procurados, edite só o objeto MODELOS abaixo.

export const MODELOS = {
  A16: {
    nome: "TUF Gaming A16",
    busca: "ASUS TUF Gaming A16 FA607NUQ RTX 4050 16GB",
    // o título precisa citar o modelo (A16 ou o código FA607)
    padrao: /\b(a16|fa607)/,
  },
  F16: {
    nome: "TUF Gaming F16",
    busca: "ASUS TUF Gaming F16 FX607VU RTX 4050 16GB",
    padrao: /\b(f16|fx607)/,
  },
};

// Anúncios com essas palavras são descartados (peças, acessórios, usados...)
const EXCLUIR =
  /(capa|case\b|pelicula|adesivo|skin|mochila|bolsa|carregador|fonte\b|teclado|bateria|cooler|suporte|reposicao|usado|seminovo|recondicionado|vitrine|open ?box|placa de video|dobradica|carcaca)/;

// Abaixo disso quase sempre é peça ou anúncio errado
const PRECO_MINIMO_PADRAO = 3500;

export function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function precoNumero(item) {
  if (typeof item.extracted_price === "number") return item.extracted_price;
  // "R$ 7.394,15" -> 7394.15
  const limpo = String(item.price || "").replace(/[^\d,]/g, "").replace(",", ".");
  const n = parseFloat(limpo);
  return Number.isFinite(n) ? n : null;
}

// Diz se um título de anúncio é o notebook certo (modelo + RTX 4050 + 16GB)
export function tituloServe(titulo, chaveModelo) {
  const t = normalizar(titulo);
  const modelo = MODELOS[chaveModelo];
  if (!modelo || !modelo.padrao.test(t)) return false;
  if (!/4050/.test(t)) return false;
  if (!/\b16\s?gb\b/.test(t)) return false;
  if (/\b8\s?gb\s?(de\s)?ram/.test(t)) return false; // versão com 8GB
  if (EXCLUIR.test(t)) return false;
  return true;
}

// Junta todas as listas de produtos que a SerpAPI pode devolver
function itensDaResposta(json) {
  const itens = [];
  for (const lista of [json.shopping_results, json.inline_shopping_results]) {
    if (Array.isArray(lista)) itens.push(...lista);
  }
  if (Array.isArray(json.categorized_shopping_results)) {
    for (const cat of json.categorized_shopping_results) {
      if (Array.isArray(cat.shopping_results)) itens.push(...cat.shopping_results);
    }
  }
  return itens;
}

export function filtrarOfertas(json, chaveModelo, precoMinimo = PRECO_MINIMO_PADRAO) {
  const vistos = new Set();
  const ofertas = [];
  for (const item of itensDaResposta(json)) {
    const titulo = item.title || "";
    const preco = precoNumero(item);
    if (preco == null || preco < precoMinimo) continue;
    if (item.second_hand_condition) continue; // usado/recondicionado
    if (!tituloServe(titulo, chaveModelo)) continue;

    const loja = (item.source || "Loja desconhecida").trim();
    const chave = `${normalizar(loja)}|${Math.round(preco)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);

    ofertas.push({
      modelo: chaveModelo,
      modeloNome: MODELOS[chaveModelo].nome,
      titulo,
      loja,
      preco,
      link: item.link || item.product_link || null,
      imagem: item.thumbnail || null,
      entrega: item.delivery || null,
    });
  }
  return ofertas;
}

export async function buscarModelo(chaveModelo, apiKey) {
  const params = new URLSearchParams({
    engine: "google_shopping",
    q: MODELOS[chaveModelo].busca,
    gl: "br",
    hl: "pt",
    google_domain: "google.com.br",
    api_key: apiKey,
  });
  const resp = await fetch(`https://serpapi.com/search.json?${params}`);
  const json = await resp.json().catch(() => ({}));
  if (json.error) {
    // "sem resultados" não é erro de verdade
    if (/hasn't returned any results/i.test(json.error)) return [];
    throw new Error(json.error);
  }
  if (!resp.ok) throw new Error(`SerpAPI respondeu ${resp.status}`);
  return filtrarOfertas(json, chaveModelo);
}

// Busca vários modelos em paralelo; um modelo que falhar não derruba os outros
export async function buscarOfertas(chavesModelos, apiKey) {
  const resultados = await Promise.allSettled(
    chavesModelos.map((m) => buscarModelo(m, apiKey))
  );
  const ofertas = [];
  const erros = [];
  resultados.forEach((r, i) => {
    if (r.status === "fulfilled") ofertas.push(...r.value);
    else erros.push(`${MODELOS[chavesModelos[i]].nome}: ${r.reason.message}`);
  });
  ofertas.sort((a, b) => a.preco - b.preco);
  return { ofertas, erros };
}

export function formatarReais(valor) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

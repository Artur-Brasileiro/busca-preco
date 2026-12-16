// O "juiz": decide se um anúncio é a versão certa (16GB) pelo código da ASUS (RLxxx).
// Para acrescentar ou corrigir versões, edite só as listas abaixo.

export const VERSOES = [
  { id: "A16-RL019W", modelo: "A16", codigo: "RL019W", nome: "TUF A16 · Ryzen 7 · 16GB · Windows" },
  { id: "A16-RL167", modelo: "A16", codigo: "RL167", nome: "TUF A16 · Ryzen 7 · 16GB · Linux" },
  { id: "F16-RL053W", modelo: "F16", codigo: "RL053W", nome: "TUF F16 · Core 5 210H · 16GB · Windows" },
  { id: "F16-RL385", modelo: "F16", codigo: "RL385", nome: "TUF F16 · Core 5 210H · 16GB · Linux" },
  { id: "F16-RL007W", modelo: "F16", codigo: "RL007W", nome: "TUF F16 · Core i7 · 16GB · Windows" },
];

// Versões com 8GB (ou outra configuração que não serve): descartadas sempre
export const CODIGOS_DESCARTAR = ["RL035", "RL054", "RL008"];

export const MODELOS = {
  A16: { nome: "TUF Gaming A16", busca: "ASUS TUF Gaming A16 FA607NUQ RTX 4050", padrao: /\b(a16|fa607)/ },
  F16: { nome: "TUF Gaming F16", busca: "ASUS TUF Gaming F16 FX607VU RTX 4050", padrao: /\b(f16|fx607)/ },
};

const EXCLUIR =
  /(capa|case\b|pelicula|adesivo|skin|mochila|bolsa|carregador|fonte\b|teclado|bateria|cooler|suporte|reposicao|usado|seminovo|recondicionado|vitrine|open ?box|placa de video|dobradica|carcaca)/;

export function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// "RL019W" casa com "rl019w", "RL-019W", "rl 019 w", "...-rl019w/p/..."
function regexCodigo(codigo) {
  const m = codigo.toLowerCase().match(/^([a-z]+)(\d+)([a-z]*)$/);
  return new RegExp(`(^|[^a-z0-9])${m[1]}[\\s._-]?${m[2]}${m[3] ? `[\\s._-]?${m[3]}?` : ""}($|[^0-9])`);
}
const REGEX_VERSOES = VERSOES.map((v) => [v, regexCodigo(v.codigo)]);
const REGEX_DESCARTAR = CODIGOS_DESCARTAR.map(regexCodigo);

/**
 * Julga um anúncio a partir de qualquer texto dele (título da loja, link...).
 * status: "verificado" (código 16GB achado), "provavel" (diz 16GB mas sem código),
 *         "descartar" (8GB, acessório, outra GPU...), "incerto" (não dá para saber)
 */
export function julgar(textos, modeloEsperado = null) {
  const t = normalizar([].concat(textos).join(" "));
  if (EXCLUIR.test(t)) return { status: "descartar", motivo: "acessório/usado" };
  if (REGEX_DESCARTAR.some((r) => r.test(t))) return { status: "descartar", motivo: "versão 8GB" };
  if (/\b(v16|v3607|vivobook)\b/.test(t)) return { status: "descartar", motivo: "outro modelo (V16/Vivobook)" };
  if (/\b(8|12|24|32|64)\s?gb\s?(de\s)?(ram|ddr)|\bram:?\s?(8|12|24|32|64)\s?gb/.test(t)) {
    return { status: "descartar", motivo: "RAM diferente de 16GB" };
  }
  for (const [versao, regex] of REGEX_VERSOES) {
    if (regex.test(t) && (!modeloEsperado || versao.modelo === modeloEsperado)) {
      return { status: "verificado", versao };
    }
  }
  const modelo =
    modeloEsperado || Object.keys(MODELOS).find((m) => MODELOS[m].padrao.test(t)) || null;
  if (!modelo || !MODELOS[modelo].padrao.test(t)) return { status: "descartar", motivo: "outro modelo" };
  if (/\b(3050|4060|4070|5050|5060|5070)\b/.test(t) && !/4050/.test(t)) {
    return { status: "descartar", motivo: "outra placa de vídeo" };
  }
  if (/\b8\s?gb\b(?!\s?(de\s)?(vram|gddr))/.test(t) && !/\b16\s?gb\b/.test(t)) {
    return { status: "descartar", motivo: "8GB" };
  }
  if (/\b16\s?gb\b/.test(t) && /4050/.test(t)) return { status: "provavel", modelo };
  return { status: "incerto", modelo };
}

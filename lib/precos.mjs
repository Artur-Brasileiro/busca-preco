// Utilitários de preço em reais
export function reaisParaNumero(texto) {
  if (typeof texto === "number") return texto;
  const bruto = String(texto ?? "").trim();
  if (/^\d+(\.\d{1,2})?$/.test(bruto)) return parseFloat(bruto); // "7224.15" vindo de JSON ("6.999" é milhar)
  const m = String(texto || "").match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/\./g, "") + "." + (m[2] || "00"));
  return Number.isFinite(n) ? n : null;
}

export function formatarReais(valor) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Abaixo disso quase sempre é peça, acessório ou erro
export const PRECO_MINIMO = 3500;
export const plausivel = (v) => typeof v === "number" && v >= PRECO_MINIMO && v < 40000;

/**
 * Lê "10x de R$ 749,90", "10x R$ 749,90 sem juros", "R$ 7.499,00 em 10x".
 * Devolve { vezes, parcela, total } ou null.
 */
export function lerParcelamento(texto) {
  const t = String(texto || "").replace(/\s+/g, " ");
  let m = t.match(/(\d{1,2})\s?x\s?(?:de\s)?R\$\s?([\d.]+(?:,\d{2})?)/i);
  if (m) {
    const vezes = Number(m[1]);
    const parcela = reaisParaNumero(m[2]);
    if (vezes >= 2 && parcela) return { vezes, parcela, total: Math.round(vezes * parcela * 100) / 100 };
  }
  m = t.match(/R\$\s?([\d.]+,\d{2})\s*em\s*(?:at[eé]\s*)?(\d{1,2})\s?x/i);
  if (m) {
    const total = reaisParaNumero(m[1]);
    const vezes = Number(m[2]);
    if (vezes >= 2 && total) return { vezes, parcela: Math.round((total / vezes) * 100) / 100, total };
  }
  return null;
}

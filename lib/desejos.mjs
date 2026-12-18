// Confere se uma mensagem bate com um item da lista de desejos (desejos.json).
//
// Cada desejo tem:
//   nome         → como aparece no aviso
//   precisa      → TODAS as palavras precisam aparecer. "a | b" quer dizer "a OU b".
//   proibido     → se QUALQUER uma aparecer, a mensagem é ignorada
//   precoMaximo  → (opcional) ignora ofertas acima disso. Sem preço na mensagem, avisa mesmo assim.
//   precoMinimo  → (opcional) ignora valores muito baixos (ex.: acessórios)
//   confirmaSe   → (opcional) se aparecer alguma, o aviso diz "✓ confirmado"
//   atencaoSe    → (opcional) lista de { termos, texto }: se aparecer algum termo, o aviso
//                  ainda chega, mas com esse alerta no lugar do "✓" (ex.: versão pior)
//   precoBom     → (opcional) ofertas até esse valor ganham "🔥 preço bom" (não bloqueia nada)

export function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/(\d)\s+(gb|tb|hz|pol)/g, "$1$2") // "16 GB" → "16gb"
    .replace(/[\s_]+/g, " ");
}

const escapar = (s) => s.replace(/[.*+?^${}()[\]\\]/g, "\\$&");

function regexTermo(termo) {
  const t = normalizar(termo).trim();
  // "rl019w" também casa "rl-019w", "rl 019w", "fa607nuq-rl019w"
  const corpo = escapar(t).replace(/ /g, "[\\s:-]*").replace(/([a-z])(\d)/g, "$1[\\s.-]?$2");
  // Termo que começa/termina com número aceita letra colada: "4050" casa "RTX4050"
  const antes = /^\d/.test(t) ? "(^|[^0-9])" : "(^|[^a-z0-9])";
  const depois = /\d$/.test(t) ? "($|[^0-9])" : "($|[^a-z0-9])";
  return new RegExp(`${antes}${corpo}${depois}`);
}

export function prepararDesejo(d) {
  const grupos = (d.precisa || []).map((g) => g.split("|").map(regexTermo));
  return {
    ...d,
    _grupos: grupos,
    _proibidos: (d.proibido || []).map(regexTermo),
    _confirma: (d.confirmaSe || []).map(regexTermo),
    _atencao: (d.atencaoSe || []).map((a) => ({ texto: a.texto, regras: (a.termos || []).map(regexTermo) })),
  };
}

/**
 * @returns {{ bate: boolean, motivo?: string, confirmado?: boolean, atencao?: string[], precoBom?: boolean }}
 */
export function conferir(desejo, texto, preco) {
  const t = normalizar(texto);
  for (const [i, alternativas] of desejo._grupos.entries()) {
    if (!alternativas.some((r) => r.test(t))) return { bate: false, motivo: `falta "${desejo.precisa[i]}"` };
  }
  const proibido = desejo._proibidos.findIndex((r) => r.test(t));
  if (proibido >= 0) return { bate: false, motivo: `tem "${desejo.proibido[proibido]}"` };
  if (preco != null && desejo.precoMaximo && preco > desejo.precoMaximo) {
    return { bate: false, motivo: `preço ${preco} acima de ${desejo.precoMaximo}` };
  }
  const atencao = desejo._atencao.filter((a) => a.regras.some((r) => r.test(t))).map((a) => a.texto);
  return {
    bate: true,
    confirmado: atencao.length === 0 && desejo._confirma.some((r) => r.test(t)),
    atencao,
    precoBom: preco != null && desejo.precoBom != null && preco <= desejo.precoBom,
  };
}

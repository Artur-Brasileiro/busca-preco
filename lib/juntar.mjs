// Junta as ofertas de todas as fontes: tira repetidas e ordena.
import { normalizar } from "./versoes.mjs";

const APELIDOS = [
  [/kabum/, "kabum"], [/magalu|magazine ?luiza/, "magalu"], [/casas ?bahia/, "casasbahia"],
  [/mercado ?livre/, "mercadolivre"], [/amazon/, "amazon"], [/fast ?shop/, "fastshop"],
  [/pichau/, "pichau"], [/terabyte/, "terabyte"], [/americanas/, "americanas"], [/ponto|pontofrio/, "ponto"],
];
export function chaveLoja(nome) {
  const n = normalizar(nome);
  const a = APELIDOS.find(([r]) => r.test(n));
  return a ? a[1] : n.replace(/[^a-z0-9]/g, "");
}

export const precoReferencia = (o) => o.precoVista ?? o.precoParcelado;
const PESO_STATUS = { verificado: 0, provavel: 1, incerto: 2 };
const PESO_FONTE = { "Loja direta": 0, "Google Shopping": 1 };

export function juntarOfertas(listas) {
  const melhores = new Map();
  for (const o of listas.flat()) {
    if (precoReferencia(o) == null) continue;
    const chave = `${chaveLoja(o.loja)}|${o.versao || o.modelo + "?" + Math.round(precoReferencia(o))}`;
    const atual = melhores.get(chave);
    const melhor =
      !atual ||
      PESO_STATUS[o.status] < PESO_STATUS[atual.status] ||
      (PESO_STATUS[o.status] === PESO_STATUS[atual.status] &&
        (precoReferencia(o) < precoReferencia(atual) ||
          (precoReferencia(o) === precoReferencia(atual) && PESO_FONTE[o.fonte] < PESO_FONTE[atual.fonte])));
    if (melhor) {
      // aproveita o dado que faltar na outra fonte (ex.: parcelado)
      melhores.set(chave, {
        ...o,
        precoParcelado: o.precoParcelado ?? atual?.precoParcelado ?? null,
        parcelamento: o.parcelamento ?? atual?.parcelamento ?? null,
      });
    } else if (atual.precoParcelado == null && o.precoParcelado != null) {
      atual.precoParcelado = o.precoParcelado;
      atual.parcelamento = o.parcelamento;
    }
  }
  return [...melhores.values()].sort(
    (a, b) => PESO_STATUS[a.status] - PESO_STATUS[b.status] || precoReferencia(a) - precoReferencia(b)
  );
}

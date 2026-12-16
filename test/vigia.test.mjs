// Testes do vigia (rode: node test/vigia.test.mjs)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepararDesejo, conferir } from "../lib/desejos.mjs";
import { lerMensagens, detalhesDaOferta } from "../lib/telegram.mjs";

const [tuf] = JSON.parse(readFileSync(new URL("../desejos.json", import.meta.url))).map(prepararDesejo);
const bate = (texto, preco = null) => conferir(tuf, texto, preco);

// Mensagem real do @jptechnotebooks (F16 com RTX 3050) → não pode avisar
assert.equal(bate("APENAS PELO APLICATIVO🔥\nNotebook ASUS TUF Gaming F16 RTX 3050 (VERSÃO COM 16GB RAM)\n-Intel® Core™ 5 210H\n-RTX 3050 6gb (65W)").bate, false);
// A versão certa
let r = bate("🔥 Notebook ASUS TUF Gaming A16 FA607NUQ-RL019W\nRyzen 7 | RTX 4050 | 16GB\n💰 R$ 6.999 no PIX", 6999);
assert.equal(r.bate, true);
assert.equal(r.confirmado, true);
assert.equal(bate("TUF F16 FX607VU Core 5 RTX4050 16 GB RAM").bate, true); // "RTX4050" e "16 GB"
assert.equal(bate("Notebook Asus Tuf Gaming F16 Fx607vu Rtx 4050 Intel Core 5 210h").confirmado, false); // sem RAM
// Proibidos
assert.equal(bate("Notebook ASUS TUF A16 RTX 4050 8GB RAM RL035").bate, false);
assert.equal(bate("Notebook ASUS TUF A16 RTX 4050 8 GB de RAM").bate, false);
assert.equal(bate("ASUS TUF A16 FA607NUQ.RL035 RTX 4050").bate, false);
assert.equal(bate("Capa para notebook ASUS TUF A16 RTX 4050").bate, false);
assert.equal(bate("TUF A16 RTX 4050 16GB - Recondicionado").bate, false);
// Preço acima do máximo
assert.equal(bate("TUF A16 RTX 4050 16GB", 9999).bate, false);
// Outros notebooks não confundem
assert.equal(bate("Acer Nitro V15 RTX 4050 16GB").bate, false);
assert.equal(bate("ASUS ROG Strix G16 RTX 4050").bate, false);
assert.equal(bate("Notebook ASUS Vivobook 16 RTX 4050").bate, false);

// Leitura da página do Telegram + preço/cupom/loja
const html = `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="canalx/10">
<div class="tgme_widget_message_text js-message_text" dir="auto">🔥 <b>Notebook ASUS TUF Gaming A16 RL019W</b><br>RTX 4050 | 16GB<br>💰 R$ 6.999 no PIX<br>💳 ou 10x de R$ 799,90<br>🎟 Cupom: TUF300<br><a href="https://meli.la/AbC">https://meli.la/AbC</a></div>
<a href="https://t.me/canalx/10"><time datetime="2026-12-16T12:00:00+00:00">12:00</time></a></div></div>`;
const [m] = lerMensagens(html, "canalx");
assert.equal(m.post, "https://t.me/canalx/10");
const o = detalhesDaOferta(m);
assert.deepEqual([o.precoVista, o.vistaConfirmada, o.precoParcelado, o.cupom, o.loja, o.link],
  [6999, true, 7999, "TUF300", "Mercado Livre", "https://meli.la/AbC"]);

console.log("ok — vigia passou");

// Teste do leitor do Telegram com HTML no formato da página t.me/s/<canal>
import assert from "node:assert/strict";
import { lerMensagens, ofertaDaMensagem } from "../lib/telegram.mjs";

const msg = (id, data, texto, links = []) => `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="canalx/${id}" data-view="x">
<div class="tgme_widget_message_text js-message_text" dir="auto">${texto}</div>
${links.map((l) => `<a class="tgme_widget_message_inline_button url_button" href="${l}">Comprar</a>`).join("")}
<div class="tgme_widget_message_footer"><a class="tgme_widget_message_date" href="https://t.me/canalx/${id}"><time datetime="${data}" class="time">12:00</time></a></div></div></div>`;

const agora = new Date().toISOString();
const html = `<html><body>
${msg(10, agora, `🔥 <b>Notebook ASUS TUF Gaming A16 FA607NUQ-RL019W</b><br>Ryzen 7 | RTX 4050 | 16GB<br><br>💰 R$ 6.999 no PIX<br>💳 ou 10x de R$ 799,90<br>🎟 Cupom: TUF300<br>🛒 <a href="https://meli.la/AbC123">https://meli.la/AbC123</a>`)}
${msg(11, agora, `Notebook ASUS TUF A16 Ryzen 7 RTX 4050 8GB RAM RL035<br>R$ 6.199 à vista<br><a href="https://s.shopee.com.br/x">link</a>`)}
${msg(12, agora, `Acer Nitro V15 RTX 4050<br>R$ 5.069 à vista com cupom INFLU220`)}
${msg(13, agora, `⚡️ TUF F16 Core 5 RTX4050 16GB por R$ 6.4 mil? Não! Agora R$ 6.849,00 c/ cupom JP200`, ["https://tidd.ly/3xyz"])}
${msg(14, agora, `Entre no nosso grupo: <a href="https://t.me/grupo">t.me/grupo</a>`)}
</body></html>`;

const msgs = lerMensagens(html, "canalx");
assert.equal(msgs.length, 5);
assert.equal(msgs[0].post, "https://t.me/canalx/10");
assert.deepEqual(msgs[0].links, ["https://meli.la/AbC123"]);
assert.deepEqual(msgs[4].links, []); // link do Telegram não conta como loja

const o1 = ofertaDaMensagem(msgs[0]);
assert.equal(o1.status, "verificado");
assert.equal(o1.versao, "A16-RL019W");
assert.equal(o1.loja, "Mercado Livre");
assert.equal(o1.precoVista, 6999);
assert.equal(o1.vistaConfirmada, true);
assert.equal(o1.precoParcelado, 7999);
assert.equal(o1.cupom, "TUF300");

assert.equal(ofertaDaMensagem(msgs[1]), null); // 8GB
assert.equal(ofertaDaMensagem(msgs[2]), null); // não é TUF
const o4 = ofertaDaMensagem(msgs[3]);
assert.equal(o4.modelo, "F16");
assert.equal(o4.status, "provavel");
assert.equal(o4.precoVista, 6849);
assert.equal(o4.cupom, "JP200");
assert.equal(o4.link, "https://tidd.ly/3xyz");
assert.equal(ofertaDaMensagem(msgs[4]), null);

console.log("ok — leitor do Telegram passou");

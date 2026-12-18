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
let r = bate("🔥 Notebook ASUS TUF Gaming F16 FX608JMR-RV260W\nCore i5 14450HX | RTX 5060 | 16GB\n💰 R$ 8.299 no PIX", 8299);
assert.equal(r.bate, true);
assert.equal(r.confirmado, true);
assert.equal(bate("TUF F16 FX608JMR Core i7 RTX5060 16 GB RAM").bate, true); // "RTX5060" e "16 GB"
assert.equal(bate("Notebook Asus Tuf Gaming F16 Fx608jmr Rtx 5060 Intel Core i7").confirmado, false); // sem RAM
// Proibidos
assert.equal(bate("Notebook ASUS TUF F16 RTX 5060 8GB RAM KeepOS").bate, false);
assert.equal(bate("Notebook ASUS TUF Gaming F16 FX608JMR-RV261 RTX 5060").bate, false); // versão de 8GB
assert.equal(bate("Capa para notebook ASUS TUF F16 RTX 5060").bate, false);
assert.equal(bate("TUF F16 RTX 5060 16GB - Recondicionado").bate, false);
// Sem trava de preço
assert.equal(bate("TUF F16 RTX 5060 16GB", 12999).bate, true);
// Outros notebooks / outras placas não confundem
assert.equal(bate("Notebook ASUS TUF Gaming A16 RTX 4050 16GB RL019W").bate, false);
assert.equal(bate("Notebook ASUS TUF Gaming F16 RTX 5050 16GB").bate, false);
assert.equal(bate("Acer Nitro V16 RTX 5060 16GB").bate, false);
assert.equal(bate("ASUS ROG Strix G16 RTX 5060").bate, false);
assert.equal(bate("Placa de Vídeo ASUS TUF Gaming RTX 5060").bate, false);
// Versão JMI (tela 144Hz): ainda avisa, mas com alerta e sem "✓"
r = bate("Notebook ASUS TUF Gaming F16, Intel Core i5 14450HX, RTX 5060, 16GB, 512GB, 16\" FHD 144Hz FX608JMI-TU321W", 9899);
assert.equal(r.bate, true);
assert.equal(r.confirmado, false);
assert.equal(r.atencao.length, 1);
assert.equal(bate("Notebook ASUS TUF Gaming F16 TU326W RTX 5060 Core i7 16GB").atencao.length, 1);
assert.equal(bate("TUF F16 FX608JMR-RV260W RTX 5060 16GB 165Hz").atencao.length, 0);
assert.equal(bate("Notebook ASUS TUF Gaming F16 TU325 RTX 5060 i5 16GB Linux").atencao.length, 1);
// Preço bom (até 9100) só destaca, não bloqueia
assert.equal(bate("TUF F16 FX608JMR-RV260W RTX 5060 16GB", 8924).precoBom, true);
assert.equal(bate("TUF F16 FX608JMR-RV260W RTX 5060 16GB", 9134).precoBom, false);
assert.equal(bate("TUF F16 FX608JMR-RV260W RTX 5060 16GB").precoBom, false); // sem preço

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

// ---- Mensagens reais dos canais ----
const real = (texto, links = []) => detalhesDaOferta({ texto, links });
const pick = (o) => [o.precoVista, o.vistaConfirmada, o.precoParcelado, o.parcelamento, o.cupom];

// @jptechnotebooks
assert.deepEqual(pick(real("Notebook GAMER Acer Nitro V16 RTX 5060 (VERSÃO COM 16GB RAM)\n\n-Core 5 210H\n-16GB RAM (EXPANSÍVEL)\n\nPOR: 6929 REAIS (NO PIX)\nOU 7699 EM ATE 12X S/JUROS\n\nLINK: https://eioferta.com.br/x")),
  [6929, true, 7699, "12x", null]);
assert.deepEqual(pick(real("PARCELADO🔥🔥\n\nNotebook GAMER Acer Nitro V16 RTX 5050\n\nPOR: 6949 REAIS\nEM ATÉ 12X SEM JUROS\n\nRESGATE O CUPOM DO ANÚNCIO ou USE O CUPOM: ULTIMODOANO")),
  [null, false, 6949, "12x", "ULTIMODOANO"]);
assert.deepEqual(pick(real("Notebook Gamer Acer Nitro V15 RTX 4050 🔥🔥\n-8GB DDR5 (expansível)\n\nPOR: 4769 REAIS (PIX)\n\nCUPOM: RETRIVYA")),
  [4769, true, null, null, "RETRIVYA"]);
// @qualnotebook
const qual = real("🔖 𝙲𝚄𝙿𝙾𝙼 𝙴𝚂𝙿𝙴𝙲𝙸𝙰𝙻 🔖\n\n==========\n💻 Acer Aspire Nitro V16 ANV16-I31-58MM\n==========\nCore 5-210H (Série 2) | GeForce RTX 5060\nRAM 8 GB | SSD 512 GB | Linux\n\nde R$ 6839\n✅ Por R$ 6.649 à vista c/ CUPOM\n\n👇 Use este código no 🛒 carrinho:\nTECHMELIHJ\n\nVer na loja:\n▶️ https://qual.not.br/9wksadkw");
assert.deepEqual(pick(qual), [6649, true, null, null, "TECHMELIHJ"]);
assert.equal(qual.titulo, "Acer Aspire Nitro V16 ANV16-I31-58MM");
assert.deepEqual(pick(real("💻 Lenovo IdeaPad Slim 3 83TYS01300\n\n✅ Por R$ 3.499 \n✅ até 10x de R$ 349 SEM JUROS \nou 12x para PRIME")),
  [3499, false, 3490, "10x de R$ 349,00", null]);
// "RAM 8 GB" (formato do Qual Notebook) é proibido para o TUF
assert.equal(bate("💻 ASUS TUF Gaming F16 FX608JMR\nCore i5 14450HX | GeForce RTX 5060\nRAM 8 GB | SSD 512 GB").bate, false);
assert.equal(bate("💻 ASUS TUF Gaming F16 FX608JMR\nCore i5 14450HX | GeForce RTX 5060\nRAM 16 GB | SSD 512 GB").bate, true);

console.log("ok — mensagens reais passaram");
const q2 = real("Lançamento da marca com Cupom Exclusivo 🆕\n\n==========\n💻 Notebook XPTO 15 RTX 4050\n==========\n✅ Por R$ 4.909 no Pix\nAtive os cupons ✳️\n----------\nVer na loja");
assert.equal(q2.titulo, "Notebook XPTO 15 RTX 4050");
assert.equal(q2.cupom, null); // "----------" não é cupom
console.log("ok — títulos e cupons passaram");

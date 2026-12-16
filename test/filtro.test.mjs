// Testes do juiz, dos preços e da junção (rode: node test/filtro.test.mjs)
import assert from "node:assert/strict";
import { julgar } from "../lib/versoes.mjs";
import { lerParcelamento, reaisParaNumero } from "../lib/precos.mjs";
import { juntarOfertas } from "../lib/juntar.mjs";

const status = (t, m) => julgar(t, m).status;

// Códigos de versão (título ou link da loja)
assert.equal(julgar("Notebook ASUS TUF Gamer A16 FA607NUQ RTX 4050 16GB RAM Windows 11 RL019W", "A16").versao.id, "A16-RL019W");
assert.equal(julgar("Notebook Asus TUF Gaming A16 FA607NUQ.RL019W AMD Ryzen7", "A16").versao.id, "A16-RL019W");
assert.equal(julgar("https://www.casasbahia.com.br/notebook-asus-tuf-gamer-a16-fa607nuq-rtx-4050-...-ips-rl167/p/1582697906", "A16").versao.id, "A16-RL167");
assert.equal(julgar("Gaming F16 FX607VU-RL053W Mecha Gray", "F16").versao.id, "F16-RL053W");
assert.equal(julgar("TUF F16 Fx607vu 16gb Linux Rl385", "F16").versao.id, "F16-RL385");

// O caso que enganou a primeira versão: título do Google diz 16GB, anúncio da loja é RL035 (8GB)
assert.equal(status(["Notebook ASUS TUF Gamer A16 FA607NUQ NVIDIA RTX 4050 AMD Ryzen 7 8GB RAM 512GB SSD Linux RL035",
  "https://www.magazineluiza.com.br/notebook-...-rl035/p/abc/"], "A16"), "descartar");
assert.equal(status("Notebook ASUS TUF Gaming F16 FX607VU.RL008 Intel Core i7 RTX 4050 8GB RAM", "F16"), "descartar");
assert.equal(status("TUF Gaming F16 FX608JHR RTX 5050 16GB", "F16"), "descartar");
assert.equal(status("Capa para ASUS TUF A16 RTX 4050 16GB", "A16"), "descartar");
assert.equal(status("Notebook ASUS TUF A16 RTX 4050 8GB RAM", "A16"), "descartar");
assert.equal(status("Notebook Asus Tuf Gaming Fx607vu-rl053w - Intel Core 5 210h, Ram 32gb, SSD 512gb, RTX 4050 Modelo V16 (V3607VU)", "F16"), "descartar");
// Sem código: "provável" (diz 16GB) ou "incerto"
assert.equal(status("Notebook Gamer ASUS TUF Gaming A16 AMD Ryzen 7 RTX 4050 16GB RAM", "A16"), "provavel");
assert.equal(status("Notebook ASUS TUF A16 Ryzen 7 RTX 4050 6GB", "A16"), "incerto");
// "6GB" de vídeo não confunde com 8GB de RAM
assert.equal(status("TUF A16 RTX 4050 6 GB 16 GB RAM", "A16"), "provavel");

// Preços
assert.equal(reaisParaNumero("R$ 7.394,15"), 7394.15);
assert.deepEqual(lerParcelamento("ou R$ 7.499,00 em 10x de R$ 749,90 sem juros"), { vezes: 10, parcela: 749.9, total: 7499 });
assert.deepEqual(lerParcelamento("R$ 8.159 em 10x"), null); // sem centavos não é confiável
assert.deepEqual(lerParcelamento("12x R$ 587,51 sem juros"), { vezes: 12, parcela: 587.51, total: 7050.12 });

// Junção: mesma loja e versão vira uma oferta só, verificadas primeiro
const base = { modelo: "A16", titulo: "", link: null, parcelamento: null };
const j = juntarOfertas([
  [{ ...base, fonte: "Loja direta", status: "verificado", versao: "A16-RL019W", loja: "KaBuM!", precoVista: 7000, precoParcelado: null }],
  [{ ...base, fonte: "Google Shopping", status: "verificado", versao: "A16-RL019W", loja: "Kabum", precoVista: 7000, precoParcelado: 7800, parcelamento: "10x de R$ 780,00" },
   { ...base, fonte: "Google Shopping", status: "provavel", versao: null, loja: "Loja X", precoVista: 6000, precoParcelado: null },
   { ...base, fonte: "Google Shopping", status: "verificado", versao: "A16-RL167", loja: "Magazine Luiza", precoVista: 6800, precoParcelado: null }],
]);
assert.deepEqual(j.map((o) => [o.loja, o.status]), [["Magazine Luiza", "verificado"], ["KaBuM!", "verificado"], ["Loja X", "provavel"]]);
assert.equal(j[1].precoParcelado, 7800); // herdou o parcelado do Google

console.log("ok — juiz, preços e junção passaram");

// Testa o filtro com títulos reais de anúncios (rode: npm test)
import assert from "node:assert/strict";
import { filtrarOfertas, tituloServe, precoNumero } from "../lib/precos.mjs";

const casos = [
  ["Notebook ASUS TUF Gamer A16 FA607NUQ NVIDIA RTX 4050 AMD Ryzen 7 16GB RAM 512GB SSD Windows 11 Home 16\" LCD LED 144Hz IPS RL019W", "A16", true],
  ["Notebook ASUS TUF Gaming A16 FA607NUQ.RL035 NVIDIA RTX 4050 AMD Ryzen 7 8GB RAM 512GB SSD 16 LCD LED IPS FHD", "A16", false],
  ["Notebook Asus Tuf Gaming F16 FX607VU.RL053W Intel Core i5 16GB, 512GB SSD, Tela de 16, RTX 4050, Mecha Gray", "F16", true],
  ["Notebook ASUS TUF Gaming F16 FX607VU.RL008 Intel Core i7 13620H NVIDIA RTX 4050 8GB RAM 512GB SSD 16 LED FHD", "F16", false],
  ["Notebook ASUS TUF Gaming F16 FX608JHR-RV016W Intel Core i7 14650HX 16GB Ram 512GB SSD NVIDIA RTX 5050", "F16", false],
  ["Notebook ASUS TUF Gaming F16,FX607VJB-RL105,Intel Core 5 210H, NVIDIA RTX 3050, 8GB, 512GB SSD", "F16", false],
  ["Capa Case para Notebook ASUS TUF A16 RTX 4050 16GB", "A16", false],
  ["Notebook ASUS TUF A16 FA607NUQ RTX 4050 16GB Usado", "A16", false],
  ["Notebook Gamer Asus V16 Intel Core 5 210H GeForce RTX 4050 16\" 16GB SSD 512GB", "F16", false],
  ["Notebook ASUS TUF A16 FA607NUQ RTX 4050 16GB", "F16", false],
];
for (const [titulo, modelo, esperado] of casos) {
  assert.equal(tituloServe(titulo, modelo), esperado, `${modelo}: ${titulo}`);
}

assert.equal(precoNumero({ price: "R$ 7.394,15" }), 7394.15);
assert.equal(precoNumero({ extracted_price: 6299.1, price: "x" }), 6299.1);

const resposta = {
  shopping_results: [
    { title: casos[0][0], source: "Magazine Luiza", extracted_price: 7394.15, link: "https://a" },
    { title: casos[0][0], source: "KaBuM!", extracted_price: 6999.9, product_link: "https://b" },
    { title: casos[0][0], source: "KaBuM!", extracted_price: 6999.9, link: "https://dup" },
    { title: casos[0][0], source: "OLX", extracted_price: 5200, second_hand_condition: "usado" },
    { title: "Película ASUS TUF A16 RTX 4050 16GB", source: "X", extracted_price: 49.9 },
  ],
  inline_shopping_results: [
    { title: casos[0][0], source: "Casas Bahia", price: "R$ 7.100,00" },
  ],
};
const ofertas = filtrarOfertas(resposta, "A16").sort((a, b) => a.preco - b.preco);
assert.deepEqual(ofertas.map((o) => o.loja), ["KaBuM!", "Casas Bahia", "Magazine Luiza"]);
assert.equal(ofertas[0].link, "https://b");

console.log(`ok — ${casos.length} títulos e a resposta de exemplo passaram`);

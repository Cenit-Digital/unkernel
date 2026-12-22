// SPDX-License-Identifier: MIT
// El vídeo de una máquina, y la pantalla de siempre cuando el vídeo falla. CHROMIUM: ruta de otro navegador (con H.264).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { chromium } from "playwright-core";
import { crearServidor } from "./servidor.mjs";

const estado = {};
let navegador, servidor;

before(async () => {
  servidor = crearServidor({ estado, video: true });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
});
beforeEach(() => { estado.sinVideo = false; estado.peticiones.length = 0; });
after(async () => {
  await navegador?.close();
  servidor.closeAllConnections();
  servidor.close();
});

async function abrir(t) {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 } });
  t.after(() => contexto.close());
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(String(e)));
  await pagina.goto(`http://127.0.0.1:${servidor.address().port}/`);
  return { pagina, errores };
}
const enDirecto = (p) => p.waitForFunction(() => { const a = [...document.querySelectorAll(".pantalla-aviso")]; return a.length === 2 && a.every((x) => x.hidden); }, null, { timeout: 10_000 });
const pedidas = (cual) => estado.peticiones.filter((x) => x.endsWith(`/${cual}`)).length;
const colores = (p) => p.evaluate(() => [...document.querySelectorAll(".pantalla canvas")].map((c) => [10, 85].map((x) => {
  const copia = new OffscreenCanvas(c.width, c.height).getContext("2d");
  copia.drawImage(c, 0, 0);
  const [r, g] = copia.getImageData(x, 30, 1, 1).data;
  return r > g ? "naranja" : "verde";
}).join()));

test("el vídeo se pinta y no se pide la pantalla", async (t) => {
  const { pagina, errores } = await abrir(t);
  await enDirecto(pagina);
  assert.deepEqual(await colores(pagina), ["naranja,verde", "naranja,verde"]);
  assert.deepEqual([pedidas("video"), pedidas("pantalla")], [2, 0]);
  assert.ok(estado.peticiones.every((x) => x.startsWith("GET ")));
  assert.deepEqual(errores, []);
});

test("sin vídeo se ve la pantalla de siempre", async (t) => {
  estado.sinVideo = true;
  const { pagina, errores } = await abrir(t);
  await enDirecto(pagina);
  assert.equal(pedidas("pantalla"), 2);
  assert.deepEqual(errores, []);
});

test("si el vídeo se corta a medias sigue por la pantalla, sin restos", async (t) => {
  const { pagina, errores } = await abrir(t);
  await enDirecto(pagina);
  estado.sinVideo = true;
  for (const r of estado.videos) r.destroy();
  await pagina.waitForFunction(() => document.querySelectorAll(".pantalla canvas").length === 2);
  for (let i = 0; i < 50 && pedidas("pantalla") < 2; i++) await pagina.waitForTimeout(100);
  await enDirecto(pagina);
  assert.equal(pedidas("pantalla"), 2);
  assert.equal(await pagina.locator(".pantalla canvas").count(), 2);
  assert.deepEqual(errores, []);
});

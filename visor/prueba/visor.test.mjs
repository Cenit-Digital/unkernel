// SPDX-License-Identifier: MIT
// El visor en un navegador de verdad, contra las máquinas simuladas de servidor.mjs. CHROMIUM: ruta de otro navegador.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { crearServidor } from "./servidor.mjs";

const estado = {};
let navegador, servidor, base;

before(async () => {
  servidor = crearServidor({ estado });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${servidor.address().port}/`;
  navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
});
after(async () => {
  await navegador?.close();
  servidor.closeAllConnections();
  servidor.close();
});

/** Abre la página y la cierra al acabar la prueba, falle o no. */
async function abrir(t, opciones = { viewport: { width: 1440, height: 900 } }) {
  const contexto = await navegador.newContext(opciones);
  t.after(async () => { await contexto.close(); await abiertas(0); });
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(String(e)));
  pagina.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  await pagina.goto(base);
  return { pagina, errores };
}
const ventana = (p, nombre) => p.locator(".wm-win", { hasText: nombre });
const ficha = (p, nombre) => p.locator("#dock button", { has: p.locator(".kde-appicon") }).and(p.getByRole("button", { name: new RegExp(`^${nombre}`) }));
const enDirecto = (p, nombre) => p.waitForFunction((n) => [...document.querySelectorAll(".pantalla")].some((x) => x.querySelector(`[aria-label^="Pantalla de ${n}"]`) && x.querySelector(".pantalla-aviso").hidden), nombre, { timeout: 10_000 });
const pintada = (p) => p.evaluate(() => [...document.querySelectorAll(".pantalla canvas")].map((c) => [...c.getContext("2d").getImageData(10, 10, 1, 1).data.slice(0, 3)].join()));
const abiertas = async (n) => {
  for (let i = 0; i < 50 && estado.abiertas !== n; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(estado.abiertas, n, "pantallas abiertas en el servidor");
};

test("una ventana por máquina, pintada aunque todo llegue en un solo trozo", async (t) => {
  const { pagina, errores } = await abrir(t);
  await enDirecto(pagina, "Una");
  await enDirecto(pagina, "Otra");
  assert.deepEqual(await pintada(pagina), ["230,90,40", "230,90,40"]);
  assert.equal(await ventana(pagina, "Una — en directo").count(), 1);
  assert.equal(await ventana(pagina, "Una").getAttribute("data-focused") !== null, true);
  assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), 1440);
  assert.deepEqual(errores, []);
});

test("solo se mira: teclear y pulsar encima no manda nada", async (t) => {
  const { pagina } = await abrir(t);
  await enDirecto(pagina, "Una");
  const antes = estado.peticiones.length;
  const caja = await ventana(pagina, "Una").boundingBox();
  await pagina.mouse.click(caja.x + caja.width / 2, caja.y + caja.height / 2);
  await pagina.keyboard.type("rm -rf /");
  await pagina.mouse.wheel(0, 400);
  await pagina.waitForTimeout(500);
  assert.equal(estado.peticiones.length, antes);
  assert.ok(estado.peticiones.every((x) => x.startsWith("GET ")));
});

test("la imagen llena la ventana al maximizarla y al restaurarla", async (t) => {
  const { pagina } = await abrir(t, { viewport: { width: 1920, height: 945 } });
  await enDirecto(pagina, "Una");
  const w = ventana(pagina, "Una — en directo");
  const llena = async (minimo) => {
    await pagina.waitForTimeout(700);
    const [caja, lienzo] = await Promise.all([w.locator(".pantalla").boundingBox(), w.locator("canvas").boundingBox()]);
    assert.deepEqual(lienzo, caja);
    assert.ok(caja.width >= minimo, `ancho ${caja.width}`);
  };
  await llena(1300);
  await w.getByRole("button", { name: "Maximizar" }).click();
  await llena(1920);
  await w.getByRole("button", { name: "Restaurar" }).click();
  await llena(1300);
});

test("pantalla completa: desde la ventana, desde la barra y con doble clic", async (t) => {
  const { pagina, errores } = await abrir(t);
  await enDirecto(pagina, "Una");
  const w = ventana(pagina, "Una — en directo"), entera = () => pagina.evaluate(() => {
    const e = document.fullscreenElement;
    return e ? [e.className, e.clientWidth === innerWidth && e.clientHeight === innerHeight] : null;
  });
  const cambia = async (accion, esperado) => {
    await accion();
    await pagina.waitForFunction((si) => !!document.fullscreenElement === si, !!esperado);
    await pagina.waitForTimeout(300);
    assert.deepEqual(await entera(), esperado);
  };
  const centro = () => pagina.mouse.dblclick(720, 400);
  await cambia(() => w.getByRole("button", { name: "Pantalla completa de Una" }).click(), ["pantalla", true]);
  await cambia(centro, null);
  await cambia(() => pagina.locator("#dock").getByRole("button", { name: "Pantalla completa" }).click(), ["pantalla", true]);
  await cambia(centro, null);
  await cambia(centro, ["pantalla", true]);
  assert.ok(estado.peticiones.every((x) => x.startsWith("GET ")));
  assert.deepEqual(errores, []);
});

test("minimizada o cerrada no pide imagen, y al volver sigue en directo", async (t) => {
  const { pagina } = await abrir(t);
  await enDirecto(pagina, "Una");
  await abiertas(2);
  await ventana(pagina, "Una").getByRole("button", { name: "Minimizar" }).click();
  await abiertas(1);
  await ficha(pagina, "Una").click();
  await abiertas(2);
  await enDirecto(pagina, "Una");
  await ventana(pagina, "Una").getByRole("button", { name: "Cerrar" }).click();
  await abiertas(1);
  await ficha(pagina, "Una").click();
  await enDirecto(pagina, "Una");
});

test("si la máquina se cae lo dice, y vuelve sola", async (t) => {
  estado.caida = true;
  const { pagina } = await abrir(t);
  await pagina.getByText("Una no responde").waitFor();
  assert.equal(await ficha(pagina, "Una").getAttribute("aria-label"), "Una, sin imagen");
  estado.caida = false;
  await enDirecto(pagina, "Una");
});

test("las sesiones grabadas se abren en su ventana", async (t) => {
  const { pagina } = await abrir(t);
  await enDirecto(pagina, "Una");
  await ficha(pagina, "Órdenes grabadas").click();
  await pagina.frameLocator(".marco").getByText("Sesiones de prueba").waitFor();
});

test("en el móvil cada ventana ocupa la pantalla y se cambia desde la barra", async (t) => {
  const { pagina, errores } = await abrir(t, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await enDirecto(pagina, "Una");
  await abiertas(1);
  assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), 390);
  await ficha(pagina, "Otra").tap();
  await enDirecto(pagina, "Otra");
  await abiertas(1);
  for (const caja of await pagina.locator("#dock button").evaluateAll((l) => l.map((b) => b.getBoundingClientRect().toJSON()))) assert.ok(caja.width >= 40 && caja.height >= 40, JSON.stringify(caja));
  assert.deepEqual(errores, []);
});

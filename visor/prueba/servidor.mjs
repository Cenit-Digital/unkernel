// SPDX-License-Identifier: MIT
// Sirve dist/ con la política de contenido de producción y unas máquinas de prueba. Con MAQUINAS=id=ip:puerto,… pasa la
// pantalla de verdad de cada una; sin nada, dos simuladas que mandan el saludo y la única imagen en un solo trozo.
//   node prueba/servidor.mjs [puerto]
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { connect } from "node:net";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".md": "text/markdown; charset=utf-8" };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

/** Lo que manda un servidor VNC: versión, seguridad, tamaño y una imagen en crudo (R, G, B, como pide noVNC). */
export function pantallaSimulada(w = 96, h = 60) {
  const nombre = Buffer.from("simulada");
  const inicio = Buffer.alloc(24);
  inicio.writeUInt16BE(w, 0);
  inicio.writeUInt16BE(h, 2);
  inicio.set([32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0], 4);
  inicio.writeUInt32BE(nombre.length, 20);
  const marco = Buffer.alloc(16);
  marco.writeUInt16BE(1, 2);
  marco.writeUInt16BE(w, 8);
  marco.writeUInt16BE(h, 10);
  const pixeles = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) pixeles.set(i % w < w / 2 ? [230, 90, 40, 0] : [40, 200, 120, 0], i * 4);
  return Buffer.concat([Buffer.from("RFB 003.008\n"), Buffer.from([1, 1]), Buffer.alloc(4), inicio, nombre, marco, pixeles]);
}

/** `estado.caida`: la pantalla responde 502. `estado.peticiones`: las que ha recibido, con su método. */
export function crearServidor({ maquinas, sesiones = true, estado = {} } = {}) {
  estado.peticiones = [];
  estado.abiertas = 0;
  const reales = new Map((maquinas ?? "").split(",").filter(Boolean).map((m) => m.split("=")));
  const ids = reales.size ? [...reales.keys()] : ["una", "otra"];
  const imagen = pantallaSimulada();
  return createServer(async (req, res) => {
    const ruta = new URL(req.url, "http://x").pathname;
    const enviar = (codigo, tipo, cuerpo) => res.writeHead(codigo, { "content-type": tipo, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(cuerpo);
    estado.peticiones.push(`${req.method} ${ruta}`);
    if (ruta === "/api/maquinas") return enviar(200, "application/json", JSON.stringify({ maquinas: ids.map((id) => ({ id, nombre: id[0].toUpperCase() + id.slice(1) })), sesiones }));
    if (ruta === "/sesiones/") return enviar(200, TIPOS[".html"], "<!doctype html><title>Sesiones</title><body style='color:#fcfcfc;background:#141618'>Sesiones de prueba");
    const id = /^\/api\/maquinas\/([a-z0-9-]+)\/pantalla$/.exec(ruta)?.[1];
    if (id) {
      if (estado.caida || !ids.includes(id)) return enviar(502, "application/json", "{}");
      estado.abiertas++;
      res.on("close", () => estado.abiertas--);
      res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store" });
      if (!reales.size) return void res.write(imagen);
      const [host, puerto] = reales.get(id).split(":");
      const origen = connect(Number(puerto), host).on("error", () => res.destroy());
      res.on("close", () => origen.destroy());
      return void origen.pipe(res);
    }
    const fichero = normalize(join(DIST, ruta === "/" ? "index.html" : ruta));
    if (!fichero.startsWith(DIST)) return enviar(404, "text/plain", "");
    try { enviar(200, TIPOS[extname(fichero)] ?? "application/octet-stream", await readFile(fichero)); }
    catch { enviar(404, "text/plain", ""); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.argv[2] ?? 18090);
  crearServidor({ maquinas: process.env.MAQUINAS }).listen(puerto, "127.0.0.1", () => console.log(`http://127.0.0.1:${puerto}/`));
}

// SPDX-License-Identifier: MIT
// La página importa el escritorio de unkernel desde ../web/src, sin copiarlo ni cambiarlo: al actualizar la rama con
// upstream, entran sus ventanas y su tema. Lo único que se sustituye es el registro de temas (src/tema.ts).
import { dirname, join, resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const aqui = import.meta.dirname;
const web = resolve(aqui, "../web/src");
const modulo = (m: string) => join(aqui, "node_modules", m);

const SUSTITUIDOS = new Map([[join(web, "themes/index.ts"), join(aqui, "src/tema.ts")]]);

const sustituir: Plugin = {
  name: "sustituir-modulos-de-unkernel",
  enforce: "pre",
  resolveId(id, desde) {
    if (!desde?.startsWith(web) || !id.startsWith(".")) return;
    return SUSTITUIDOS.get(resolve(dirname(desde), id));
  },
};

export default defineConfig({
  root: aqui,
  plugins: [sustituir, react(), tailwindcss()],
  resolve: {
    // Los módulos de ../web/src no tienen node_modules propio en esta compilación. Las fuentes Geist son las del tema propio
    // de unkernel; aquí manda el de KDE, que trae la suya.
    alias: [
      { find: /^react$/, replacement: modulo("react") },
      { find: /^react\/(.*)$/, replacement: modulo("react/$1") },
      { find: /^react-dom$/, replacement: modulo("react-dom") },
      { find: /^react-dom\/(.*)$/, replacement: modulo("react-dom/$1") },
      { find: /^tailwindcss$/, replacement: modulo("tailwindcss/index.css") },
      { find: /^@fontsource-variable\/geist(-mono)?$/, replacement: join(aqui, "src/vacio.css") },
    ],
  },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, license: { fileName: "licencias.md" } },
});

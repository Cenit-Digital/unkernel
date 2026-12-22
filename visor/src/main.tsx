// SPDX-License-Identifier: MIT
import { createRoot } from "react-dom/client";
import "./estilo.css";
import "../../web/src/themes/kde/theme.css";
import { Escritorio } from "./Escritorio.tsx";
import { cargar } from "./maquinas.ts";

// Claro u oscuro, como el sistema de quien mira.
const claro = matchMedia("(prefers-color-scheme: light)");
const tema = () => { document.documentElement.dataset.theme = claro.matches ? "light" : "dark"; };
tema();
claro.addEventListener("change", tema);

const raiz = createRoot(document.getElementById("root")!);
raiz.render(<Escritorio />);
cargar().catch((e: Error) => raiz.render(<Escritorio error={`No se ha podido cargar la lista de máquinas (${e.message}). Recarga la página.`} />));

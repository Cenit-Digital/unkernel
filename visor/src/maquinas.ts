// SPDX-License-Identifier: MIT
// Las ventanas del visor: una por máquina de /api/maquinas, y la de las sesiones grabadas si el servidor la ofrece.
// Una ventana que no se ve (minimizada, tapada en el móvil o con la pestaña oculta) no pide imagen.
import type { AppMeta } from "../../web/src/apps/types.ts";
import { DisplayIcon, PromptIcon } from "../../web/src/components/icons.tsx";
import { createStore } from "../../web/src/core/index.ts";
import { wm, wm$ } from "../../web/src/wm.ts";
import { abrirPantalla } from "./pantalla.js";
import { abrirVideo, hayVideo } from "./video.js";

export interface App { meta: AppMeta; abrir(): void }
type Estado = "conectando" | "vivo" | "cortado" | "parado";

export const apps$ = createStore<{ lista: App[] }>({ lista: [] });
export const estados$ = createStore<Record<string, Estado>>({});

const REINTENTO_MS = 3000;
const TITULO = 28;
const PROPORCION = 16 / 9;
const COLORES: [string, string][] = [["#3daee9", "#1d6fa5"], ["#9b59b6", "#5e3370"], ["#1abc9c", "#0e6e5c"], ["#f67400", "#a34d00"]];
const elementos = new Map<string, HTMLElement>();

/** Si esa ventana puede ir a pantalla completa: solo las de máquinas, y solo donde el navegador lo permite (Safari de iPhone no). */
export const puedeCompleta = (id: string | null): boolean => document.fullscreenEnabled && !!id && elementos.has(id);

/** Pone la imagen de esa ventana en toda la pantalla, o la devuelve a su sitio. */
export function completa(id: string): void {
	if (document.fullscreenElement) void document.exitFullscreen();
	else if (puedeCompleta(id)) void elementos.get(id)!.requestFullscreen().catch(() => {});
}

/** La mayor ventana de proporción 16:9 que cabe con aire en el escritorio. */
function tamano(i: number): { w: number; h: number; x: number; y: number } {
	const ancho = innerWidth, alto = innerHeight - 54;
	const w = Math.round(Math.min(ancho * 0.94, (alto * 0.94 - TITULO) * PROPORCION, 1922));
	const h = Math.round(w / PROPORCION) + TITULO;
	return { w, h, x: Math.round((ancho - w) / 2) + i * 28, y: Math.round((alto - h) / 2) + i * 28 };
}

interface Maquina { id: string; nombre: string; video?: boolean }

function appDeMaquina(m: Maquina, i: number): App {
	const id = `maquina-${m.id}`;
	const meta: AppMeta = { id, title: m.nombre, glyph: DisplayIcon, colors: COLORES[i % COLORES.length] };
	const caja = document.createElement("div");
	caja.className = "pantalla";
	const lienzo = document.createElement("div");
	lienzo.className = "pantalla-lienzo";
	lienzo.setAttribute("role", "img");
	lienzo.setAttribute("aria-label", `Pantalla de ${m.nombre}, solo para mirar`);
	const aviso = document.createElement("div");
	aviso.className = "pantalla-aviso";
	aviso.setAttribute("role", "status");
	const linea = document.createElement("span"), detalle = document.createElement("span");
	aviso.append(linea, detalle);
	caja.append(lienzo, aviso);
	caja.addEventListener("dblclick", () => completa(id));
	elementos.set(id, caja);

	let cerrar: (() => void) | null = null;
	let reintento: ReturnType<typeof setTimeout> | undefined;
	let visible = false;
	const poner = (e: Estado, texto = "", mas = "") => {
		estados$.set({ [id]: e });
		aviso.hidden = e === "vivo";
		linea.textContent = texto;
		detalle.textContent = mas;
		if (wm.get(id)) wm.update(id, { title: e === "vivo" ? `${m.nombre} — en directo` : m.nombre });
	};
	const conectar = () => {
		if (cerrar || !visible || document.hidden) return;
		clearTimeout(reintento);
		if (estados$.get()[id] !== "cortado") poner("conectando", "Conectando…");
		const url = `/api/maquinas/${encodeURIComponent(m.id)}`;
		const alVer = () => poner("vivo");
		// El vídeo sale de dentro de la máquina: si falla (arranque, escritorio caído), se mira por su pantalla.
		const pantalla = () => {
			cerrar = abrirPantalla(lienzo, `${url}/pantalla`, {
				alVer,
				alCerrar: () => {
					cerrar = null;
					poner("cortado", "Sin imagen", `${m.nombre} no responde. Se vuelve a intentar cada pocos segundos.`);
					reintento = setTimeout(conectar, REINTENTO_MS);
				},
			});
		};
		if (m.video && hayVideo()) cerrar = abrirVideo(lienzo, `${url}/video`, { alVer, alCerrar: pantalla });
		else pantalla();
	};
	const soltar = () => {
		clearTimeout(reintento);
		cerrar?.();
		cerrar = null;
		poner("parado");
	};
	document.addEventListener("visibilitychange", () => (document.hidden ? soltar() : conectar()));
	return {
		meta,
		abrir() {
			if (wm.get(id)) return wm.focus(id);
			wm.open({
				id, meta, title: m.nombre, content: caja, minW: 320, minH: 228, ...tamano(i),
				onVisible(v: boolean) { visible = v; if (v) conectar(); else soltar(); },
				onClose() { visible = false; soltar(); },
			});
		},
	};
}

function appDeSesiones(): App {
	const id = "sesiones";
	const meta: AppMeta = { id, title: "Órdenes grabadas", glyph: PromptIcon, colors: ["#5d6670", "#31363b"] };
	const marco = document.createElement("iframe");
	marco.className = "marco";
	marco.title = meta.title;
	marco.src = "/sesiones/";
	// Un clic dentro de un marco no llega a la ventana: se nota porque la página pierde el foco.
	addEventListener("blur", () => { if (document.activeElement === marco) wm.focus(id); });
	return { meta, abrir: () => (wm.get(id) ? wm.focus(id) : void wm.open({ id, meta, content: marco, w: Math.min(980, innerWidth * 0.8), h: Math.min(640, innerHeight * 0.75) })) };
}

export async function cargar(): Promise<void> {
	const r = await fetch("/api/maquinas", { cache: "no-store" });
	if (!r.ok) throw new Error(`error ${r.status}`);
	const j = (await r.json()) as { maquinas: Maquina[]; sesiones?: boolean };
	const maquinas = j.maquinas.map(appDeMaquina);
	apps$.set({ lista: [...maquinas, ...(j.sesiones ? [appDeSesiones()] : [])] });
	// De la última a la primera: la primera queda encima y con el foco.
	for (const a of [...maquinas].reverse()) a.abrir();
}

/** El clic en una app de la barra: la abre, la trae delante o, si ya tiene el foco, la minimiza. */
export function activar(a: App): void {
	const w = wm.get(a.meta.id), s = wm$.get();
	if (w && !w.minimized && s.focused === w.id && !s.compact) wm.minimize(w.id);
	else a.abrir();
}

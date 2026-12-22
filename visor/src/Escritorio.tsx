// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// El escritorio: el gestor de ventanas de unkernel en su espacio de trabajo, y el panel de su tema KDE. Sale de
// ../web/src/components/{App,Workspace,Dock,TopBar}.tsx y themes/kde/{Panel,Clock}.tsx, sin nada del kernel.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { FullscreenIcon } from "../../web/src/components/icons.tsx";
import { SnapPreview } from "../../web/src/components/SnapPreview.tsx";
import { Window } from "../../web/src/components/Window.tsx";
import type { Store } from "../../web/src/core/index.ts";
import { AppIcon, BIcon } from "../../web/src/themes/kde/icons.tsx";
import { dockHides, isVisible, useWm, wm, wm$ } from "../../web/src/wm.ts";
import { drawn, setTileRect, useWmFx } from "../../web/src/wmfx.ts";
import { activar, apps$, elementoDe, estados$, type App } from "./maquinas.ts";

/** Por debajo de este ancho cada ventana ocupa todo el espacio (Workspace.tsx COMPACT_PX). */
const ESTRECHO = matchMedia("(max-width: 639.98px)");
const useAlmacen = <T extends object>(s: Pick<Store<T>, "get" | "subscribe">): T => useSyncExternalStore(s.subscribe, s.get);
const sinFoco = (e: MouseEvent<HTMLElement>) => e.preventDefault();

function Espacio() {
	const s = useWm((x) => x);
	const fx = useWmFx();
	const ref = useRef<HTMLDivElement>(null);
	const estrecho = useSyncExternalStore((f) => { ESTRECHO.addEventListener("change", f); return () => ESTRECHO.removeEventListener("change", f); }, () => ESTRECHO.matches);
	useLayoutEffect(() => wm.setCompact(estrecho), [estrecho]);
	useLayoutEffect(() => { wm.attachWorkspace(ref.current); return () => wm.attachWorkspace(null); }, []);
	return (
		<div id="workspace" ref={ref} className="absolute isolate top-[calc(var(--st)+var(--tb-space,0px))] right-(--sr) bottom-0 left-(--sl)">
			<SnapPreview />
			{drawn(s, fx).map(({ win: w, z, ghost }) => (
				<Window key={w.id} win={w} z={z} focused={!ghost && s.focused === w.id} visible={ghost || isVisible(w, s)} closing={ghost} compact={s.compact} area={s.area} />
			))}
		</div>
	);
}

/** Dónde se dibuja la app de una ventana: hacia ahí vuela al minimizarse. */
function sitioDe(id: string): DOMRect | null {
	const icono = document.querySelector(`#dock [data-win="${CSS.escape(id)}"] :is(.kde-task-icon, .dock-face)`)?.getBoundingClientRect();
	return icono?.width ? icono : null;
}

function useMinuto(): Date {
	const [ahora, poner] = useState(() => new Date());
	useEffect(() => { const t = setTimeout(() => poner(new Date()), 60_050 - (Date.now() % 60_000)); return () => clearTimeout(t); }, [ahora]);
	return ahora;
}
const hora = (d: Date) => d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

/** Qué se dice de una app: su nombre y cómo está. */
const ESTADO: Record<string, string> = { conectando: "conectando", vivo: "en directo", cortado: "sin imagen" };
function useApps() {
	const apps = useAlmacen(apps$).lista, estados = useAlmacen(estados$);
	const ventanas = useWm((s) => s.windows), foco = useWm((s) => s.focused);
	return apps.map((a: App) => {
		const w = ventanas.find((x) => x.id === a.meta.id);
		const nota = !w ? "cerrada" : w.minimized ? "minimizada" : ESTADO[estados[a.meta.id] ?? ""];
		return { a, w, foco: !!w && foco === w.id, corte: estados[a.meta.id] === "cortado", nombre: nota ? `${a.meta.title}, ${nota}` : a.meta.title };
	});
}

function Completa({ children, className }: { children?: ReactNode; className: string }) {
	const foco = useWm((s) => s.focused);
	const elemento = foco ? elementoDe(foco) : undefined;
	if (!document.fullscreenEnabled) return null;
	return (
		<button type="button" className={className} aria-label="Pantalla completa" title="Pantalla completa" disabled={!elemento}
			onMouseDown={sinFoco} onClick={() => void elemento?.requestFullscreen().catch(() => {})}>{children ?? <FullscreenIcon on={false} size={18} />}</button>
	);
}

function MostrarEscritorio() {
	const quitadas = useRef<string[]>([]);
	const alguna = useWm((s) => s.windows.some((w) => !w.minimized));
	const pulsar = () => {
		if (!alguna) { for (const id of quitadas.current) if (wm.get(id)) wm.focus(id); return; }
		quitadas.current = wm$.get().order.filter((id) => !wm.get(id)?.minimized);
		for (const id of quitadas.current) wm.minimize(id);
	};
	const nombre = alguna ? "Mostrar el escritorio" : "Volver a las ventanas";
	return (
		<button type="button" className="kde-applet kde-showdesktop" aria-label={nombre} title={nombre} onMouseDown={sinFoco} onClick={pulsar}>
			<BIcon name="userDesktop" size={22} />
		</button>
	);
}

function Panel() {
	const apps = useApps(), ahora = useMinuto(), maxima = useWm(dockHides);
	return (
		<footer id="dock" aria-label="Panel" className="kde-panel-strip" data-floating={!maxima || undefined}>
			<nav className="kde-panel" aria-label="Panel">
				<div className="kde-tasks" role="group" aria-label="Ventanas">
					{apps.map(({ a, w, foco, corte, nombre }) => (
						<button key={a.meta.id} type="button" className="kde-task" data-win={a.meta.id} aria-label={nombre} title={nombre} aria-pressed={foco}
							data-state={!w ? "launcher" : corte ? "attention" : foco ? "focus" : w.minimized ? "minimized" : "normal"}
							onMouseDown={sinFoco} onClick={() => activar(a)}>
							<span className="kde-task-icon"><AppIcon meta={a.meta} size={28} /></span>
						</button>
					))}
				</div>
				<span className="kde-applet pointer-events-none px-2 text-[13px]">Solo lectura</span>
				<Completa className="kde-applet w-[34px] disabled:opacity-40" />
				<span className="kde-applet kde-clock pointer-events-none">
					<span className="kde-clock-time">{hora(ahora)}</span>
					<span className="kde-clock-date">{ahora.toLocaleDateString("es-ES")}</span>
				</span>
				<MostrarEscritorio />
			</nav>
		</footer>
	);
}

/** En pantallas estrechas: la barra de arriba y el lanzador de abajo del modo compacto de unkernel. */
function Movil() {
	const apps = useApps(), ahora = useMinuto();
	return (
		<>
			<footer id="dock" aria-label="Panel" className="relative flex flex-none items-center justify-center select-none">
				<nav aria-label="Ventanas" className="dock-pill">
					<div className="dock-apps">
						{apps.map(({ a, w, foco, nombre }) => (
							<button key={a.meta.id} type="button" className="dock-tile group relative flex-none" data-win={a.meta.id} aria-label={nombre} aria-pressed={foco}
								onMouseDown={sinFoco} onClick={() => activar(a)}>
								<span className="dock-face"><AppIcon meta={a.meta} size={30} /></span>
								{w && <span aria-hidden="true" className="dock-dot" data-dot={w.minimized ? "dim" : "on"} />}
							</button>
						))}
					</div>
				</nav>
			</footer>
			<header id="topbar" aria-label="Estado">
				<div className="tb-left"><span className="px-2 font-semibold">{apps.find((x) => x.foco)?.a.meta.title ?? "Máquinas"}</span></div>
				<div className="tb-right"><span className="px-2">Solo lectura</span><span className="px-2 tabular-nums">{hora(ahora)}</span></div>
			</header>
		</>
	);
}

export function Escritorio({ error }: { error?: string }) {
	const compacto = useWm((s) => s.compact);
	useEffect(() => { setTileRect(sitioDe); return () => setTileRect(null); }, []);
	return (
		<div id="app" className={`fixed inset-x-0 top-0 flex h-dvh flex-col ${compacto ? "compact" : ""}`}>
			<div className="relative flex min-h-0 flex-1">
				<main id="desktop" className="relative min-h-0 min-w-0 flex-1"><Espacio /></main>
				{error && <p role="alert" className="alert absolute inset-x-0 top-[30%] mx-auto">{error}</p>}
			</div>
			{compacto ? <Movil /> : <Panel />}
		</div>
	);
}

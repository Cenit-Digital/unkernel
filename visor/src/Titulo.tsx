// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// La barra de título Breeze de ../web/src/themes/kde/Titlebar.tsx, en español y sin menús de terminal.
import type { MouseEvent, ReactNode } from "react";
import { FullscreenIcon, MetaIcon } from "../../web/src/components/icons.tsx";
import { AppIcon } from "../../web/src/themes/kde/icons.tsx";
import type { WindowTitleProps } from "../../web/src/themes/types.ts";
import { wm } from "../../web/src/wm.ts";
import { completa, puedeCompleta } from "./maquinas.ts";

const sinFoco = (e: MouseEvent<HTMLElement>) => e.preventDefault();

type Glifo = "min" | "max" | "restore" | "close";
const GLIFOS: Record<Glifo, ReactNode> = {
	min: <polyline points="5,8 10,13 15,8" />,
	max: <polyline points="5,12 10,7 15,12" />,
	restore: <polygon points="5,10 10,5 15,10 10,15" />,
	close: <path d="M6 6l8 8M14 6l-8 8" />,
};

function Boton({ glifo, nombre, alPulsar }: { glifo: Glifo; nombre: string; alPulsar: () => void }) {
	return (
		<button type="button" className="kde-wbtn" data-kind={glifo} aria-label={nombre} title={nombre} onClick={alPulsar}>
			<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
				<circle cx="10" cy="10" r="9" className="kde-wbtn-bg" />
				<g className="kde-wbtn-fg">{GLIFOS[glifo]}</g>
			</svg>
		</button>
	);
}

export function Titulo({ win, compact, fixed, closable, onTitleDown }: WindowTitleProps) {
	if (compact) {
		return (
			<header className="wm-strip flex flex-none items-center gap-2 px-3 select-none" onMouseDown={sinFoco}>
				<span className="flex text-faint"><MetaIcon meta={win.meta} size={13} /></span>
				<span className="min-w-0 flex-1 truncate text-[12px] text-muted">{win.title}</span>
				{puedeCompleta(win.id) && (
					<button type="button" className="-my-2 -mr-3 flex size-11 items-center justify-center" aria-label={`Pantalla completa de ${win.meta.title}`} onClick={() => completa(win.id)}>
						<FullscreenIcon on={false} size={18} />
					</button>
				)}
			</header>
		);
	}
	return (
		<header className="wm-title kde-title" onPointerDown={onTitleDown} onMouseDown={sinFoco}>
			<span className="kde-wicon"><AppIcon meta={win.meta} size={16} /></span>
			<span className="wm-name kde-title-text">{win.title}</span>
			<div className="kde-wbtns">
				{puedeCompleta(win.id) && (
					<button type="button" className="kde-wbtn grid place-items-center" aria-label={`Pantalla completa de ${win.meta.title}`} title="Pantalla completa" onClick={() => completa(win.id)}>
						<FullscreenIcon on={false} size={14} />
					</button>
				)}
				<Boton glifo="min" nombre="Minimizar" alPulsar={() => wm.minimize(win.id)} />
				{!fixed && <Boton glifo={win.maximized ? "restore" : "max"} nombre={win.maximized ? "Restaurar" : "Maximizar"} alPulsar={() => wm.maximize(win.id)} />}
				{closable && <Boton glifo="close" nombre="Cerrar" alPulsar={() => void wm.close(win.id)} />}
			</div>
		</header>
	);
}

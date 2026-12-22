// SPDX-License-Identifier: MIT
// La pantalla de una máquina: noVNC pinta en un lienzo lo que baja por un GET. No hay WebSocket ni subida: el canal que
// recibe noVNC tira lo que él quiera enviar. El servidor negocia por su cuenta la sesión y pide él los fotogramas.
import RFB from "@novnc/novnc";

class CanalSoloBajada {
	binaryType = "arraybuffer";
	protocol = "";
	readyState = "connecting";
	onopen = null;
	onmessage = null;
	onclose = null;
	onerror = null;
	/** noVNC ha terminado el saludo. */
	saludado = false;
	#control = new AbortController();

	constructor(url) {
		// En la siguiente vuelta: noVNC engancha sus funciones después de recibir el canal.
		setTimeout(() => void this.#leer(url), 0);
	}

	async #leer(url) {
		let motivo = "";
		try {
			const r = await fetch(url, { cache: "no-store", signal: this.#control.signal });
			if (!r.ok) throw new Error(`error ${r.status}`);
			this.readyState = "open";
			this.onopen?.();
			const lector = r.body.getReader();
			for (;;) {
				const { done, value } = await lector.read();
				if (done) break;
				this.onmessage?.({ data: value });
				// Tras cada paso del saludo noVNC espera otro mensaje, porque un servidor VNC espera su respuesta. Este no: el
				// saludo y la primera imagen pueden llegar en un solo trozo y, con la pantalla quieta, no habría otro.
				for (let paso = 0; paso < 8 && !this.saludado; paso++) this.repasar();
			}
		} catch (e) {
			if (!this.#control.signal.aborted) motivo = e instanceof Error ? e.message : String(e);
		}
		this.#cerrado(motivo);
	}

	#cerrado(motivo) {
		if (this.readyState === "closed") return;
		this.readyState = "closed";
		this.onclose?.({ code: motivo ? 1006 : 1000, reason: motivo, wasClean: !motivo });
	}

	/** Un aviso vacío hace que noVNC siga con lo que ya tiene en la cola. */
	repasar() {
		this.onmessage?.({ data: new Uint8Array(0) });
	}

	send() {}

	close() {
		this.#control.abort();
		// Diferido, como en un WebSocket: noVNC espera el cierre después de pedirlo.
		setTimeout(() => this.#cerrado(""), 0);
	}
}

/** noVNC avisa al conectar, antes del primer fotograma: se espera a que haya algo pintado (3 s como mucho: puede ser negra). */
function alPintar(destino, hecho) {
	const limite = performance.now() + 3000;
	const mirar = () => {
		const lienzo = destino.querySelector("canvas");
		const pintado = lienzo?.width > 0
			&& lienzo.getContext("2d").getImageData(0, lienzo.height >> 1, lienzo.width, 1).data.some((v, i) => i % 4 !== 3 && v > 0);
		if (pintado || performance.now() > limite) hecho();
		else setTimeout(mirar, 60);
	};
	mirar();
}

/** Abre la pantalla que baja de `url` en `destino`. Devuelve la función que la cierra. */
export function abrirPantalla(destino, url, { alVer, alCerrar }) {
	const canal = new CanalSoloBajada(url);
	const rfb = new RFB(destino, canal, { shared: true });
	let abierta = true;
	rfb.viewOnly = true;
	rfb.focusOnClick = false;
	// La escala la pone estilo.css: noVNC mide la caja al cambiar de tamaño, a mitad de la animación de maximizar, y se queda corta.
	rfb.background = "transparent";
	rfb.addEventListener("connect", () => {
		canal.saludado = true;
		setTimeout(() => canal.repasar(), 0);
		alPintar(destino, () => { if (abierta) alVer(); });
	});
	rfb.addEventListener("disconnect", () => {
		const cortada = abierta;
		abierta = false;
		if (cortada) alCerrar();
	});
	return () => {
		if (!abierta) return;
		abierta = false;
		rfb.disconnect();
	};
}

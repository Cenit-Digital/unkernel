// SPDX-License-Identifier: MIT
// El vídeo de una máquina en `destino`. Baja, se descodifica y se pinta en un hilo aparte (video-hilo.js).

const PRIMERO_MS = 5000;

export const hayVideo = () => "VideoDecoder" in globalThis && "transferControlToOffscreen" in HTMLCanvasElement.prototype;

/** Abre el vídeo que baja de `url`. Devuelve la función que lo cierra. */
export function abrirVideo(destino, url, { alVer, alCerrar }) {
	const lienzo = document.createElement("canvas");
	const hilo = new Worker(new URL("./video-hilo.js", import.meta.url), { type: "module" });
	const terminar = (avisar) => {
		if (!hilo.onmessage) return;
		hilo.onmessage = hilo.onerror = null;
		clearTimeout(limite);
		hilo.terminate();
		lienzo.remove();
		if (avisar) alCerrar();
	};
	const limite = setTimeout(() => terminar(true), PRIMERO_MS);
	hilo.onmessage = ({ data }) => {
		if (data !== "visto") return terminar(true);
		clearTimeout(limite);
		destino.append(lienzo);
		alVer();
	};
	hilo.onerror = () => terminar(true);
	const fuera = lienzo.transferControlToOffscreen();
	hilo.postMessage({ url: new URL(url, location.href).href, lienzo: fuera }, [fuera]);
	return () => terminar(false);
}

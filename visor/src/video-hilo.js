// SPDX-License-Identifier: MIT
// Fotogramas H.264 que bajan por un GET y descodifica el navegador (WebCodecs). No hay subida. Cada fotograma: 4 bytes de
// largo (de lo que sigue), 1 de «completo», 4 con el reloj del servidor en milisegundos y el H.264 en formato Annex B.

const MAXIMO = 8 * 1024 * 1024;
const CABEZA = 5;
const EN_COLA = 4;
// Con poco caudal, unas colas pequeñas guardan segundos de vídeo: si el retraso crece, se vuelve a empezar por el presente.
const RETRASO_MS = 700;
const ENTRE_SALTOS_MS = 5000;

/** «avc1.PPCCLL» del SPS (perfil, restricciones y nivel), o null si el fotograma no lo trae. */
function codec(h264) {
	for (let i = 0; i + 6 < h264.length; i++) {
		if (h264[i] === 0 && h264[i + 1] === 0 && h264[i + 2] === 1 && (h264[i + 3] & 0x1f) === 7) {
			return `avc1.${[...h264.subarray(i + 4, i + 7)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
		}
	}
	return null;
}

/** Parte la bajada en fotogramas. */
async function* fotogramas(lector) {
	let resto = new Uint8Array(0);
	for (;;) {
		const { done, value } = await lector.read();
		if (done) return;
		const junto = new Uint8Array(resto.length + value.length);
		junto.set(resto);
		junto.set(value, resto.length);
		const vista = new DataView(junto.buffer);
		let i = 0;
		while (junto.length - i >= 4) {
			const largo = vista.getUint32(i);
			if (largo <= CABEZA || largo > MAXIMO) throw new Error("fotograma no válido");
			if (junto.length - i - 4 < largo) break;
			yield { completo: junto[i + 4] === 1, reloj: vista.getUint32(i + 5), datos: junto.subarray(i + 4 + CABEZA, i + 4 + largo) };
			i += 4 + largo;
		}
		resto = junto.slice(i);
	}
}

/** Baja y descodifica hasta que se corta (falso) o hasta que va con retraso (verdadero: hay que empezar de nuevo). */
async function bajar(url, decodificador, saltar) {
	const control = new AbortController();
	try {
		const r = await fetch(url, { cache: "no-store", signal: control.signal });
		if (!r.ok) return false;
		let actual = "", menor = Infinity;
		for await (const { completo, reloj, datos } of fotogramas(r.body.getReader())) {
			const nuevo = completo && codec(datos);
			if (nuevo && nuevo !== actual) decodificador.configure({ codec: actual = nuevo, optimizeForLatency: true });
			if (!actual) continue;
			decodificador.decode(new EncodedVideoChunk({ type: completo ? "key" : "delta", timestamp: reloj * 1000, data: datos }));
			while (decodificador.decodeQueueSize > EN_COLA) await new Promise((s) => setTimeout(s, 2));
			const viaje = performance.now() - reloj;
			menor = Math.min(menor, viaje);
			if (viaje - menor > RETRASO_MS && saltar()) return true;
		}
		return false;
	} finally {
		control.abort();
	}
}

self.onmessage = async ({ data: { url, lienzo } }) => {
	const pincel = lienzo.getContext("2d", { alpha: false, desynchronized: true });
	// Pintar cuesta más que descodificar: se pinta solo el último fotograma, una vez por refresco de la pantalla.
	let ultimo = null, visto = false, salto = performance.now();
	const pintar = () => {
		const f = ultimo;
		ultimo = null;
		if (lienzo.width !== f.displayWidth || lienzo.height !== f.displayHeight) {
			lienzo.width = f.displayWidth;
			lienzo.height = f.displayHeight;
		}
		pincel.drawImage(f, 0, 0);
		f.close();
		if (!visto) self.postMessage("visto");
		visto = true;
	};
	const decodificador = new VideoDecoder({
		output(f) {
			if (ultimo) ultimo.close();
			else requestAnimationFrame(pintar);
			ultimo = f;
		},
		error: () => self.postMessage("cortado"),
	});
	const saltar = () => {
		if (performance.now() - salto < ENTRE_SALTOS_MS) return false;
		salto = performance.now();
		return true;
	};
	try {
		while (await bajar(url, decodificador, saltar)) decodificador.reset();
	} catch { /* cortado o no válido: se trata igual */ }
	self.postMessage("cortado");
};

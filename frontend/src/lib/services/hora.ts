/**
 * La hora del servidor, para que el reloj de la ronda coincida aunque un celular tenga la hora mal. Sale del encabezado
 * `Date` con el que Hosting contesta cualquier pedido: no gasta lecturas de Firestore. Da los segundos sin decimales, así
 * que el error es de medio segundo, más lo que tarde el pedido.
 */
const ESPERA = 8000;
const INTENTOS = 3;

export class HoraServidor {
	#muestra: { servidor: number; fecha: number; corrido: number } | null = null;
	#pedido: Promise<boolean> | null = null;

	get lista() {
		return this.#muestra !== null;
	}

	/** Milisegundos, como `Date.now()`, o `null` si todavía no se sabe. */
	ahora(): number | null {
		return this.#muestra && this.#muestra.servidor + (Date.now() - this.#muestra.fecha);
	}

	/**
	 * Cambiaron la hora del celular, o estuvo dormido. Hay que volver a preguntar: el contador interno no se entera de un
	 * cambio de hora, pero en algunos celulares se frena mientras duermen.
	 */
	get dudosa() {
		const m = this.#muestra;
		return !!m && Math.abs(Date.now() - m.fecha - (performance.now() - m.corrido)) > 1000;
	}

	/** Pregunta la hora. Da `false` si no hubo respuesta. */
	sincronizar(): Promise<boolean> {
		return (this.#pedido ??= this.#preguntar().finally(() => (this.#pedido = null)));
	}

	async #preguntar() {
		for (let i = 0; i < INTENTOS; i++) {
			const sirve = await this.#medir();
			if (sirve !== 'vieja') return sirve;
		}
		return false;
	}

	async #medir(): Promise<boolean | 'vieja'> {
		const antes = performance.now();
		const fechaAntes = Date.now();
		try {
			// La dirección siempre distinta evita una respuesta guardada, que traería una hora vieja.
			const r = await fetch(`/robots.txt?hora=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(ESPERA) });
			const servidor = Date.parse(r.headers.get('date') ?? '');
			if (!servidor) return false;
			const corrido = performance.now();
			const fecha = Date.now();
			const tardo = corrido - antes;
			// El celular se durmió con el pedido en camino, o le cambiaron la hora: la respuesta puede ser de hace rato.
			// Según el celular, se nota en los dos contadores o solo en la fecha.
			if (tardo > ESPERA || Math.abs(fecha - fechaAntes - tardo) > 1000) return 'vieja';
			this.#muestra = { servidor: servidor + 500 + tardo / 2, fecha, corrido };
			return true;
		} catch {
			return false;
		}
	}
}

/** Una sola para toda la app: no se vuelve a preguntar al pasar de una página a otra. */
export const horaServidor = new HoraServidor();

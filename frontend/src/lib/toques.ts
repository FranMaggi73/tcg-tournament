/** Dos toques más juntos que esto son uno solo que rebotó. */
export const QUIETO = 350;
const CERCA = 30;

/**
 * Decide qué toques valen al cargar resultados. Los botones cambian en el mismo lugar, así que un toque doble, o uno que
 * justo cae cuando llega el resultado de otro dispositivo, tocaría algo que la persona no llegó a ver. Solo vale si la
 * mesa lleva un rato igual y sin que nadie la toque; el que no vale vuelve a empezar la espera.
 */
export class Toques {
	#mesas: Record<string, number> = {};
	#ultimo = { cuando: -Infinity, x: 0, y: 0 };

	/** Cambió lo que muestra una mesa. */
	cambio(mesa: string, cuando = performance.now()) {
		this.#mesas[mesa] = cuando;
	}

	/** Usa la hora del toque y no la de ahora: con el celular trabado llega tarde. */
	vale(mesa: string, e: Pick<MouseEvent, 'timeStamp' | 'clientX' | 'clientY' | 'detail'>): boolean {
		const { timeStamp: cuando, clientX: x, clientY: y } = e;
		const quieta = cuando - (this.#mesas[mesa] ?? -Infinity) > QUIETO;
		this.#mesas[mesa] = Math.max(cuando, this.#mesas[mesa] ?? -Infinity);
		// Con teclado (`detail` en 0) no hay lugar que mirar.
		if (e.detail === 0) return quieta;
		// El mismo lugar puede ser ahora otra mesa, si un renglón cambió de alto.
		const rebote = cuando - this.#ultimo.cuando <= QUIETO && Math.hypot(x - this.#ultimo.x, y - this.#ultimo.y) < CERCA;
		this.#ultimo = { cuando, x, y };
		return quieta && !rebote;
	}
}

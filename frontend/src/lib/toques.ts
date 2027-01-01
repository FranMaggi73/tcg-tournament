/** Dos toques más juntos que esto son uno solo que rebotó. */
export const QUIETO = 350;
const CERCA = 30;
/** Nadie mueve el dedo a otro botón en menos que esto. */
const APURADO = 120;

/**
 * Decide qué toques valen al cargar resultados. Los botones cambian en el mismo lugar, así que un toque doble, o uno que
 * justo cae cuando llega el resultado de otro dispositivo, tocaría algo que la persona no llegó a ver. Solo vale si la
 * mesa lleva un rato igual y sin que nadie la toque; el que no vale vuelve a empezar la espera.
 *
 * La excepción es el segundo toque de una partida sin resultado (`seguido`): quien ya sabe cómo salió toca el nombre y el
 * marcador de corrido. Si movió el dedo hasta ahí no es un rebote, y no hay un resultado cargado que se pueda pisar.
 */
export class Toques {
	#mesas: Record<string, number> = {};
	#ultimo = { cuando: -Infinity, x: 0, y: 0 };

	/** Cambió lo que muestra una mesa. */
	cambio(mesa: string, cuando = performance.now()) {
		this.#mesas[mesa] = cuando;
	}

	/** Usa la hora del toque y no la de ahora: con el celular trabado llega tarde. */
	vale(mesa: string, e: Pick<MouseEvent, 'timeStamp' | 'clientX' | 'clientY' | 'detail'>, seguido = false): boolean {
		const { timeStamp: cuando, clientX: x, clientY: y } = e;
		const ultimo = this.#ultimo;
		const quieta = cuando - (this.#mesas[mesa] ?? -Infinity) > QUIETO;
		this.#mesas[mesa] = Math.max(cuando, this.#mesas[mesa] ?? -Infinity);
		// Con teclado (`detail` en 0) no hay lugar que mirar.
		if (e.detail === 0) return quieta;
		// El mismo lugar puede ser ahora otra mesa, si un renglón cambió de alto.
		const rebote = cuando - ultimo.cuando <= QUIETO && Math.hypot(x - ultimo.x, y - ultimo.y) < CERCA;
		this.#ultimo = { cuando, x, y };
		return !rebote && (quieta || (seguido && cuando - ultimo.cuando >= APURADO));
	}
}

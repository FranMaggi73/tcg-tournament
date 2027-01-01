import { untrack } from 'svelte';
import { horaServidor as hora } from '$lib/services/hora';
import { relojDe, restante } from '$lib/torneo/reloj';
import type { TorneoEnVivo } from './torneoEnVivo.svelte';

const CONFIRMAR = 60_000;
const REINTENTAR = 5000;
const PACIENCIA = 3000;

/**
 * Cuánto falta en la ronda de un torneo abierto. Se crea al armar la página. Si el torneo no usa el reloj, no hace nada:
 * ni cuenta ni pregunta la hora.
 */
export class RelojRonda {
	/** El reloj de esta ronda, o `null` si no se usa. */
	reloj = $derived.by(() => relojDe(this.vivo.torneo));
	/** Milisegundos que faltan, en segundos enteros; `null` si todavía no se sabe qué hora es. */
	falta = $state<number | null>(null);
	/** No se puede asegurar que lo que se ve sea lo último: el juez pudo cambiarlo. */
	sinSenal = $state(false);
	pausado = $derived(!!this.reloj?.pausedAt);
	/** Se acabó el tiempo, y es seguro. Las partidas sin resultado pasan a verse como doble derrota. */
	terminado = $derived(!!this.reloj && !this.pausado && this.falta === 0 && !this.sinSenal);

	#horaFallo = false;
	#ultimoIntento = -Infinity;
	#sinConfirmarDesde: number | null = null;

	constructor(readonly vivo: TorneoEnVivo) {
		$effect(() => {
			if (!this.reloj) return;
			// Además de contar, se entera de si hay señal.
			void this.vivo.confirmado;
			untrack(() => this.#latir());
			const cada = setInterval(() => this.#latir(), 250);
			const volver = () => {
				if (document.visibilityState !== 'visible') return;
				this.#ultimoIntento = -Infinity;
				this.#latir();
			};
			const eventos = [[document, 'visibilitychange'], [window, 'online'], [window, 'offline'], [window, 'pageshow']] as const;
			for (const [donde, cual] of eventos) donde.addEventListener(cual, volver);
			return () => {
				clearInterval(cada);
				for (const [donde, cual] of eventos) donde.removeEventListener(cual, volver);
				this.falta = null;
				this.sinSenal = false;
				this.#sinConfirmarDesde = null;
			};
		});
	}

	#latir() {
		const c = this.reloj;
		if (!c) return;
		// Preguntar la hora cada tanto también avisa si se cortó internet, que Firestore tarda en notar.
		const espera = this.#horaFallo || !hora.lista ? REINTENTAR : hora.dudosa ? 1000 : CONFIRMAR;
		if (document.visibilityState === 'visible' && performance.now() - this.#ultimoIntento > espera) {
			this.#ultimoIntento = performance.now();
			hora.sincronizar().then((bien) => {
				this.#horaFallo = !bien;
				this.#latir();
			});
		}

		// Al abrir, lo guardado en el celular llega un instante antes que lo confirmado: se le da un momento.
		if (this.vivo.confirmado) this.#sinConfirmarDesde = null;
		else this.#sinConfirmarDesde ??= performance.now();
		const sinConfirmar = this.#sinConfirmarDesde !== null && performance.now() - this.#sinConfirmarDesde > PACIENCIA;
		this.sinSenal = !navigator.onLine || this.#horaFallo || sinConfirmar;

		// Mientras se vuelve a preguntar la hora, mejor ningún número que uno que puede estar mal.
		const ahora = c.pausedAt ? 0 : hora.dudosa && !this.#horaFallo ? null : hora.ahora();
		this.falta = ahora === null ? null : Math.ceil(restante(c, ahora) / 1000) * 1000;
	}

	/** La hora del servidor, preguntada en el momento, o `null` si no contesta. Para lo que se guarda por el reloj. */
	async ahoraSeguro(): Promise<number | null> {
		return (await hora.sincronizar()) ? hora.ahora() : null;
	}

	/** La hora del servidor para dar una orden. */
	async ahora(): Promise<number> {
		if (!hora.lista || hora.dudosa) await hora.sincronizar();
		return hora.ahora() ?? Date.now();
	}
}

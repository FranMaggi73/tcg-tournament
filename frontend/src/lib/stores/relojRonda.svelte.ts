import { untrack } from 'svelte';
import { horaServidor as hora } from '$lib/services/hora';
import { leerReloj } from '$lib/services/tournament';
import { conLimite } from '$lib/limite';
import { mismoReloj, relojDe, restante } from '$lib/torneo/reloj';
import type { Clock } from '$lib/types/firebase';
import type { TorneoEnVivo } from './torneoEnVivo.svelte';

const CONFIRMAR = 60_000;
const REINTENTAR = 5000;
const PACIENCIA = 3000;
/** Entre dos latidos pasa un cuarto de segundo. Con más que esto, el celular estuvo dormido. */
const DORMIDO = 5000;
/** Cada lectura gasta cupo: si el servidor contestó otra cosa, se espera más a que llegue por la conexión en vivo. */
const RELEER = 15_000;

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
	/** El reloj con el que se confirmó el cero, preguntándole al servidor. Dormirse o quedarse sin señal lo borra. */
	#confirmado = $state.raw<Clock | null>(null);
	/** Se acabó el tiempo, y es seguro. Las partidas sin resultado pasan a verse como doble derrota. */
	terminado = $derived(!this.pausado && this.falta === 0 && !this.sinSenal && mismoReloj(this.reloj, this.#confirmado));

	#horaFallo = false;
	#ultimoIntento = -Infinity;
	#sinConfirmarDesde: number | null = null;
	#latido: { fecha: number; corrido: number } | null = null;
	/** Sube al olvidar: lo que se preguntó antes ya no vale. */
	#vuelta = 0;
	#pregunta: { reloj: Clock; cuando: number; espera: number } | null = null;
	#ceroDesde: number | null = null;

	constructor(readonly vivo: TorneoEnVivo) {
		$effect(() => {
			if (!this.reloj) return;
			// Además de contar, se entera de si hay señal.
			void this.vivo.confirmado;
			untrack(() => this.#latir());
			const cada = setInterval(() => this.#latir(), 250);
			const volver = () => {
				if (document.visibilityState !== 'visible') return;
				this.#olvidar();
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

	/** Mientras dormía, el juez pudo cambiar el reloj, y Firestore tarda en notar que se cortó la conexión. */
	#olvidar() {
		this.#ultimoIntento = -Infinity;
		this.#olvidarCero();
	}

	#olvidarCero() {
		this.#confirmado = null;
		this.#pregunta = null;
		this.#ceroDesde = null;
		this.#vuelta++;
	}

	/** En algunos celulares los contadores arrancan antes de que avisen que volvió la pantalla. */
	#notarSueno() {
		const antes = this.#latido;
		this.#latido = { fecha: Date.now(), corrido: performance.now() };
		if (antes && Math.max(Math.abs(this.#latido.fecha - antes.fecha), this.#latido.corrido - antes.corrido) > DORMIDO) this.#olvidar();
	}

	/** Le pregunta al servidor la hora y el reloj. Recién si es el mismo que se ve, el tiempo está cumplido. */
	#confirmarCero(c: Clock) {
		const p = this.#pregunta;
		if (p && mismoReloj(p.reloj, c) && performance.now() - p.cuando < p.espera) return;
		const esta = (this.#pregunta = { reloj: c, cuando: performance.now(), espera: RELEER });
		const vuelta = this.#vuelta;
		Promise.all([hora.sincronizar(), conLimite(leerReloj(this.vivo.id), 8000, '')]).then(
			([bien, servidor]) => {
				this.#notarSueno();
				if (vuelta === this.#vuelta) {
					this.#horaFallo = !bien;
					if (bien && mismoReloj(servidor, c)) this.#confirmado = c;
				}
				this.#latir();
			},
			() => {
				esta.cuando = performance.now();
				esta.espera = REINTENTAR;
			}
		);
	}

	#latir() {
		const c = this.reloj;
		if (!c) return;
		this.#notarSueno();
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
		const cortado = !navigator.onLine || this.#horaFallo || sinConfirmar;
		if (cortado && this.#confirmado) this.#olvidarCero();

		// Mientras se vuelve a preguntar la hora, mejor ningún número que uno que puede estar mal.
		const ahora = c.pausedAt ? 0 : hora.dudosa && !this.#horaFallo ? null : hora.ahora();
		this.falta = ahora === null ? null : Math.ceil(restante(c, ahora) / 1000) * 1000;

		const porConfirmar = this.falta === 0 && !c.pausedAt && !mismoReloj(c, this.#confirmado);
		if (!porConfirmar) this.#ceroDesde = null;
		else if (document.visibilityState === 'visible') {
			this.#ceroDesde ??= performance.now();
			if (!cortado) this.#confirmarCero(c);
		}
		this.sinSenal = cortado || (this.#ceroDesde !== null && performance.now() - this.#ceroDesde > PACIENCIA);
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

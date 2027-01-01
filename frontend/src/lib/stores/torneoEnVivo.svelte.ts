import { currentRoundId, followMatches, subscribeToPlayers, subscribeToTournament } from '$lib/services/tournament';
import { actualizarEnLista, actualizarMiPuesto } from './misTorneos.svelte';
import { acortar } from '$lib/nombres';
import { rondasCerradas, tablaAlDia } from '$lib/torneo/recorrido';
import type { Match, Player, Tournament } from '$lib/types/firebase';

/**
 * Un torneo abierto: su documento, los jugadores y las partidas de la ronda en curso, en vivo. Lo usan la vista del
 * jugador y la del juez. Llamar a `abrir` en `onMount` y a `cerrar` en `onDestroy`.
 */
export class TorneoEnVivo {
	torneo = $state<Tournament | null>(null);
	/** `null` mientras se leen, o si no hay señal y no están guardados en el celular. */
	jugadores = $state<Player[] | null>(null);
	partidas = $state<Match[] | null>(null);
	estado = $state<'cargando' | 'listo' | 'no-existe' | 'error'>('cargando');
	nombres = $derived(Object.fromEntries((this.jugadores ?? []).map((p) => [p.id, p.name])));

	/** Cómo se escriben en las listas de partidas: ver `acortar`. */
	cortos = $derived(acortar(Object.values(this.nombres)));

	/** La tabla ya tiene los resultados de la ronda en curso: ver `tablaAlDia`. */
	tablaAlDia = $derived(this.torneo ? tablaAlDia(this.torneo, this.jugadores ?? [], this.partidas) : true);

	/** Rondas que ya cuentan en la tabla, o `null` si todavía no se sabe. */
	cerradas = $derived(this.torneo && this.tablaAlDia !== false ? rondasCerradas(this.torneo, this.jugadores ?? [], this.partidas) : null);

	/** El servidor confirmó lo último que se ve del torneo. Falso al abrir y sin señal. */
	confirmado = $state(false);

	#cortar: (() => void)[] = [];
	#seguir: ReturnType<typeof followMatches>;
	#ronda: string | null = null;

	constructor(
		readonly id: string,
		readonly alCambiar: (t: Tournament | null, cambioDeRonda: boolean) => void = () => {}
	) {
		this.#seguir = followMatches(id, (m) => (this.partidas = m), this.#fallo);
	}

	#fallo = (e: unknown) => {
		console.error('Error al leer el torneo:', e);
		this.estado = 'error';
	};

	abrir() {
		this.cerrar();
		this.estado = this.torneo ? 'listo' : 'cargando';
		const recibirJugadores = (p: Player[]) => {
			this.jugadores = p;
			actualizarMiPuesto(this.id, p);
		};
		const recibirTorneo = (t: Tournament | null, confirmado: boolean) => {
			this.confirmado = confirmado;
			this.#recibir(t);
		};
		this.#cortar = [subscribeToTournament(this.id, recibirTorneo, this.#fallo), subscribeToPlayers(this.id, recibirJugadores, this.#fallo)];
	}

	cerrar() {
		this.#cortar.forEach((c) => c());
		this.#cortar = [];
		this.#seguir.stop();
		this.#ronda = null;
		this.confirmado = false;
	}

	#recibir(t: Tournament | null) {
		if (!t) {
			this.estado = 'no-existe';
			this.alCambiar(null, false);
			return;
		}
		this.torneo = t;
		this.estado = 'listo';
		actualizarEnLista(t);
		// Las partidas se siguen de nuevo solo si cambió la ronda, no con cada resultado. El id va en la clave: volver
		// atrás y avanzar otra vez da el mismo número con otra ronda.
		const ronda = `${t.currentRound}|${t.currentRoundId ?? ''}`;
		const cambio = ronda !== this.#ronda;
		if (cambio) {
			this.#ronda = ronda;
			this.partidas = null;
			if (t.currentRound > 0) this.#seguir.follow(() => currentRoundId(t)).catch(this.#fallo);
			else this.#seguir.stop();
		}
		this.alCambiar(t, cambio);
	}

	corto(id: string): string {
		return this.cortos[this.nombre(id)] ?? this.nombre(id);
	}

	nombre(id: string): string {
		return this.nombres[id] || 'Jugador';
	}
}

/** Las partidas con su número de mesa. El orden es el de Firestore, igual en todos los celulares; el BYE va al final. */
export function enMesas(partidas: Match[]): { partida: Match; mesa: number | null }[] {
	const conRival = partidas.filter((m) => m.player2Id !== 'BYE');
	return [
		...conRival.map((partida, i) => ({ partida, mesa: i + 1 })),
		...partidas.filter((m) => m.player2Id === 'BYE').map((partida) => ({ partida, mesa: null }))
	];
}

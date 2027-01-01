import { tournamentApi } from '$lib/services/tournament_api';
import { quienCargo } from '$lib/torneo/carga';
import type { TorneoEnVivo } from './torneoEnVivo.svelte';

/** Lo que tarda en llegar la tabla cuando la rehace el mismo juez al cargar: con esto no se hace dos veces. */
const ESPERA = 1500;
/**
 * Después de la primera vez en la ronda se espera más, y cada cambio vuelve a empezar la cuenta: rehacerla lee el torneo
 * entero y todos reciben las fichas que cambian. Así varios cambios seguidos cuestan uno solo.
 */
const ESPERA_OTRA = 20_000;
const REINTENTO = 15_000;

/**
 * Con el torneo abierto en el celular del juez, rehace la tabla cuando la ronda la cerró o la cambió un jugador. Se llama al
 * armar la página. Si nadie lo tiene abierto, la tabla se pone al día cuando el juez entra o arma la ronda siguiente.
 */
export function mantenerTabla(vivo: TorneoEnVivo, esJuez: () => boolean) {
	let hecha = { ronda: '', ganadores: '' };
	let intentos = $state(0);
	$effect(() => {
		void intentos;
		const { torneo: t, partidas, tablaAlDia: alDia } = vivo;
		if (!esJuez() || !t || !partidas || !vivo.confirmado || alDia === true) return;
		const ronda = t.currentRoundId ?? '';
		const ganadores = partidas.map((m) => `${m.id}:${m.winnerId}`).join();
		if (hecha.ronda === ronda && hecha.ganadores === ganadores) return;
		if (alDia === null && !partidas.some((m) => ['player1', 'player2', 'both'].includes(quienCargo(m) ?? ''))) return;
		const espera = setTimeout(async () => {
			hecha = { ronda, ganadores };
			try {
				await tournamentApi.refreshStandings(t.id);
			} catch {
				hecha.ganadores = '';
				if (intentos < 10) setTimeout(() => intentos++, REINTENTO);
			}
		}, hecha.ronda === ronda ? ESPERA_OTRA : ESPERA);
		return () => clearTimeout(espera);
	});
}

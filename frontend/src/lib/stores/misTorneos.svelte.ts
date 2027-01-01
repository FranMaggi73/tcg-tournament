import { authStore } from './auth.svelte';
import { getMyTournaments, type MyTournament } from '$lib/services/tournament';
import { tournamentApi } from '$lib/services/tournament_api';
import type { Player, Tournament } from '$lib/types/firebase';

/** La lista de inicio. Queda guardada mientras la app está abierta: volver atrás la muestra al instante. */
export const misTorneos = $state<{ uid: string; lista: MyTournament[] | null; codigos: Record<string, string>; fallo: boolean }>({
	uid: '',
	lista: null,
	codigos: {},
	fallo: false
});

const VIGENCIA = 30_000;
let leido = 0;

/** Lee la lista, salvo que se haya leído recién: entrar y salir de un torneo no gasta lecturas de nuevo. */
export async function cargarMisTorneos() {
	const uid = authStore.user?.uid;
	if (!uid) return;
	if (misTorneos.uid !== uid) Object.assign(misTorneos, { uid, lista: null, codigos: {} });
	else if (misTorneos.lista && Date.now() - leido < VIGENCIA) return;
	misTorneos.fallo = false;
	try {
		const lista = await getMyTournaments(uid);
		if (misTorneos.uid !== uid) return;
		misTorneos.lista = lista;
		leido = Date.now();
		if (lista.some((m) => m.isJudge && m.tournament.status === 'registration')) {
			const codigos = await tournamentApi.getInviteCodes().catch(() => ({}));
			if (misTorneos.uid === uid) misTorneos.codigos = codigos;
		}
	} catch (e) {
		console.error('Error al leer los torneos:', e);
		if (misTorneos.uid === uid) misTorneos.fallo = true;
	}
}

/** Lo que se ve en vivo dentro de un torneo también actualiza la lista. */
export function actualizarEnLista(t: Tournament) {
	const entrada = misTorneos.lista?.find((m) => m.tournament.id === t.id);
	if (entrada) entrada.tournament = t;
}

/** Mi puesto y mis puntos, con los jugadores que ya se están viendo en vivo. */
export function actualizarMiPuesto(tournamentId: string, jugadores: Player[]) {
	const entrada = misTorneos.lista?.find((m) => m.tournament.id === tournamentId);
	const yo = jugadores.find((p) => p.uid && p.uid === misTorneos.uid);
	if (entrada && yo) entrada.me = yo;
}

/** La próxima vez se lee de nuevo: se creó, borró o sumó un torneo. */
export function olvidarMisTorneos() {
	leido = 0;
	misTorneos.lista = null;
}

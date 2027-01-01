import { authStore } from './auth.svelte';
import { misTorneos } from './misTorneos.svelte';
import { getMyLeagues } from '$lib/services/league';
import type { League } from '$lib/types/firebase';

/** Las ligas del inicio. Quedan guardadas mientras la app está abierta, igual que `misTorneos`. */
export const misLigas = $state<{ uid: string; lista: League[] | null }>({ uid: '', lista: null });

const VIGENCIA = 30_000;
let leido = 0;

/** Va después de `cargarMisTorneos`: las ligas que juego salen de mis torneos, sin otra consulta. */
export async function cargarMisLigas() {
	const uid = authStore.user?.uid;
	if (!uid) return;
	if (misLigas.uid !== uid) Object.assign(misLigas, { uid, lista: null });
	else if (misLigas.lista && Date.now() - leido < VIGENCIA) return;
	const mias = (misTorneos.lista ?? []).filter((m) => m.me && m.tournament.status !== 'registration').map((m) => m.tournament.leagueId ?? '');
	try {
		const lista = await getMyLeagues(uid, [...new Set(mias.filter(Boolean))]);
		if (misLigas.uid !== uid) return;
		misLigas.lista = lista;
		leido = Date.now();
	} catch (e) {
		// Lo principal del inicio son los torneos: si esto falla, se ve igual.
		console.error('Error al leer las ligas:', e);
	}
}

/** Lo que se ve en vivo dentro de una liga también actualiza la lista. */
export function actualizarLigaEnLista(liga: League) {
	const i = misLigas.lista?.findIndex((l) => l.id === liga.id) ?? -1;
	if (i >= 0) misLigas.lista![i] = liga;
}

/** La próxima vez se lee de nuevo: se creó, cambió o borró una liga. */
export function olvidarMisLigas() {
	leido = 0;
}

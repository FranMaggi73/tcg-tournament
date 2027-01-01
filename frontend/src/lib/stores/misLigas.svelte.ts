import { authStore } from './auth.svelte';
import { misTorneos } from './misTorneos.svelte';
import { getMyLeagues } from '$lib/services/league';
import type { League } from '$lib/types/firebase';


/** Las ligas del inicio. Quedan guardadas mientras la app está abierta, igual que `misTorneos`. */
export const misLigas = $state<{
	uid: string;
	lista: League[] | null;
	/** Torneos terminados que le falta sumar a cada una. */
	porSumar: Record<string, number>;
	/** Sin señal: la lista es la última que se vio. */
	guardada: boolean;
}>({ uid: '', lista: null, porSumar: {}, guardada: false });

const VIGENCIA = 30_000;
let leido = 0;

/** Va después de `cargarMisTorneos`, para no leer de nuevo en qué están los torneos que juego. */
export async function cargarMisLigas() {
	const uid = authStore.user?.uid;
	if (!uid) return;
	if (misLigas.uid !== uid) Object.assign(misLigas, { uid, lista: null, porSumar: {}, guardada: false });
	else if (misLigas.lista && Date.now() - leido < VIGENCIA) return;
	try {
		const jugados = Object.fromEntries((misTorneos.lista ?? []).filter((m) => m.me).map((m) => [m.tournament.id, m.tournament.status]));
		const { ligas, porSumar, guardada } = await getMyLeagues(uid, jugados);
		if (misLigas.uid !== uid) return;
		Object.assign(misLigas, { lista: ligas, porSumar, guardada });
		// Sin señal no vale como leída: se prueba de nuevo al volver al inicio.
		leido = guardada ? 0 : Date.now();
	} catch (e) {
		// Lo principal del inicio son los torneos: si esto falla, se ve igual.
		console.error('Error al leer las ligas:', e);
	}
}

/** Lo que se ve en vivo dentro de una liga también actualiza la lista. */
export function actualizarLigaEnLista(liga: League, porSumar: number) {
	misLigas.porSumar[liga.id] = porSumar;
	const i = misLigas.lista?.findIndex((l) => l.id === liga.id) ?? -1;
	if (i >= 0) misLigas.lista![i] = liga;
}

/** Ya no la puedo ver. */
export function quitarLigaDeLista(id: string) {
	if (misLigas.lista) misLigas.lista = misLigas.lista.filter((l) => l.id !== id);
}

/** La próxima vez se lee de nuevo: se creó, cambió o borró una liga. */
export function olvidarMisLigas() {
	leido = 0;
}

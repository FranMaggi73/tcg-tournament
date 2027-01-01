import { AvisoError, accion, transaccion, usuarioActual } from '$lib/services/acciones';
import { db } from '$lib/services/firebase';
import { anotados, MAX_TORNEOS, miembros, PUNTOS, puestosFinales, RESTO } from '$lib/liga/tabla';
import {
	collection,
	deleteDoc,
	deleteField,
	doc,
	getDoc,
	getDocs,
	getDocsFromServer,
	onSnapshot,
	query,
	serverTimestamp,
	setDoc,
	where,
	type DocumentSnapshot,
	type Transaction
} from 'firebase/firestore';
import type { League, LeaguePlayer, Player, Tournament } from '$lib/types/firebase';

export const ligaRef = (id: string) => doc(db, 'leagues', id);
const torneoRef = (id: string) => doc(db, 'tournaments', id);

const aLiga = (d: DocumentSnapshot) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }) as League;

// ── Lecturas ──

/** Las ligas que organizo y las de los torneos que juego. Una lectura por liga: con ese documento ya sale la tabla. */
export async function getMyLeagues(uid: string, deMisTorneos: string[]): Promise<League[]> {
	const mias = (await getDocs(query(collection(db, 'leagues'), where('createdBy', '==', uid)))).docs;
	const otras = deMisTorneos.filter((id) => !mias.some((d) => d.id === id));
	// Puede no dejarme verla: si me anoté y abandoné antes de empezar, no jugué.
	const leidas = await Promise.all(otras.map((id) => getDoc(ligaRef(id)).catch(() => null)));
	return [...mias, ...leidas.filter((d) => d?.exists())].map((d) => aLiga(d!));
}

/** `null` es que no existe o que no se puede ver. */
export function subscribeToLeague(id: string, callback: (liga: League | null) => void, onError: (e: Error) => void) {
	return onSnapshot(
		ligaRef(id),
		(d) => {
			if (d.exists()) callback(aLiga(d));
			else if (!d.metadata.fromCache) callback(null);
		},
		(e) => (e.code === 'permission-denied' ? callback(null) : onError(e))
	);
}

/** Mis torneos que no están en ninguna liga, para elegir cuál sumar. */
export async function getTorneosSueltos(): Promise<Tournament[]> {
	const snap = await getDocs(query(collection(db, 'tournaments'), where('createdBy', '==', usuarioActual().uid)));
	return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Tournament).filter((t) => !t.leagueId && !t.deleting);
}

// ── Lo que hace cada torneo con su liga, adentro de su propia transacción ──

/** La liga del torneo, o `null` si es suelto. Es una lectura más: va antes de cualquier escritura. */
export async function leerLigaDe(tx: Transaction, t: Tournament): Promise<League | null> {
	if (!t.leagueId) return null;
	const snap = await tx.get(ligaRef(t.leagueId));
	return snap.exists() && snap.data().tournaments[t.id] ? aLiga(snap) : null;
}

const guardarTorneos = (tx: Transaction, id: string, tournaments: League['tournaments']) => tx.update(ligaRef(id), { tournaments, members: miembros(tournaments) });

/** Reemplaza lo que la liga sabe del torneo: guardarlo dos veces no suma dos veces. */
export function guardarEnLiga(tx: Transaction, liga: League, t: Tournament, players: LeaguePlayer[], done: boolean) {
	// Una liga terminada no se toca, pero no por eso se traba el torneo.
	if (liga.status === 'closed') return;
	guardarTorneos(tx, liga.id, { ...liga.tournaments, [t.id]: { name: t.name, date: t.date ?? null, done, players } });
}

export function sacarDeLiga(tx: Transaction, liga: League, torneoId: string) {
	const { [torneoId]: _, ...quedan } = liga.tournaments;
	guardarTorneos(tx, liga.id, quedan);
}

// ── Lo que hace el organizador ──

async function leerMia(tx: Transaction, id: string, abierta = true): Promise<League> {
	const snap = await tx.get(ligaRef(id));
	if (!snap.exists()) throw new AvisoError('La liga ya no existe.');
	const liga = aLiga(snap);
	if (liga.createdBy !== usuarioActual().uid) throw new AvisoError('Solo el organizador puede hacer esto.');
	if (abierta && liga.status !== 'open') throw new AvisoError('La liga está terminada. Para cambiarla, primero reabrila.');
	return liga;
}

async function leerTorneo(tx: Transaction, id: string): Promise<Tournament | null> {
	const snap = await tx.get(torneoRef(id));
	return snap.exists() ? ({ ...snap.data(), id } as Tournament) : null;
}

/** Lo que va a la liga según en qué está el torneo. Los jugadores se leen solo si ya empezó. */
async function paraLiga(t: Tournament): Promise<[LeaguePlayer[], boolean]> {
	if (t.status === 'registration') return [[], false];
	const jugadores = (await getDocsFromServer(collection(db, 'tournaments', t.id, 'players'))).docs.map((d) => ({ ...d.data(), id: d.id }) as Player);
	return t.status === 'completed' ? [puestosFinales(jugadores), true] : [anotados(jugadores), false];
}

export type CambiosLiga = Pick<League, 'name' | 'points' | 'rest'>;

export const leagueApi = {
	createLeague: ({ name, points = PUNTOS, rest = RESTO }: { name: string; points?: number[]; rest?: number }) =>
		accion(async () => {
			if (!name.trim()) throw new AvisoError('Ponele un nombre a la liga.');
			const ref = doc(collection(db, 'leagues'));
			await setDoc(ref, {
				id: ref.id,
				name: name.trim().slice(0, 60),
				createdBy: usuarioActual().uid,
				createdAt: serverTimestamp(),
				status: 'open',
				points,
				rest,
				tournaments: {},
				members: [],
				links: {}
			});
			return ref.id;
		}),

	/** Cambia el nombre o los puntos. La tabla sale de los puestos, así que se recalcula sola. */
	updateLeague: (id: string, { name, points, rest }: CambiosLiga) =>
		accion(() =>
			transaccion(async (tx) => {
				if (!name.trim()) throw new AvisoError('Ponele un nombre a la liga.');
				await leerMia(tx, id);
				tx.update(ligaRef(id), { name: name.trim().slice(0, 60), points, rest });
			})
		),

	/** Suma un torneo propio que ya existe. No le cambia nada más que a qué liga pertenece. */
	addTournament: (id: string, torneoId: string) =>
		accion(() =>
			transaccion(async (tx) => {
				const [liga, t] = [await leerMia(tx, id), await leerTorneo(tx, torneoId)];
				if (!t || t.deleting) throw new AvisoError('El torneo ya no existe.');
				if (t.createdBy !== usuarioActual().uid) throw new AvisoError('Solo podés sumar torneos tuyos.');
				if (t.leagueId === id) return;
				if (t.leagueId) throw new AvisoError('Este torneo ya está en otra liga.');
				if (Object.keys(liga.tournaments).length >= MAX_TORNEOS) throw new AvisoError(`Una liga puede tener hasta ${MAX_TORNEOS} torneos.`);
				const [players, done] = await paraLiga(t);
				guardarEnLiga(tx, liga, t, players, done);
				tx.update(torneoRef(torneoId), { leagueId: id });
			})
		),

	/** Saca un torneo de la liga. El torneo sigue igual, suelto. */
	removeTournament: (id: string, torneoId: string) =>
		accion(() =>
			transaccion(async (tx) => {
				const [liga, t] = [await leerMia(tx, id), await leerTorneo(tx, torneoId)];
				if (!liga.tournaments[torneoId]) return;
				sacarDeLiga(tx, liga, torneoId);
				if (t?.leagueId === id) tx.update(torneoRef(torneoId), { leagueId: deleteField() });
			})
		),

	/**
	 * Pone al día un torneo que en la liga figura sin terminar. Hace falta solo si se empezó o finalizó con una versión
	 * anterior de la app, que no conoce las ligas. Si no cambió nada, no escribe.
	 */
	syncTournament: (id: string, torneoId: string) =>
		accion(() =>
			transaccion(async (tx) => {
				const [liga, t] = [await leerMia(tx, id), await leerTorneo(tx, torneoId)];
				const guardado = liga.tournaments[torneoId];
				if (!guardado || guardado.done) return;
				if (!t) return sacarDeLiga(tx, liga, torneoId);
				if (!desactualizado(t, guardado.players.length)) return;
				const [players, done] = await paraLiga(t);
				if (done || players.length > 0) guardarEnLiga(tx, liga, t, players, done);
			})
		),

	/** Dice quién es cada jugador sin cuenta. `cambiar` recibe las uniones guardadas, para no pisar las de otra pestaña. */
	setLinks: (id: string, cambiar: (liga: League) => League['links']) =>
		accion(() =>
			transaccion(async (tx) => {
				const liga = await leerMia(tx, id);
				tx.update(ligaRef(id), { links: cambiar(liga) });
			})
		),

	closeLeague: (id: string) =>
		accion(() =>
			transaccion(async (tx) => {
				const torneos = Object.values((await leerMia(tx, id)).tournaments);
				if (torneos.length === 0) throw new AvisoError('La liga todavía no tiene torneos.');
				if (torneos.some((t) => !t.done)) throw new AvisoError('Hay torneos sin terminar. Finalizalos o sacalos de la liga.');
				tx.update(ligaRef(id), { status: 'closed' });
			})
		),

	reopenLeague: (id: string) =>
		accion(() =>
			transaccion(async (tx) => {
				await leerMia(tx, id, false);
				tx.update(ligaRef(id), { status: 'open' });
			})
		),

	/** Solo una liga sin torneos: así ninguno queda apuntando a algo que no existe. */
	deleteLeague: (id: string) => accion(() => deleteDoc(ligaRef(id)))
};

/** La liga no se enteró de que el torneo empezó o terminó. */
export const desactualizado = (t: Tournament, jugadoresEnLiga: number) =>
	t.status === 'completed' || (t.status === 'playing' && t.currentRound > 0 && jugadoresEnLiga === 0);

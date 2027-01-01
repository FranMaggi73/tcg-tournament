import { AvisoError, accion, sinConexion, transaccion, usuarioActual } from '$lib/services/acciones';
import { db } from '$lib/services/firebase';
import { currentRoundId, getTournament } from '$lib/services/tournament';
import { anotados, conResultado, entra, leerLiga, MAX_TORNEOS, miembros, PUNTOS, puestosFinales, RESTO } from '$lib/liga/tabla';
import {
	collection,
	deleteDoc,
	deleteField,
	doc,
	FieldPath,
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
import type { League, LeaguePlayer, Match, Player, Tournament } from '$lib/types/firebase';

export const ligaRef = (id: string) => doc(db, 'leagues', id);
const torneoRef = (id: string) => doc(db, 'tournaments', id);

const aLiga = (d: DocumentSnapshot) => leerLiga(d.id, d.data({ serverTimestamps: 'estimate' }));

// ── Lecturas ──

export interface MyLeagues {
	ligas: League[];
	/** Cuántos torneos terminados le falta sumar a cada una, por id. */
	porSumar: Record<string, number>;
	/** Sale de la memoria del celular: puede faltar lo último. */
	guardada: boolean;
}

/**
 * Las ligas que organizo y las que juego, con dos consultas: una lectura por liga, y una por consulta aunque no haya
 * ninguna. No salen del `leagueId` de mis torneos porque los terminados se leen una sola vez por celular, y un torneo ya
 * terminado puede entrar a una liga después. `misTorneos` es el estado de los que juego, por id.
 */
export async function getMyLeagues(uid: string, misTorneos: Record<string, Tournament['status']>): Promise<MyLeagues> {
	const ligas = collection(db, 'leagues');
	const [mias, juego] = await Promise.all([getDocs(query(ligas, where('createdBy', '==', uid))), getDocs(query(ligas, where('members', 'array-contains', uid)))]);
	const guardada = mias.metadata.fromCache || juego.metadata.fromCache;
	if (guardada && mias.empty && juego.empty) throw sinConexion();
	const propias = new Set(mias.docs.map((d) => d.id));
	const lista = [
		...mias.docs.map(aLiga),
		// Un desconocido podría ponerme en la suya: vale solo si tiene un torneo que juego.
		...juego.docs.filter((d) => !propias.has(d.id)).map(aLiga).filter((l) => Object.keys(l.tournaments).some((t) => Object.hasOwn(misTorneos, t)))
	];
	// Los que figuran sin terminar y juego ya están leídos: se lee solo el resto.
	const termino = async (t: string) => (Object.hasOwn(misTorneos, t) ? misTorneos[t] : (await getTournament(t).catch(() => null))?.status) === 'completed';
	const cuentas = await Promise.all(
		lista.map(async (l) => {
			const sin = l.status === 'open' ? Object.keys(l.tournaments).filter((t) => !l.tournaments[t].done) : [];
			return [l.id, (await Promise.all(sin.map(termino))).filter(Boolean).length] as const;
		})
	);
	return { ligas: lista, porSumar: Object.fromEntries(cuentas), guardada };
}

/** `null` es que no existe o que no se puede ver. `confirmada` es falso mientras lo que llega sale de la memoria del celular. */
export function subscribeToLeague(id: string, callback: (liga: League | null, confirmada: boolean) => void, onError: (e: Error) => void) {
	return onSnapshot(
		ligaRef(id),
		{ includeMetadataChanges: true },
		(d) => {
			if (d.exists()) callback(aLiga(d), !d.metadata.fromCache);
			else if (!d.metadata.fromCache) callback(null, true);
		},
		(e) => (e.code === 'permission-denied' ? callback(null, true) : onError(e))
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
	const liga = snap.exists() ? aLiga(snap) : null;
	return liga && Object.hasOwn(liga.tournaments, t.id) ? liga : null;
}

/** Escribe solo la parte de ese torneo: las reglas lo piden, y lo demás queda como estaba. */
const guardarTorneo = (tx: Transaction, id: string, torneoId: string, copia: unknown, tournaments: League['tournaments']) =>
	tx.update(ligaRef(id), new FieldPath('tournaments', torneoId), copia, 'members', miembros(tournaments), 'changed', torneoId);

/**
 * Reemplaza lo que la liga sabe del torneo: guardarlo dos veces no suma dos veces. Da `false` si no lo guardó porque no entra
 * o porque la liga está terminada: no por eso se traba el torneo.
 */
export function guardarEnLiga(tx: Transaction, liga: League, t: Tournament, players: LeaguePlayer[], done: boolean): boolean {
	if (liga.status === 'closed') return false;
	const copia = { name: t.name ?? '', date: t.date ?? null, done, players };
	const tournaments = { ...liga.tournaments, [t.id]: copia };
	if (!entra({ ...liga, tournaments, members: miembros(tournaments) })) return false;
	guardarTorneo(tx, liga.id, t.id, copia, tournaments);
	return true;
}

export const LIGA_LLENA = 'La liga llegó a su tamaño máximo y este torneo no entra. Sacá alguno de la liga, o creá otra para los que siguen.';

export function sacarDeLiga(tx: Transaction, liga: League, torneoId: string) {
	const { [torneoId]: _, ...quedan } = liga.tournaments;
	guardarTorneo(tx, liga.id, torneoId, deleteField(), quedan);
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
	const conPartida = await emparejados(t, jugadores);
	if (t.status === 'completed') return [puestosFinales(jugadores, conPartida), true];
	return [anotados(jugadores.filter((p) => conResultado(p) || conPartida.has(p.id))), false];
}

/**
 * De quienes no tienen ningún resultado, los que igual tuvieron partida. Solo puede haber quedado sin resultado la última
 * ronda: para armar la siguiente tienen que estar todos. Si nadie está en duda no lee nada.
 */
async function emparejados(t: Tournament, jugadores: Player[]): Promise<Set<string>> {
	if (t.currentRound === 0 || jugadores.every(conResultado)) return new Set();
	const ronda = await currentRoundId(t);
	if (!ronda) return new Set();
	const partidas = (await getDocsFromServer(collection(db, 'tournaments', t.id, 'rounds', ronda, 'matches'))).docs.map((d) => d.data() as Match);
	return new Set(partidas.flatMap((m) => [m.player1Id, m.player2Id]));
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
				links: {},
				changed: ''
			});
			return ref.id;
		}),

	/** Cambia solo lo que se le pasa: lo demás pudo cambiarlo otra pestaña. La tabla sale de los puestos, así que se recalcula sola. */
	updateLeague: (id: string, { name, ...puntos }: Partial<CambiosLiga>) =>
		accion(() =>
			transaccion(async (tx) => {
				if (name !== undefined && !name.trim()) throw new AvisoError('Ponele un nombre a la liga.');
				await leerMia(tx, id);
				tx.update(ligaRef(id), { ...puntos, ...(name === undefined ? {} : { name: name.trim().slice(0, 60) }) });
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
				if (!guardarEnLiga(tx, liga, t, players, done)) throw new AvisoError(LIGA_LLENA);
				tx.update(torneoRef(torneoId), { leagueId: id });
			})
		),

	/** Saca un torneo de la liga. El torneo sigue igual, suelto. */
	removeTournament: (id: string, torneoId: string) =>
		accion(() =>
			transaccion(async (tx) => {
				const [liga, t] = [await leerMia(tx, id), await leerTorneo(tx, torneoId)];
				if (!Object.hasOwn(liga.tournaments, torneoId)) return;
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
				if (!guardarEnLiga(tx, liga, t, players, done)) throw new AvisoError(LIGA_LLENA);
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

/** La liga no se enteró de que el torneo empezó, terminó o volvió a la inscripción. */
export const desactualizado = (t: Tournament, jugadoresEnLiga: number) =>
	t.status === 'completed' || (t.status === 'playing' ? t.currentRound > 0 && jugadoresEnLiga === 0 : jugadoresEnLiga > 0);

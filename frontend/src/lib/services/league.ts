import { AvisoError, accion, enGrupos, sinConexion, transaccion, usuarioActual } from '$lib/services/acciones';
import { db } from '$lib/services/firebase';
import { currentRoundId, getTournament, subscribeToTournament } from '$lib/services/tournament';
import { anotados, conResultado, entra, leerLiga, MAX_TORNEOS, miembros, PUNTOS, puestosFinales, RESTO } from '$lib/liga/tabla';
import {
	collection,
	deleteDoc,
	deleteField,
	doc,
	FieldPath,
	getDoc,
	getDocs,
	getDocsFromServer,
	limit,
	onSnapshot,
	query,
	serverTimestamp,
	setDoc,
	where,
	type DocumentSnapshot,
	type Transaction
} from 'firebase/firestore';
import type { League, LeaguePlayer, Match, Player, Round, Tournament } from '$lib/types/firebase';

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

/** Lo que acepta Firestore en un `in`. */
const JUECES = 30;
/** Ligas que se leen por consulta: más que las que juega cualquiera con los mismos organizadores. */
const TOPE_LIGAS = 20;

/**
 * Las ligas que organizo y las que juego: una lectura por liga, y una por consulta aunque no haya ninguna. No salen del
 * `leagueId` de mis torneos porque los terminados se leen una sola vez por celular, y un torneo ya terminado puede entrar a
 * una liga después. `jugados` son los torneos que juego.
 *
 * Cualquiera puede ponerme en su liga. Por eso se piden solo las de quienes organizaron un torneo que juego, que son las
 * únicas donde ese torneo puede estar: las de un extraño no se leen.
 */
export async function getMyLeagues(uid: string, jugados: Tournament[]): Promise<MyLeagues> {
	const ligas = collection(db, 'leagues');
	const ajenos = jugados.filter((t) => t.createdBy && t.createdBy !== uid);
	const grupos = enGrupos([...new Set(ajenos.map((t) => t.createdBy))], JUECES);
	const [mias, ...juego] = await Promise.all([
		getDocs(query(ligas, where('createdBy', '==', uid))),
		...grupos.map((g) => getDocs(query(ligas, where('members', 'array-contains', uid), where('createdBy', 'in', g), limit(TOPE_LIGAS))))
	]);
	const guardada = [mias, ...juego].some((s) => s.metadata.fromCache);
	if (guardada && [mias, ...juego].every((s) => s.empty)) throw sinConexion();
	const estados = new Map(jugados.map((t) => [t.id, t.status]));
	const mia = (l: League) => Object.keys(l.tournaments).some((t) => estados.has(t));
	const lista = [...mias.docs.map(aLiga), ...juego.flatMap((s) => s.docs).map(aLiga).filter(mia)];
	// Alguien que conozco me puso en demasiadas y el tope pudo dejar afuera una de verdad: esas se buscan por sus torneos.
	const llenos = new Set(grupos.filter((_, i) => juego[i].size >= TOPE_LIGAS).flat());
	if (llenos.size > 0) {
		const vistos = new Set(lista.flatMap((l) => Object.keys(l.tournaments)));
		lista.push(...(await ligasDe(ajenos.filter((t) => llenos.has(t.createdBy) && !vistos.has(t.id)))).filter(mia));
	}
	// Los que figuran sin terminar y juego ya están leídos: se lee solo el resto.
	const termino = async (t: string) => (estados.has(t) ? estados.get(t) : (await getTournament(t).catch(() => null))?.status) === 'completed';
	const cuentas = await Promise.all(
		lista.map(async (l) => {
			const sin = l.status === 'open' ? Object.keys(l.tournaments).filter((t) => !l.tournaments[t].done) : [];
			return [l.id, (await Promise.all(sin.map(termino))).filter(Boolean).length] as const;
		})
	);
	return { ligas: lista, porSumar: Object.fromEntries(cuentas), guardada };
}

/** Las ligas de estos torneos. Como cada uno está en una sola, son a lo sumo dos lecturas por torneo. */
async function ligasDe(torneos: Tournament[]): Promise<League[]> {
	// Uno terminado puede ser el guardado en el celular, de antes de entrar a la liga.
	const ids = await Promise.all(torneos.map(async (t) => (t.status === 'completed' ? (await getTournament(t.id).catch(() => null))?.leagueId : t.leagueId)));
	const docs = await Promise.all([...new Set(ids)].filter((id): id is string => !!id).map((id) => getDoc(ligaRef(id)).catch(() => null)));
	return docs.flatMap((d) => (d?.exists() ? [aLiga(d)] : []));
}

/**
 * Sigue los torneos que se le pidan, para enterarse si terminan con la liga abierta en pantalla. Cada uno es una lectura al
 * empezar, igual que leerlo una vez, y otra cuando cambia. Los que ya no se piden se sueltan.
 */
export function seguirTorneos(callback: (id: string, torneo: Tournament | null, confirmado: boolean) => void) {
	const abiertos = new Map<string, () => void>();
	return {
		seguir(ids: string[]) {
			for (const [id, soltar] of abiertos) if (!ids.includes(id)) (soltar(), abiertos.delete(id));
			for (const id of ids) if (!abiertos.has(id)) abiertos.set(id, subscribeToTournament(id, (t, seguro) => callback(id, t, seguro), (e) => console.error('Error al seguir un torneo:', e)));
		},
		cortar() {
			for (const soltar of abiertos.values()) soltar();
			abiertos.clear();
		}
	};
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

const UNIONES_LLENAS = 'La liga llegó a su tamaño máximo y no entra otra unión. Sacá algún torneo de la liga y probá de nuevo.';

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
	const ronda = t.currentRoundId || t.currentRound ? await currentRoundId(t) : await ultimaRonda(t.id);
	if (!ronda) return new Set();
	const partidas = (await getDocsFromServer(collection(db, 'tournaments', t.id, 'rounds', ronda, 'matches'))).docs.map((d) => d.data() as Match);
	return new Set(partidas.flatMap((m) => [m.player1Id, m.player2Id]));
}

/** Un torneo viejo puede no decir en qué ronda terminó. */
async function ultimaRonda(id: string): Promise<string> {
	const rondas = (await getDocsFromServer(collection(db, 'tournaments', id, 'rounds'))).docs.map((d) => ({ ...d.data(), id: d.id }) as Round);
	return rondas.sort((a, b) => b.roundNumber - a.roundNumber)[0]?.id ?? '';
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
				const links = cambiar(liga);
				// Separar siempre se puede: achica.
				if (Object.keys(links).length > Object.keys(liga.links).length && !entra({ ...liga, links })) throw new AvisoError(UNIONES_LLENAS);
				tx.update(ligaRef(id), { links });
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

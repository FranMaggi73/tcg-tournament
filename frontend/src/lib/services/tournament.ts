import { leerLista, sinConexion } from '$lib/services/acciones';
import { auth, db } from '$lib/services/firebase';
import {
	collection,
	collectionGroup,
	doc,
	getDoc,
	getDocFromCache,
	getDocs,
	onSnapshot,
	query,
	runTransaction,
	where,
	type CollectionReference,
	type QueryDocumentSnapshot,
	type QuerySnapshot
} from 'firebase/firestore';
import { relojDe } from '$lib/torneo/reloj';
import type { Clock, Tournament, Match, Round, Player } from '$lib/types/firebase';

const TOURNAMENTS_COLLECTION = 'tournaments';

/** Un torneo de la lista de inicio, con lo que ya vino en la misma lectura. */
export interface MyTournament {
	tournament: Tournament;
	isJudge: boolean;
	/** Cómo voy, si juego. */
	me: Player | null;
}

/**
 * Una lista que sale de la memoria del celular y puede no ser la verdadera: vacía, o solo conmigo, porque mi ficha
 * se guarda sola al leer el inicio. No se muestra como respuesta: diría «0 jugadores» o «no jugás esta ronda».
 */
const sinConfirmar = (s: QuerySnapshot) => s.metadata.fromCache && s.docs.every((d) => d.id === auth.currentUser?.uid);

/**
 * Sigue una lista en vivo. Lo que ya estaba guardado se entrega enseguida, pero hasta la primera entrega se saltea
 * lo que esté sin confirmar. Hay que pedir los cambios de `metadata` porque, si la lista está vacía de verdad, lo
 * único que cambia es que el servidor lo confirma. No gasta lecturas de más.
 */
function escucharLista<T>(lista: CollectionReference, leer: (d: QueryDocumentSnapshot) => T, callback: (items: T[]) => void, onError?: (e: Error) => void) {
	let entregada = false;
	return onSnapshot(
		lista,
		{ includeMetadataChanges: true },
		(snapshot) => {
			if (entregada ? snapshot.docChanges().length === 0 : sinConfirmar(snapshot)) return;
			entregada = true;
			callback(snapshot.docs.map(leer));
		},
		onError
	);
}

/** Un torneo terminado no cambia más: si ya está guardado en este celular, no gasta una lectura. */
async function openTournament(id: string) {
	const ref = doc(db, TOURNAMENTS_COLLECTION, id);
	const saved = await getDocFromCache(ref).catch(() => null);
	return saved?.data()?.status === 'completed' ? saved : getDoc(ref);
}

/**
 * Los torneos que organizo y los que juego, sin repetir. Los propios salen de la primera consulta: solo se abre
 * uno por uno el resto.
 */
export async function getMyTournaments(userId: string): Promise<MyTournament[]> {
	const [judged, entries] = await Promise.all([
		getDocs(query(collection(db, TOURNAMENTS_COLLECTION), where('createdBy', '==', userId))),
		getDocs(query(collectionGroup(db, 'players'), where('uid', '==', userId)))
	]);
	if (judged.empty && entries.empty && (judged.metadata.fromCache || entries.metadata.fromCache)) throw sinConexion();
	// La ruta es tournaments/{tournamentId}/players/{playerId}.
	const me = new Map(entries.docs.map((d) => [d.ref.path.split('/')[1], { ...d.data(), id: d.id } as Player]));
	const mine = new Set(judged.docs.map((d) => d.id));
	const others = await Promise.all([...me.keys()].filter((id) => !mine.has(id)).map(openTournament));
	return [...judged.docs, ...others.filter((d) => d.exists())].map((d) => ({
		tournament: { ...d.data(), id: d.id } as Tournament,
		isJudge: mine.has(d.id),
		me: me.get(d.id) ?? null
	}));
}

/**
 * Fetches a tournament document once
 */
export async function getTournament(id: string): Promise<Tournament | null> {
	const docRef = doc(db, TOURNAMENTS_COLLECTION, id);
	const docSnap = await getDoc(docRef);

	if (docSnap.exists()) {
		return { id, ...docSnap.data() } as Tournament;
	}
	return null;
}

/**
 * Subscribes to real-time updates of a tournament.
 * `confirmado` es falso mientras lo que llega sale de la memoria del celular.
 * Returns an unsubscribe function to be called in onDestroy.
 */
export function subscribeToTournament(id: string, callback: (tournament: Tournament | null, confirmado: boolean) => void, onError?: (e: Error) => void) {
	const docRef = doc(db, TOURNAMENTS_COLLECTION, id);

	// Que no esté en la memoria del celular no quiere decir que no exista: eso lo dice el servidor.
	return onSnapshot(docRef, { includeMetadataChanges: true }, (snapshot) => {
		if (snapshot.exists()) {
			callback({ id, ...snapshot.data() } as Tournament, !snapshot.metadata.fromCache);
		} else if (!snapshot.metadata.fromCache) {
			callback(null, true);
		}
	}, onError);
}

/**
 * El reloj como está ahora en el servidor. Cuesta una lectura. Va por una transacción, que no guarda nada, porque es un
 * pedido aparte: `getDocFromServer` comparte la conexión en vivo y, si se cortó sin que se note, da lo que ya había.
 */
export async function leerReloj(id: string): Promise<Clock | null> {
	const listo = new Error('leído');
	let t: Tournament | null = null;
	try {
		await runTransaction(
			db,
			async (tx) => {
				t = ((await tx.get(doc(db, TOURNAMENTS_COLLECTION, id))).data() as Tournament | undefined) ?? null;
				throw listo;
			},
			{ maxAttempts: 1 }
		);
	} catch (e) {
		if (e !== listo) throw e;
	}
	return relojDe(t);
}

/**
 * Finds the round document for a given round number.
 */
export async function findRound(tournamentId: string, roundNumber: number): Promise<Round | null> {
	const roundsCol = collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'rounds');
	const q = query(roundsCol, where('roundNumber', '==', roundNumber));
	const snapshot = await leerLista(q);
	if (snapshot.empty) return null;
	const d = snapshot.docs[0];
	return { id: d.id, ...d.data() } as Round;
}

/** Id de la ronda en curso. Los torneos viejos no lo guardaban: ahí se busca por número. */
export async function currentRoundId(t: Tournament): Promise<string> {
	return t.currentRoundId || (await findRound(t.id, t.currentRound))?.id || '';
}

/**
 * Emails de los inscriptos, por id de jugador. Las reglas solo se los muestran al juez.
 */
export function subscribeToEmails(tournamentId: string, callback: (emails: Record<string, string>) => void) {
	return escucharLista(
		collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'registrations'),
		(d): [string, string] => [d.id, d.data().email],
		(emails) => callback(Object.fromEntries(emails)),
		() => callback({})
	);
}

/** Jugadores de un torneo, una sola vez. Falla si no hay señal y no están guardados. */
export async function getPlayers(tournamentId: string): Promise<Player[]> {
	const snapshot = await getDocs(collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'players'));
	if (sinConfirmar(snapshot)) throw sinConexion();
	return snapshot.docs.map((d) => ({ ...d.data(), id: d.id }) as Player);
}

/**
 * Subscribes to real-time updates of matches for a specific round in a tournament.
 * Uses the round's Firestore document ID (not the round number).
 */
export function subscribeToMatches(tournamentId: string, roundDocId: string, callback: (matches: Match[]) => void, onError?: (e: Error) => void) {
	const matchesCol = collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'rounds', roundDocId, 'matches');

	return escucharLista(matchesCol, (d) => ({ id: d.id, ...d.data() }) as Match, callback, onError);
}

/**
 * Sigue las partidas de una ronda por vez. Al cambiar de ronda o soltar, corta lo anterior, incluso si todavía
 * se estaba buscando el id de la ronda: así no queda una suscripción abierta después de salir de la página.
 */
export function followMatches(tournamentId: string, callback: (matches: Match[]) => void, onError?: (e: Error) => void) {
	let turn = 0;
	let unsubscribe: (() => void) | undefined;
	function stop() {
		turn++;
		unsubscribe?.();
		unsubscribe = undefined;
	}
	return {
		stop,
		async follow(findRoundId: () => Promise<string>) {
			stop();
			const mine = turn;
			const roundId = await findRoundId();
			if (roundId && mine === turn) unsubscribe = subscribeToMatches(tournamentId, roundId, callback, onError);
		}
	};
}

/**
 * Subscribes to real-time updates of players for a tournament.
 */
export function subscribeToPlayers(tournamentId: string, callback: (players: Player[]) => void, onError?: (e: Error) => void) {
	const playersCol = collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'players');

	return escucharLista(playersCol, (d) => ({ id: d.id, ...d.data() }) as Player, callback, onError);
}
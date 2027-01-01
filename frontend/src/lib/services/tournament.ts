import { db } from '$lib/services/firebase';
import {
	collection,
	collectionGroup,
	doc,
	getDoc,
	getDocFromCache,
	getDocs,
	onSnapshot,
	query,
	where
} from 'firebase/firestore';
import type { Tournament, Match, Round, Player } from '$lib/types/firebase';

const TOURNAMENTS_COLLECTION = 'tournaments';

/** Un torneo de la lista de inicio, con lo que ya vino en la misma lectura. */
export interface MyTournament {
	tournament: Tournament;
	isJudge: boolean;
	/** Cómo voy, si juego. */
	me: Player | null;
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
 * Returns an unsubscribe function to be called in onDestroy.
 */
export function subscribeToTournament(id: string, callback: (tournament: Tournament | null) => void, onError?: (e: Error) => void) {
	const docRef = doc(db, TOURNAMENTS_COLLECTION, id);

	return onSnapshot(docRef, (snapshot) => {
		if (snapshot.exists()) {
			callback({ id, ...snapshot.data() } as Tournament);
		} else {
			callback(null);
		}
	}, onError);
}

/**
 * Finds the round document for a given round number.
 */
export async function findRound(tournamentId: string, roundNumber: number): Promise<Round | null> {
	const roundsCol = collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'rounds');
	const q = query(roundsCol, where('roundNumber', '==', roundNumber));
	const snapshot = await getDocs(q);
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
	return onSnapshot(
		collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'registrations'),
		(snapshot) => callback(Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data().email as string]))),
		() => callback({})
	);
}

/** Jugadores de un torneo, una sola vez. */
export async function getPlayers(tournamentId: string): Promise<Player[]> {
	const snapshot = await getDocs(collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'players'));
	return snapshot.docs.map((d) => ({ ...d.data(), id: d.id }) as Player);
}

/**
 * Subscribes to real-time updates of matches for a specific round in a tournament.
 * Uses the round's Firestore document ID (not the round number).
 */
export function subscribeToMatches(tournamentId: string, roundDocId: string, callback: (matches: Match[]) => void, onError?: (e: Error) => void) {
	const matchesCol = collection(db, TOURNAMENTS_COLLECTION, tournamentId, 'rounds', roundDocId, 'matches');

	return onSnapshot(matchesCol, (snapshot) => {
		const matches = snapshot.docs.map(doc => ({
			id: doc.id,
			...doc.data()
		} as Match));
		callback(matches);
	}, onError);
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

	return onSnapshot(playersCol, (snapshot) => {
		const players = snapshot.docs.map(doc => ({
			id: doc.id,
			...doc.data()
		} as Player));
		callback(players);
	}, onError);
}
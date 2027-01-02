import { db } from '$lib/services/firebase';
import {
	collection,
	deleteField,
	doc,
	FieldPath,
	getDoc,
	getDocFromServer,
	getDocs,
	getDocsFromServer,
	increment,
	query,
	serverTimestamp,
	updateDoc,
	where,
	writeBatch,
	type DocumentReference,
	type Transaction
} from 'firebase/firestore';
import { AvisoError, accion, codigoDeError, enGrupos, leerLista, nuevoCodigo, sinConexion, transaccion, usuarioActual } from '$lib/services/acciones';
import { BYE, calculateTotalRounds, computeStandings, generatePairings, isValidResult, type Outcome, type PlayerStats } from '$lib/torneo/suizo';
import { cumplido, ordenar, relojDe, restante, type OrdenReloj } from '$lib/torneo/reloj';
import { esDelJuez, MAX_CARGAS, mismoResultado, quienCargo, reabierta, reporteDe, type Lugar } from '$lib/torneo/carga';
import { horaServidor } from '$lib/services/hora';
import { guardarEnLiga, leerLigaDe, ligaRef, sacarDeLiga } from '$lib/services/league';
import { anotados, puestosFinales } from '$lib/liga/tabla';
import type { Match, Player, Round, Tournament } from '$lib/types/firebase';

const tournamentRef = (id: string) => doc(db, 'tournaments', id);
const playersRef = (id: string) => collection(db, 'tournaments', id, 'players');
const roundsRef = (id: string) => collection(db, 'tournaments', id, 'rounds');
const matchesRef = (id: string, roundId: string) => collection(db, 'tournaments', id, 'rounds', roundId, 'matches');
const codesRef = () => collection(db, 'tournament_codes');

const EMPTY_STATS: PlayerStats = { totalScore: 0, wins: 0, losses: 0, opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, hadBye: false };

function newPlayer(id: string, uid: string, name: string): Player {
	return { id, uid, name: name.trim().slice(0, 60) || 'Jugador', status: 'active', ...EMPTY_STATS };
}

/** El reloj es de una ronda: al cambiar de ronda o finalizar, se va en el mismo paso. */
const sinReloj = (t: Tournament) => (t.clock ? { clock: deleteField() } : {});

async function readAnyTournament(tx: Transaction, id: string): Promise<Tournament> {
	const snap = await tx.get(tournamentRef(id));
	if (!snap.exists()) throw new AvisoError('El torneo ya no existe.');
	return { ...snap.data(), id } as Tournament;
}

async function readTournament(tx: Transaction, id: string): Promise<Tournament> {
	const t = await readAnyTournament(tx, id);
	if (t.createdBy !== usuarioActual().uid) throw new AvisoError('Solo el juez puede hacer esto.');
	return t;
}

interface RoundData {
	ref: DocumentReference;
	round: Round;
	matches: Match[];
}

/**
 * Lee rondas, partidas y jugadores desde el servidor. Leer cada ronda dentro de la transacción alcanza para
 * bloquear sus partidas: todo resultado guardado también sube la versión de la ronda.
 */
async function readAll(tx: Transaction, id: string): Promise<{ rounds: RoundData[]; players: Player[] }> {
	const [roundDocs, playerDocs] = await Promise.all([getDocsFromServer(roundsRef(id)), getDocsFromServer(playersRef(id))]);
	const locked = await Promise.all(roundDocs.docs.map((d) => tx.get(d.ref)));
	const rounds = await Promise.all(
		locked.filter((snap) => snap.exists()).map(async (snap) => ({
			ref: snap.ref,
			round: { ...snap.data(), id: snap.id } as Round,
			matches: (await getDocsFromServer(matchesRef(id, snap.id))).docs.map((d) => ({ ...d.data(), id: d.id }) as Match)
		}))
	);
	rounds.sort((a, b) => a.round.roundNumber - b.round.roundNumber);
	return { rounds, players: playerDocs.docs.map((d) => ({ ...d.data(), id: d.id }) as Player) };
}

const asPlayed = (rounds: RoundData[]) => rounds.map((r) => ({ roundNumber: r.round.roundNumber, matches: r.matches }));
type Resultado = Parameters<typeof mismoResultado>[0];

/** Con `sinTrabar`, la ronda se lee aparte: la transacción no se repite si otra mesa carga en el medio. */
async function readMatch(tx: Transaction, id: string, roundId: string, matchId: string, sinTrabar = false) {
	const roundRef = doc(roundsRef(id), roundId);
	const matchRef = doc(matchesRef(id, roundId), matchId);
	const [roundSnap, matchSnap] = await Promise.all([sinTrabar ? getDocFromServer(roundRef) : tx.get(roundRef), tx.get(matchRef)]);
	if (!roundSnap.exists() || !matchSnap.exists()) throw new AvisoError('Esta partida ya no existe.');
	const match = { ...matchSnap.data(), id: matchId } as Match;
	if (match.player2Id === BYE) throw new AvisoError('Un BYE no lleva resultado.');
	return { roundRef, matchRef, round: roundSnap.data() as Round, match };
}

const armarResultado = (m: Match, outcome: Outcome, s1: number, s2: number) => ({
	player1Score: s1,
	player2Score: s2,
	winnerId: outcome === 'player1' ? m.player1Id : outcome === 'player2' ? m.player2Id : '',
	status: 'completed' as const
});

/** Al sonar el final de la ronda pueden cargar todos juntos, y cada carga cambia la misma cuenta de pendientes. */
const INTENTOS_JUGADOR = 15;

/** El servidor manda: acá solo se usa para explicar, y con un margen porque la hora puede errar en un segundo. */
function tiempoCumplido(t: Tournament): boolean {
	const c = relojDe(t);
	const ahora = horaServidor.ahora();
	return !!c && ahora !== null && cumplido(c, ahora - 1500);
}

/**
 * Entre que el juez miró la pantalla y tocó el botón, un jugador pudo cambiar un resultado: no se cierra la ronda con algo
 * que el juez no vio. Lo que haya cargado él mismo en otro dispositivo sí vale.
 */
function revisarVistas(t: Tournament, rounds: RoundData[], vistas?: Match[]) {
	const ahora = rounds.find((r) => r.ref.id === t.currentRoundId)?.matches ?? [];
	const cambio = (m: Match) => {
		const vista = vistas?.find((v) => v.id === m.id);
		return !!vista && !esDelJuez(m) && !mismoResultado(vista, m);
	};
	if (ahora.some(cambio)) throw new AvisoError('Un jugador acaba de cambiar un resultado. Fijate cómo quedó y probá de nuevo.');
}
const isClosed = (r: RoundData) => r.matches.every((m) => m.status === 'completed');

/** Lo que confirmó el juez al cerrar una ronda con el tiempo cumplido. */
export interface CierrePorTiempo {
	/** Ids de las partidas que aceptó dejar como doble derrota. */
	partidas: string[];
	/** La hora del servidor. Las reglas la vuelven a comprobar. */
	ahora: number;
}
/** Dos preguntas de la hora pueden diferir en un par de segundos. */
const JUSTO = 5000;
const DOBLE_DERROTA = { player1Score: 0, player2Score: 0, winnerId: '', status: 'completed' as const };

/**
 * Las partidas de la ronda en curso que siguen sin resultado pasan a doble derrota, en `rounds`, para que la tabla y los
 * cruces salgan igual que si el juez las hubiera cargado. Devuelve cómo guardarlo junto con el resto: hay que llamarlo
 * después de la última lectura. Lo que otro dispositivo haya cargado mientras tanto queda.
 */
function cerrarPorTiempo(tx: Transaction, id: string, t: Tournament, rounds: RoundData[], cierre?: CierrePorTiempo): () => void {
	const ronda = rounds.find((r) => r.ref.id === t.currentRoundId);
	const sin = ronda?.matches.filter((m) => m.status !== 'completed') ?? [];
	if (!cierre || !ronda || sin.length === 0) return () => {};
	const c = relojDe(t);
	const otras = sin.some((m) => !cierre.partidas.includes(m.id));
	if (c && !otras && !c.pausedAt && !cumplido(c, cierre.ahora) && restante(c, cierre.ahora) <= JUSTO) {
		throw new AvisoError('El tiempo se está cumpliendo justo ahora. Esperá unos segundos y probá de nuevo.');
	}
	if (!c || !cumplido(c, cierre.ahora) || otras) {
		throw new AvisoError('El reloj o las partidas cambiaron mientras confirmabas. Fijate y probá de nuevo.');
	}
	ronda.matches = ronda.matches.map((m) => (m.status === 'completed' ? m : { ...m, ...DOBLE_DERROTA }));
	return () => {
		for (const m of sin) tx.update(doc(matchesRef(id, ronda.ref.id), m.id), DOBLE_DERROTA);
		tx.update(ronda.ref, { pending: 0, version: (ronda.round.version ?? 0) + 1, status: 'completed' });
	};
}

/** Guarda la tabla recalculada y la devuelve. Solo escribe a quienes les cambió algo, para cuidar la cuota. */
function writeStandings(tx: Transaction, id: string, players: Player[], rounds: RoundData[]): Player[] {
	const table = computeStandings(players.map((p) => p.id), asPlayed(rounds));
	for (const p of players) {
		const stats = table[p.id];
		const changed = (Object.keys(stats) as (keyof PlayerStats)[]).some((k) => stats[k] !== p[k]);
		if (changed) tx.update(doc(playersRef(id), p.id), { ...stats });
	}
	return players.map((p) => ({ ...p, ...table[p.id] }));
}

/** Torneo encontrado con su código. */
export interface FoundTournament {
	tournamentId: string;
	code: string;
	name: string;
	/** Se puede anotar gente. */
	open: boolean;
	/** Ya terminó: los puestos son los finales. */
	ended: boolean;
	/** Ya estoy anotado. Solo se mira si la inscripción está abierta. */
	alreadyIn: boolean;
}

/** Se quiso anotar con la inscripción cerrada. Lleva el torneo para poder ofrecer seguirlo. */
export class InscripcionCerrada extends AvisoError {
	constructor(readonly torneo: FoundTournament) {
		super('La inscripción de este torneo ya cerró.');
	}
}

async function findByCode(rawCode: string): Promise<FoundTournament> {
	const user = usuarioActual();
	const code = rawCode.trim().toLowerCase();
	const wrong = new AvisoError('El código no existe. Revisalo y probá de nuevo.');
	if (!/^[a-z0-9]{8}$/.test(code)) throw wrong;
	const codeDoc = await getDoc(doc(codesRef(), code));
	if (!codeDoc.exists()) throw wrong;
	const id = codeDoc.data().tournamentId as string;
	const t = await getDoc(tournamentRef(id));
	if (!t.exists()) throw wrong;
	const { name, status, deleting } = t.data() as Tournament;
	const open = status === 'registration' && !deleting;
	// Con la inscripción cerrada no cambia nada: se ahorra la lectura.
	const alreadyIn = open && !(await leerLista(query(playersRef(id), where('uid', '==', user.uid)))).empty;
	return { tournamentId: id, code, name, open, ended: status === 'completed', alreadyIn };
}

async function enroll(found: FoundTournament, name: string): Promise<{ tournamentId: string }> {
	const { tournamentId: id, code } = found;
	const user = usuarioActual();
	const batch = writeBatch(db);
	batch.set(doc(playersRef(id), user.uid), newPlayer(user.uid, user.uid, name));
	batch.set(doc(db, 'tournaments', id, 'registrations', user.uid), {
		uid: user.uid,
		email: user.email ?? '',
		code,
		createdAt: serverTimestamp()
	});
	try {
		await batch.commit();
	} catch (e) {
		if (codigoDeError(e) !== 'permission-denied') throw e;
		// Lo más común es que el juez haya empezado mientras la pantalla estaba abierta.
		const now = await findByCode(code);
		if (!now.open) throw new InscripcionCerrada(now);
		throw e;
	}
	return { tournamentId: id };
}

export const tournamentApi = {
	/** Con `leagueId` queda adentro de esa liga, que tiene que ser propia y estar abierta. */
	createTournament: (name: string, format: 'BO1' | 'BO3', leagueId = '') =>
		accion(async () => {
			const { uid } = usuarioActual();
			const ref = doc(collection(db, 'tournaments'));
			const code = nuevoCodigo();
			const batch = writeBatch(db);
			batch.set(ref, {
				id: ref.id,
				name: name.trim().slice(0, 100),
				createdBy: uid,
				date: serverTimestamp(),
				status: 'registration',
				currentRound: 0,
				currentRoundId: '',
				totalRounds: 0,
				format,
				...(leagueId ? { leagueId } : {})
			});
			if (leagueId) {
				batch.update(ligaRef(leagueId), new FieldPath('tournaments', ref.id), { name: name.trim().slice(0, 100), date: serverTimestamp(), done: false, players: [] }, 'changed', ref.id);
			}
			batch.set(doc(codesRef(), code), { tournamentId: ref.id, createdBy: uid });
			await batch.commit();
			return { id: ref.id, inviteCode: code };
		}),

	/** Cambia nombre o formato. Solo durante la inscripción. */
	updateTournament: (id: string, data: Partial<Pick<Tournament, 'name' | 'format'>>) =>
		accion(async () => {
			if (data.name !== undefined && !data.name.trim()) throw new AvisoError('El nombre del torneo es obligatorio.');
			await updateDoc(tournamentRef(id), data.name === undefined ? data : { ...data, name: data.name.trim().slice(0, 100) });
		}),

	/** Códigos de mis torneos, por id de torneo. */
	getInviteCodes: () =>
		accion(async () => {
			const snap = await getDocs(query(codesRef(), where('createdBy', '==', usuarioActual().uid)));
			return Object.fromEntries(snap.docs.map((d) => [d.data().tournamentId as string, d.id]));
		}),

	/** Código de un torneo mío. Si es un torneo viejo y no tiene, lo crea. */
	ensureInviteCode: (t: Tournament) =>
		accion(async () => {
			const { uid } = usuarioActual();
			// Sin señal falla: si no, crearía un segundo código.
			const snap = await leerLista(query(codesRef(), where('createdBy', '==', uid), where('tournamentId', '==', t.id)));
			if (!snap.empty) return snap.docs[0].id;
			const save = async (code: string) => {
				const batch = writeBatch(db);
				batch.set(doc(codesRef(), code), { tournamentId: t.id, createdBy: uid });
				// El código viejo estaba en el torneo, a la vista de todos.
				if (t.inviteCode) batch.update(tournamentRef(t.id), { inviteCode: deleteField() });
				await batch.commit();
				return code;
			};
			return t.inviteCode ? save(t.inviteCode).catch(() => save(nuevoCodigo())) : save(nuevoCodigo());
		}),

	/** Busca el torneo de un código y se fija si ya estoy anotado. Son las mismas lecturas que hace anotarse. */
	findByCode: (rawCode: string) => accion(() => findByCode(rawCode)),

	joinByCode: (rawCode: string, name: string) =>
		accion(async () => {
			const found = await findByCode(rawCode);
			if (!found.open) throw new InscripcionCerrada(found);
			if (found.alreadyIn) throw new AvisoError('Ya estás en este torneo.');
			return enroll(found, name);
		}),

	/** Anotarse en un torneo que ya se buscó con `findByCode`, sin volver a leerlo. */
	enroll: (found: FoundTournament, name: string) => accion(() => enroll(found, name)),

	/** El juez se anota a sí mismo. */
	joinOwnTournament: (id: string, name: string) =>
		accion(async () => {
			const { uid } = usuarioActual();
			const batch = writeBatch(db);
			batch.set(doc(playersRef(id), uid), newPlayer(uid, uid, name));
			await batch.commit();
		}),

	/** El juez agrega a alguien que no tiene cuenta. */
	addGuest: (id: string, name: string) =>
		accion(async () => {
			if (!name.trim()) throw new AvisoError('Escribí el nombre del jugador.');
			const ref = doc(playersRef(id));
			const batch = writeBatch(db);
			batch.set(ref, newPlayer(ref.id, '', name));
			await batch.commit();
		}),

	setPlayerStatus: (id: string, playerId: string, status: Player['status']) =>
		accion(() => updateDoc(doc(playersRef(id), playerId), { status })),

	/** Borra a un jugador. Solo durante la inscripción. */
	removeParticipant: (id: string, playerId: string) =>
		accion(async () => {
			const batch = writeBatch(db);
			batch.delete(doc(playersRef(id), playerId));
			batch.delete(doc(db, 'tournaments', id, 'registrations', playerId));
			await batch.commit();
		}),

	/**
	 * Genera la ronda siguiente a `fromRound`, la que se está viendo en pantalla. Un doble clic u otra pestaña
	 * encuentran el torneo ya avanzado y no generan nada. Con `cierre`, las partidas sin resultado se guardan como doble
	 * derrota en el mismo paso: o se guarda todo y se avanza, o nada. `vistas` son las partidas como se ven en pantalla.
	 */
	advanceRound: (id: string, fromRound: number, cierre?: CierrePorTiempo, vistas?: Match[]) =>
		accion(async () => {
			const needTwo = new AvisoError('Hacen falta al menos 2 jugadores activos.');
			const moved = new AvisoError('La ronda ya había avanzado.');
			if (fromRound === 0) {
				// Primero se cierra la inscripción: así nadie entra entre que se leen los jugadores y se arma la ronda.
				const players = await getDocsFromServer(playersRef(id));
				if (players.docs.filter((d) => d.data().status === 'active').length < 2) throw needTwo;
				await transaccion(async (tx) => {
					const t = await readTournament(tx, id);
					if (t.deleting) throw new AvisoError('Este torneo se está borrando.');
					if (t.status === 'registration') tx.update(tournamentRef(id), { status: 'playing' });
				});
			}
			await transaccion(async (tx) => {
				const t = await readTournament(tx, id);
				if (t.status === 'completed') throw new AvisoError('El torneo ya finalizó.');
				if (t.currentRound !== fromRound) throw moved;
				if (t.status !== 'playing') throw new AvisoError('El torneo volvió a la inscripción. Probá de nuevo.');
				const { rounds, players } = await readAll(tx, id);
				// Otro dispositivo la armó entre que se leyó el torneo y se leyeron las rondas.
				if (rounds.some((r) => r.round.roundNumber > fromRound)) throw moved;
				revisarVistas(t, rounds, vistas);
				const guardarCierre = cerrarPorTiempo(tx, id, t, rounds, cierre);
				if (!rounds.every(isClosed)) throw new AvisoError('Faltan resultados de esta ronda.');
				const active = players.filter((p) => p.status === 'active');
				if (active.length < 2) throw needTwo;
				const history = rounds.flatMap((r) => r.matches);
				// Quien juega su primera ronda pasa a poder ver la liga: al empezar son todos, y después quien se había retirado antes.
				const jugaron = new Set(history.flatMap((m) => [m.player1Id, m.player2Id]));
				const liga = active.some((p) => !jugaron.has(p.id)) ? await leerLigaDe(tx, t) : null;
				const table = computeStandings(players.map((p) => p.id), asPlayed(rounds));
				const pairings = generatePairings(active.map((p) => ({ id: p.id, points: table[p.id].totalScore })), history);

				const roundRef = doc(roundsRef(id));
				const pending = pairings.filter((p) => p.player2Id !== BYE).length;
				guardarCierre();
				if (liga) guardarEnLiga(tx, liga, t, anotados(players.filter((p) => p.status === 'active' || jugaron.has(p.id))), false);
				tx.update(tournamentRef(id), {
					currentRound: fromRound + 1,
					currentRoundId: roundRef.id,
					...sinReloj(t),
					totalRounds: t.totalRounds || Math.max(calculateTotalRounds(fromRound === 0 ? active.length : players.length), fromRound + 1)
				});
				tx.set(roundRef, {
					id: roundRef.id,
					tournamentId: id,
					roundNumber: fromRound + 1,
					status: 'playing',
					createdAt: serverTimestamp(),
					pending,
					version: 0
				});
				for (const pairing of pairings) {
					const ref = doc(matchesRef(id, roundRef.id));
					const bye = pairing.player2Id === BYE;
					tx.set(ref, {
						id: ref.id,
						roundId: roundRef.id,
						...pairing,
						player1Score: 0,
						player2Score: 0,
						winnerId: bye ? pairing.player1Id : '',
						status: bye ? 'completed' : 'scheduled'
					});
				}
				writeStandings(tx, id, players, rounds);
			});
		}),

	/**
	 * El juez carga o corrige un resultado, y queda firme. Al completarse la ronda, la tabla se recalcula entera en el mismo paso. Con `visto`, la
	 * partida como estaba en pantalla, no pisa lo que otro dispositivo haya cargado mientras tanto.
	 */
	submitMatchResult: (id: string, roundId: string, matchId: string, outcome: Outcome, s1: number, s2: number, visto?: Resultado) =>
		accion(() =>
			transaccion(async (tx) => {
				const t = await readTournament(tx, id);
				if (t.status !== 'playing') throw new AvisoError('El torneo no está en curso.');
				if (!isValidResult(t.format, outcome, s1, s2)) throw new AvisoError('Ese resultado no vale para el formato del torneo.');
				const { roundRef, matchRef, round, match } = await readMatch(tx, id, roundId, matchId);
				const result = { ...armarResultado(match, outcome, s1, s2), loadedBy: 'judge' as const };
				if (visto && !mismoResultado(match, visto)) {
					// Si lo cargó un jugador, igual se guarda: así queda firme.
					if (mismoResultado(match, result) && esDelJuez(match)) return;
					if (!mismoResultado(match, result)) throw new AvisoError('Otro dispositivo ya cargó esta partida. Fijate el resultado antes de cambiarlo.');
				}

				// Las rondas viejas no llevaban la cuenta de pendientes: se arma acá.
				const before =
					round.pending ??
					(await getDocsFromServer(matchesRef(id, roundId))).docs.filter((d) => d.data().status !== 'completed').length;
				const pending = before - (match.status === 'completed' ? 0 : 1);
				const all = pending === 0 ? await readAll(tx, id) : null;

				tx.update(matchRef, result);
				tx.update(roundRef, { pending, version: (round.version ?? 0) + 1, status: pending === 0 ? 'completed' : 'playing' });
				if (all) {
					for (const r of all.rounds) {
						if (r.ref.id === roundId) r.matches = r.matches.map((m) => (m.id === matchId ? { ...m, ...result } : m));
					}
					writeStandings(tx, id, all.players, all.rounds.filter(isClosed));
				}
			})
		),

	/**
	 * Un jugador carga o cambia el resultado de su partida, en la ronda en curso. Entra enseguida, como lo del juez, pero no
	 * toca la tabla: la rehace `refreshStandings`. Las reglas comprueban todo lo de acá, y la hora.
	 */
	submitMyResult: (id: string, roundId: string, matchId: string, lugar: Lugar, outcome: Outcome, s1: number, s2: number, visto: Match) =>
		accion(async () => {
			if (navigator.onLine === false) throw sinConexion();
			const tarde = () => new AvisoError('Se cumplió el tiempo de la ronda: ahora el resultado lo cambia solo el juez.');
			let t: Tournament | undefined;
			try {
				await transaccion(async (tx) => {
					t = await readAnyTournament(tx, id);
					if (t.status !== 'playing' || t.currentRoundId !== roundId) throw new AvisoError('Esta ronda ya cerró. Si hay un error, avisale al juez.');
					if (tiempoCumplido(t)) throw tarde();
					if (reabierta(t)) throw new AvisoError('El juez volvió a esta ronda, que ya estaba cerrada: el resultado lo cambia solo el juez.');
					if (!isValidResult(t.format, outcome, s1, s2)) throw new AvisoError('Ese resultado no vale para el formato del torneo.');
					const { roundRef, matchRef, round, match } = await readMatch(tx, id, roundId, matchId, true);
					if (esDelJuez(match)) throw new AvisoError('Este resultado lo cargó el juez. Si hay un error, avisale.');
					if (round.pending === undefined) throw new AvisoError('En este torneo los resultados los carga el juez.');
					const result = armarResultado(match, outcome, s1, s2);
					const { status: _, ...marcador } = result;
					const mio = reporteDe(match, lugar);
					if (mismoResultado(match, result) && mio && mismoResultado({ ...mio, status: 'completed' }, result)) return;
					if (!mismoResultado(match, visto) && !mismoResultado(match, result)) {
						throw new AvisoError(
							quienCargo(match) === lugar ? 'Ya cargaste esta partida desde otro dispositivo. Fijate el resultado.' : 'Tu rival cargó otro resultado recién. Fijate cuál es antes de cambiarlo.'
						);
					}
					const times = (mio?.times ?? 0) + 1;
					if (times > MAX_CARGAS) throw new AvisoError(`Ya cargaste esta partida ${MAX_CARGAS} veces. Para cambiarla, avisale al juez.`);
					const baja = match.status === 'completed' ? 0 : 1;
					// Las mesas que cargan a la vez se suman una atrás de otra en el servidor. Si con eso cambió cuál es la última, las
					// reglas lo rechazan y se vuelve a leer.
					const status = round.pending - baja === 0 ? 'completed' : 'playing';
					tx.update(matchRef, { ...result, loadedBy: lugar, [lugar === 'player1' ? 'report1' : 'report2']: { ...marcador, times } });
					tx.update(roundRef, { pending: increment(-baja), version: increment(1), status, lastMatch: matchId });
				}, INTENTOS_JUGADOR);
			} catch (e) {
				// Lo rechazó el servidor: lo más común es que el tiempo se haya cumplido en el camino.
				if (codigoDeError(e) === 'permission-denied' && t && relojDe(t) && (await horaServidor.sincronizar()) && tiempoCumplido(t)) throw tarde();
				throw e;
			}
		}),

	/**
	 * Rehace la tabla cuando un jugador cerró la ronda o cambió un resultado después. Lo hace solo el juez: un jugador no
	 * puede escribir puntos. Si no cambió nada, no escribe.
	 */
	refreshStandings: (id: string) =>
		accion(() =>
			transaccion(async (tx) => {
				const t = await readTournament(tx, id);
				if (t.status !== 'playing') return;
				const { rounds, players } = await readAll(tx, id);
				writeStandings(tx, id, players, rounds.filter(isClosed));
			})
		),

	/** Borra la ronda en curso y deja la tabla como estaba antes de ella. Desde la ronda 1 vuelve a la inscripción. */
	rollbackRound: (id: string, fromRound: number) =>
		accion(() =>
			transaccion(async (tx) => {
				const t = await readTournament(tx, id);
				if (t.status === 'completed') throw new AvisoError('El torneo ya finalizó.');
				if (t.currentRound !== fromRound) throw new AvisoError('La ronda ya había cambiado.');
				if (t.status !== 'playing') throw new AvisoError('Todavía no hay rondas para volver atrás.');
				const { rounds, players } = await readAll(tx, id);
				const target = Math.max(0, fromRound - 1);
				const liga = target === 0 ? await leerLigaDe(tx, t) : null;
				if (liga) guardarEnLiga(tx, liga, t, [], false);
				const kept = rounds.filter((r) => r.round.roundNumber <= target);
				for (const r of rounds) {
					if (kept.includes(r)) continue;
					for (const m of r.matches) tx.delete(doc(matchesRef(id, r.ref.id), m.id));
					tx.delete(r.ref);
				}
				tx.update(tournamentRef(id), {
					currentRound: target,
					currentRoundId: target === 0 ? '' : (kept.at(-1)?.ref.id ?? ''),
					status: target === 0 ? 'registration' : 'playing',
					...sinReloj(t),
					// La ronda ya estaba cerrada: los jugadores no la cambian, salvo que el juez arranque el reloj de nuevo.
					...(target === 0 ? { totalRounds: 0 } : kept.length ? { reopened: kept.at(-1)!.ref.id } : {})
				});
				writeStandings(tx, id, players, kept);
			})
		),

	/**
	 * Arranca, pausa o cambia el reloj de la ronda que se ve en pantalla. `ahora` es la hora del servidor. Va en una
	 * transacción para que sin señal falle y avise, en lugar de quedar en cola y aplicarse minutos después.
	 */
	setClock: (id: string, roundId: string, orden: OrdenReloj, ahora: number) =>
		accion(() =>
			transaccion(async (tx) => {
				const t = await readTournament(tx, id);
				if (t.status !== 'playing' || t.currentRoundId !== roundId) throw new AvisoError('La ronda ya había cambiado.');
				const clock = ordenar(orden, relojDe(t), roundId, ahora, serverTimestamp());
				if (clock !== undefined) tx.update(tournamentRef(id), { clock: clock ?? deleteField() });
			})
		),

	/**
	 * Finaliza el torneo. Las partidas sin resultado no suman, salvo con `cierre`: quedan como doble derrota. Da `false` si es
	 * de una liga y no se pudo sumar: la liga nunca impide finalizar.
	 */
	completeTournament: (id: string, cierre?: CierrePorTiempo, vistas?: Match[]) =>
		accion(() => {
			const finalizar = async (tx: Transaction, conLiga: boolean) => {
				const t = await readTournament(tx, id);
				if (t.status !== 'playing') throw new AvisoError('Solo se puede finalizar un torneo en curso.');
				const { rounds, players } = await readAll(tx, id);
				revisarVistas(t, rounds, vistas);
				const liga = conLiga ? await leerLigaDe(tx, t) : null;
				cerrarPorTiempo(tx, id, t, rounds, cierre)();
				tx.update(tournamentRef(id), { status: 'completed', ...sinReloj(t) });
				const tabla = writeStandings(tx, id, players, rounds);
				// En el mismo paso, para que no quede terminado sin sumar.
				const conPartida = new Set(rounds.flatMap((r) => r.matches.flatMap((m) => [m.player1Id, m.player2Id])));
				return liga ? guardarEnLiga(tx, liga, t, puestosFinales(tabla, conPartida), true) : !t.leagueId;
			};
			return transaccion((tx) => finalizar(tx, true)).catch((e) => {
				// Puede haberlo rechazado por la liga: se prueba sin ella. Si era por otra cosa, falla igual.
				if (!['permission-denied', 'invalid-argument', 'resource-exhausted', 'failed-precondition'].includes(codigoDeError(e))) throw e;
				return transaccion((tx) => finalizar(tx, false));
			});
		}),

	/** Borra el torneo con todo lo que tiene adentro, y lo saca de su liga. Si se corta, se puede repetir. */
	deleteTournament: (id: string) =>
		accion(async () => {
			const { uid } = usuarioActual();
			await transaccion(async (tx) => {
				const t = await readTournament(tx, id);
				if (t.status === 'playing') throw new AvisoError('No se puede borrar un torneo en curso. Finalizalo primero.');
				if (t.deleting) return;
				const liga = await leerLigaDe(tx, t);
				if (liga?.status === 'closed') throw new AvisoError(`Este torneo es de la liga «${liga.name}», que ya terminó. Para borrarlo, primero reabrí la liga.`);
				if (liga) sacarDeLiga(tx, liga, id);
				tx.update(tournamentRef(id), { deleting: true, ...(t.leagueId ? { leagueId: deleteField() } : {}) });
			});
			const [rounds, players, registrations, codes] = await Promise.all([
				getDocsFromServer(roundsRef(id)),
				getDocsFromServer(playersRef(id)),
				getDocsFromServer(collection(db, 'tournaments', id, 'registrations')),
				getDocsFromServer(query(codesRef(), where('createdBy', '==', uid), where('tournamentId', '==', id)))
			]);
			const matches = await Promise.all(rounds.docs.map((r) => getDocsFromServer(matchesRef(id, r.id))));
			const refs = [...matches, rounds, players, registrations, codes].flatMap((s) => s.docs.map((d) => d.ref));
			for (const group of enGrupos(refs, 400)) {
				const batch = writeBatch(db);
				group.forEach((ref) => batch.delete(ref));
				await batch.commit();
			}
			const last = writeBatch(db);
			last.delete(tournamentRef(id));
			await last.commit();
		})
};


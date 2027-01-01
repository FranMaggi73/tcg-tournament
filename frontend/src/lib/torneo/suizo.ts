/**
 * Sistema suizo según el reglamento oficial de Yu-Gi-Oh (KDE-US Tournament Policy 2.5: «Number of Duels»,
 * «End of Match Procedures» y «Tie-Breakers»). Son funciones puras, sin Firestore.
 *
 * Del reglamento:
 * - Victoria 3 puntos, derrota 0. No hay empates: una partida que no termina es doble derrota, y pierden los dos.
 * - Desempates, en orden y siempre mejor el mayor: puntos; porcentaje de partidas ganadas de los rivales; el de los
 *   rivales de los rivales; suma de los cuadrados de las rondas perdidas (perder más tarde favorece).
 * - Los porcentajes se comparan con un decimal.
 * - Si dos siguen iguales, decide el partido entre ellos.
 *
 * Decisiones nuestras, porque el reglamento no lo aclara:
 * - El BYE da los 3 puntos y cuenta como victoria propia, pero no entra en ningún porcentaje: no hubo rival.
 * - El porcentaje de los rivales es el promedio de lo que ganó cada uno, y pesa igual por cada partida contra ellos.
 *   El de los rivales de los rivales es el promedio de ese número entre mis rivales.
 * - Quien se dropea sigue contando con las partidas que jugó. No hay un porcentaje mínimo.
 * - Si son tres o más los que siguen iguales, va primero quien tenga mejor diferencia de ganados y perdidos entre ellos.
 * - Si tampoco así se separan, comparten el puesto. Si hace falta uno solo, lo define el juez.
 * - Las partidas sin resultado no cuentan.
 *
 * La tabla se calcula siempre desde las partidas, nunca sumando de a poco.
 */
import type { Match, Player } from '../types/firebase.ts';
import { cheapestPairs } from './parejas.ts';

export const BYE = 'BYE';

export type PlayerStats = Required<Pick<Player, 'totalScore' | 'wins' | 'losses' | 'opponentWinPct' | 'opponentOpponentWinPct' | 'lostRoundsSquared' | 'rank' | 'hadBye'>>;
export type PlayedMatch = Pick<Match, 'player1Id' | 'player2Id' | 'winnerId' | 'status'>;
export interface PlayedRound {
	roundNumber: number;
	matches: PlayedMatch[];
}
/** Lo que elige el juez. La doble derrota se guarda como partida completa sin ganador. */
export type Outcome = 'player1' | 'player2' | 'double_loss';
export interface Pairing {
	player1Id: string;
	player2Id: string;
}

/** Rondas según los inscriptos al empezar. De 4 a 8 son 3; con menos de 4 no hay regla oficial. */
export function calculateTotalRounds(players: number): number {
	if (players <= 1) return 0;
	return players === 4 ? 3 : Math.ceil(Math.log2(players));
}

/** Duelos que hacen falta para ganar la partida. */
export const winsNeeded = (format: 'BO1' | 'BO3') => (format === 'BO1' ? 1 : 2);

/** Gana quien llega a los duelos necesarios. Es doble derrota solo si ninguno llegó. */
export function isValidResult(format: 'BO1' | 'BO3', outcome: Outcome, s1: number, s2: number): boolean {
	const need = winsNeeded(format);
	const short = (s: number) => Number.isInteger(s) && s >= 0 && s < need;
	if (outcome === 'player1') return s1 === need && short(s2);
	if (outcome === 'player2') return s2 === need && short(s1);
	return outcome === 'double_loss' && short(s1) && short(s2);
}

/** Resultado de una partida, o null si falta. Las viejas empatadas no tienen ganador: se leen como doble derrota. */
export function outcomeOf(m: PlayedMatch): Outcome | null {
	if (m.status !== 'completed') return null;
	if (m.winnerId === m.player1Id) return 'player1';
	return m.winnerId === m.player2Id ? 'player2' : 'double_loss';
}

const average = (values: number[]) => (values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);
/** De fracción a porcentaje con un decimal. El ajuste evita que el orden de la suma cambie el redondeo. */
const percent = (fraction: number) => Math.round(fraction * 1000 + 1e-9) / 10;

/** Tabla completa a partir de las rondas. Devuelve los números y el puesto de cada jugador por id. */
export function computeStandings(playerIds: string[], rounds: PlayedRound[]): Record<string, PlayerStats> {
	const rows = new Map(
		playerIds.map((id) => [id, { wins: 0, losses: 0, byes: 0, lostRoundsSquared: 0, opponents: [] as string[], beat: [] as string[] }])
	);

	for (const { roundNumber, matches } of rounds) {
		for (const m of matches) {
			const outcome = outcomeOf(m);
			if (!outcome) continue;
			const p1 = rows.get(m.player1Id);
			if (m.player2Id === BYE) {
				if (p1) p1.byes++;
				continue;
			}
			const sides = [
				[p1, outcome === 'player1', m.player2Id],
				[rows.get(m.player2Id), outcome === 'player2', m.player1Id]
			] as const;
			for (const [row, won, opponent] of sides) {
				if (!row) continue;
				row.opponents.push(opponent);
				if (won) {
					row.wins++;
					row.beat.push(opponent);
				} else {
					row.losses++;
					row.lostRoundsSquared += roundNumber ** 2;
				}
			}
		}
	}

	// Un rival siempre tiene al menos una partida: la que jugó contra mí.
	const winRate = (id: string) => rows.get(id)!.wins / rows.get(id)!.opponents.length;
	const known = (id: string) => rows.get(id)!.opponents.filter((o) => rows.has(o));
	const opponentRate = new Map(playerIds.map((id) => [id, average(known(id).map(winRate))]));

	const result: Record<string, PlayerStats> = {};
	for (const [id, row] of rows) {
		result[id] = {
			totalScore: (row.wins + row.byes) * 3,
			wins: row.wins + row.byes,
			losses: row.losses,
			opponentWinPct: percent(opponentRate.get(id)!),
			opponentOpponentWinPct: percent(average(known(id).map((o) => opponentRate.get(o)!))),
			lostRoundsSquared: row.lostRoundsSquared,
			rank: 0,
			hadBye: row.byes > 0
		};
	}

	// Antes del primer resultado no hay puestos.
	if ([...rows.values()].every((r) => r.wins + r.losses + r.byes === 0)) return result;

	/** Separa a quienes están iguales según lo que pasó entre ellos. */
	function headToHead(tied: string[]): string[][] {
		if (tied.length === 1) return [tied];
		const wins = (a: string, b: string) => rows.get(a)!.beat.filter((x) => x === b).length;
		const net = (id: string) => tied.reduce((sum, o) => sum + wins(id, o) - wins(o, id), 0);
		const groups = groupBy(tied, (a, b) => net(b) - net(a));
		return groups.length === 1 ? groups : groups.flatMap(headToHead);
	}
	let rank = 1;
	for (const tied of groupBy(playerIds, (a, b) => compareNumbers(result[a], result[b])).flatMap(headToHead)) {
		for (const id of tied) result[id].rank = rank;
		rank += tied.length;
	}
	return result;
}

/** Ordena y junta a los que quedan iguales. */
function groupBy(ids: string[], compare: (a: string, b: string) => number): string[][] {
	const groups: string[][] = [];
	for (const id of [...ids].sort(compare)) {
		const last = groups.at(-1);
		if (last && compare(last[0], id) === 0) last.push(id);
		else groups.push([id]);
	}
	return groups;
}

type Numbers = Pick<PlayerStats, 'totalScore'> & Partial<Pick<PlayerStats, 'opponentWinPct' | 'opponentOpponentWinPct' | 'lostRoundsSquared'>>;
/** El número oficial AABBBCCCDDD, comparado parte por parte. */
function compareNumbers(a: Numbers, b: Numbers): number {
	return (
		b.totalScore - a.totalScore ||
		(b.opponentWinPct ?? 0) - (a.opponentWinPct ?? 0) ||
		(b.opponentOpponentWinPct ?? 0) - (a.opponentOpponentWinPct ?? 0) ||
		(b.lostRoundsSquared ?? 0) - (a.lostRoundsSquared ?? 0)
	);
}

/**
 * Orden para mostrar. El puesto guardado ya incluye el partido entre ellos; quienes lo comparten van por nombre.
 * Los torneos sin migrar no tienen puesto: se ordenan por sus números.
 */
export function compareStandings(a: Numbers & { name: string; rank?: number }, b: Numbers & { name: string; rank?: number }): number {
	return (a.rank && b.rank ? a.rank - b.rank : compareNumbers(a, b)) || a.name.localeCompare(b.name);
}

/** La tabla como se muestra: en orden y con puesto. Sin puesto guardado (torneos sin migrar) vale el lugar en la lista. */
export const conPuesto = <T extends Numbers & { name: string; rank?: number }>(players: T[]): (T & { rank: number })[] =>
	[...players].sort(compareStandings).map((p, i) => ({ ...p, rank: p.rank || i + 1 }));

/** Nadie tiene puesto, puntos ni derrotas: todavía no hay tabla. */
export const sinTabla = (players: Pick<Player, 'rank' | 'totalScore' | 'losses'>[]) => players.every((p) => !p.rank && !p.totalScore && !p.losses);

/**
 * Empareja a todos. Prioridades, en orden:
 * 1. Nadie queda sin partida; hay un solo BYE, y solo si la cantidad es impar.
 * 2. La menor cantidad posible de rivales repetidos (cero si existe alguna forma).
 * 3. No repetir el BYE; entre quienes pueden recibirlo, le toca a quien tiene menos puntos.
 * 4. Si hay que repetir rival, que sea con quien menos veces se jugó.
 * 5. Rivales con puntaje parecido: la menor suma posible de las diferencias de puntos al cuadrado. Al cuadrado, porque
 *    dos cruces parejos son mejores que uno exacto y otro muy desparejo.
 * Entre combinaciones igual de buenas se sortea. Siempre se elige la mejor posible, no una aproximada.
 */
export function generatePairings(
	players: { id: string; points: number }[],
	history: Pick<Match, 'player1Id' | 'player2Id'>[],
	random: () => number = Math.random
): Pairing[] {
	const order = [...players];
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	order.sort((a, b) => b.points - a.points);

	const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
	const played = new Map<string, number>();
	for (const m of history) {
		const pair = key(m.player1Id, m.player2Id);
		played.set(pair, (played.get(pair) ?? 0) + 1);
	}
	// El BYE va al final y juega como uno más, con su propio costo.
	const seats = order.length % 2 === 1 ? [...order, { id: BYE, points: 0 }] : order;
	const n = seats.length;
	if (n === 0) return [];
	const times = seats.map((a) => seats.map((b) => played.get(key(a.id, b.id)) ?? 0));

	// Cada prioridad pesa más que todo lo que puedan sumar juntas las que siguen.
	const lowest = Math.min(...order.map((p) => p.points));
	const range = Math.max(...order.map((p) => p.points)) - lowest;
	const mostTimes = Math.max(...times.flat());
	const perTime = (n / 2) * range ** 2 + 1;
	const perByePoint = perTime * ((n / 2) * mostTimes + 1);
	const perBye = perByePoint * (range + 1);
	const perRematch = perBye * (mostTimes + 1);
	const mates = cheapestPairs(n, (a, b) => {
		const before = times[a][b];
		const bye = [a, b].find((i) => seats[i].id === BYE);
		if (bye !== undefined) return before * perBye + (seats[a + b - bye].points - lowest) * perByePoint;
		return (before > 0 ? perRematch : 0) + before * perTime + (seats[a].points - seats[b].points) ** 2;
	});
	// Quien va más arriba en la tabla queda primero, y el BYE al final.
	return mates.flatMap((rival, i) => (i < rival ? [{ player1Id: seats[i].id, player2Id: seats[rival].id }] : []))
		.sort((a, b) => Number(a.player2Id === BYE) - Number(b.player2Id === BYE));
}

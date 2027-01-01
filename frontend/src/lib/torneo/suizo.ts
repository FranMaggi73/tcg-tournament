/**
 * Sistema suizo: tabla y emparejamientos. Son funciones puras, sin Firestore.
 *
 * Criterio de la tabla (se calcula siempre desde las partidas, nunca sumando de a poco):
 * - Victoria 3 puntos, empate 1, derrota 0. Igual en BO1 y BO3.
 * - BYE: 3 puntos y una victoria. No cuenta como rival ni como juego: no entra en OMW, GW ni OGW,
 *   y tampoco infla el OMW de los rivales de quien lo recibió.
 * - OMW: partidas ganadas por todos mis rivales / partidas jugadas por todos mis rivales (sin BYE).
 * - GW: juegos ganados / juegos jugados.
 * - OGW: promedio del GW de mis rivales, una vez por cada partida contra ellos.
 * - Quien se dropea conserva sus resultados y sigue contando como rival con lo que jugó.
 * - Las partidas sin resultado no cuentan.
 */
import type { Match, Player } from '../types/firebase.ts';

export const BYE = 'BYE';

export type PlayerStats = Pick<Player, 'totalScore' | 'wins' | 'losses' | 'draws' | 'omw' | 'gw' | 'ogw' | 'hadBye'>;
export type PlayedMatch = Pick<Match, 'player1Id' | 'player2Id' | 'player1Score' | 'player2Score' | 'status'>;
export interface Pairing {
	player1Id: string;
	player2Id: string;
}

export function calculateTotalRounds(players: number): number {
	return players <= 1 ? 0 : Math.ceil(Math.log2(players));
}

export function isValidScore(format: 'BO1' | 'BO3', s1: number, s2: number): boolean {
	if (format === 'BO1') return (s1 === 1 && s2 === 0) || (s1 === 0 && s2 === 1);
	return (s1 === 2 && (s2 === 0 || s2 === 1)) || (s2 === 2 && (s1 === 0 || s1 === 1)) || (s1 === 1 && s2 === 1);
}

const ratio = (part: number, total: number) => (total > 0 ? part / total : 0);

/** Tabla completa a partir de las partidas. Devuelve los números de cada jugador por id. */
export function computeStandings(playerIds: string[], matches: PlayedMatch[]): Record<string, PlayerStats> {
	const rows = new Map(
		playerIds.map((id) => [
			id,
			{ wins: 0, losses: 0, draws: 0, byes: 0, gamesWon: 0, games: 0, opponents: [] as string[] }
		])
	);

	for (const m of matches) {
		if (m.status !== 'completed') continue;
		const p1 = rows.get(m.player1Id);
		if (m.player2Id === BYE) {
			if (p1) p1.byes++;
			continue;
		}
		const sides = [
			[p1, m.player1Score, m.player2Score, m.player2Id],
			[rows.get(m.player2Id), m.player2Score, m.player1Score, m.player1Id]
		] as const;
		for (const [row, own, other, opponent] of sides) {
			if (!row) continue;
			if (own > other) row.wins++;
			else if (own < other) row.losses++;
			else row.draws++;
			row.gamesWon += own;
			row.games += own + other;
			row.opponents.push(opponent);
		}
	}

	const result: Record<string, PlayerStats> = {};
	for (const [id, row] of rows) {
		const opponents = row.opponents.flatMap((o) => rows.get(o) ?? []);
		result[id] = {
			totalScore: (row.wins + row.byes) * 3 + row.draws,
			wins: row.wins + row.byes,
			losses: row.losses,
			draws: row.draws,
			omw: ratio(
				opponents.reduce((sum, o) => sum + o.wins, 0),
				opponents.reduce((sum, o) => sum + o.wins + o.losses + o.draws, 0)
			),
			gw: ratio(row.gamesWon, row.games),
			// El promedio de fracciones puede dar 1.0000000000000002.
			ogw: Math.min(1, ratio(opponents.reduce((sum, o) => sum + ratio(o.gamesWon, o.games), 0), opponents.length)),
			hadBye: row.byes > 0
		};
	}
	return result;
}

/** Orden de la tabla: puntos, OMW, GW, OGW y, si siguen iguales, el nombre. */
export function compareStandings(
	a: Pick<Player, 'name' | 'totalScore' | 'omw' | 'gw' | 'ogw'>,
	b: Pick<Player, 'name' | 'totalScore' | 'omw' | 'gw' | 'ogw'>
): number {
	return b.totalScore - a.totalScore || b.omw - a.omw || b.gw - a.gw || b.ogw - a.ogw || a.name.localeCompare(b.name);
}

/** Máxima cantidad de parejas posibles en un grafo cualquiera (algoritmo de Edmonds). */
function maxPairs(n: number, linked: (a: number, b: number) => boolean): number {
	const mate = new Array<number>(n).fill(-1);

	function augment(root: number): boolean {
		const used = new Array<boolean>(n).fill(false);
		const parent = new Array<number>(n).fill(-1);
		const base = Array.from({ length: n }, (_, i) => i);
		const queue = [root];
		used[root] = true;

		const commonBase = (a: number, b: number) => {
			const seen = new Set<number>();
			for (let v = a; ; v = parent[mate[v]]) {
				v = base[v];
				seen.add(v);
				if (mate[v] === -1) break;
			}
			for (let v = b; ; v = parent[mate[v]]) {
				v = base[v];
				if (seen.has(v)) return v;
			}
		};
		const markPath = (from: number, to: number, child: number, inBlossom: Set<number>) => {
			for (let v = from; base[v] !== to; v = parent[mate[v]]) {
				inBlossom.add(base[v]);
				inBlossom.add(base[mate[v]]);
				parent[v] = child;
				child = mate[v];
			}
		};

		for (let head = 0; head < queue.length; head++) {
			const v = queue[head];
			for (let to = 0; to < n; to++) {
				if (to === v || !linked(v, to) || base[v] === base[to] || mate[v] === to) continue;
				if (to === root || (mate[to] !== -1 && parent[mate[to]] !== -1)) {
					const shared = commonBase(v, to);
					const inBlossom = new Set<number>();
					markPath(v, shared, to, inBlossom);
					markPath(to, shared, v, inBlossom);
					for (let i = 0; i < n; i++) {
						if (!inBlossom.has(base[i])) continue;
						base[i] = shared;
						if (!used[i]) {
							used[i] = true;
							queue.push(i);
						}
					}
				} else if (parent[to] === -1) {
					parent[to] = v;
					if (mate[to] === -1) {
						for (let end = to; end !== -1; ) {
							const previous = parent[end];
							const next = mate[previous];
							mate[end] = previous;
							mate[previous] = end;
							end = next;
						}
						return true;
					}
					used[mate[to]] = true;
					queue.push(mate[to]);
				}
			}
		}
		return false;
	}

	// Arranque rápido: junta lo que se pueda de una pasada.
	for (let a = 0; a < n; a++) {
		for (let b = a + 1; b < n && mate[a] === -1; b++) {
			if (mate[b] === -1 && linked(a, b)) {
				mate[a] = b;
				mate[b] = a;
			}
		}
	}
	for (let v = 0; v < n; v++) if (mate[v] === -1) augment(v);
	return mate.filter((m) => m !== -1).length / 2;
}

/**
 * Empareja a todos. Prioridades, en orden:
 * 1. Nadie queda sin partida; hay un solo BYE, y solo si la cantidad es impar.
 * 2. La menor cantidad posible de rivales repetidos (cero si existe alguna forma).
 * 3. No repetir el BYE; entre quienes pueden recibirlo, le toca a quien va más abajo.
 * 4. Rivales con puntaje parecido, empezando por los primeros de la tabla.
 * Los empates en puntos se sortean.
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
		const pair = m.player2Id === BYE ? `${BYE}|${m.player1Id}` : key(m.player1Id, m.player2Id);
		played.set(pair, (played.get(pair) ?? 0) + 1);
	}
	const times = (a: string, b: string) => played.get(key(a, b)) ?? 0;
	const byes = (id: string) => played.get(`${BYE}|${id}`) ?? 0;
	type Entry = (typeof order)[number];
	/** Cuántas revanchas son inevitables si estos juegan entre sí. */
	const rematches = (group: Entry[]) =>
		group.length / 2 - maxPairs(group.length, (a, b) => times(group[a].id, group[b].id) === 0);

	let pending = order;
	let bye: Entry | null = null;
	let unavoidable = Infinity;
	if (order.length % 2 === 1) {
		const candidates = [...order].reverse().sort((a, b) => byes(a.id) - byes(b.id));
		for (const candidate of candidates) {
			const rest = order.filter((p) => p !== candidate);
			const cost = rematches(rest);
			if (cost < unavoidable) {
				bye = candidate;
				unavoidable = cost;
				pending = rest;
			}
			if (cost === 0) break;
		}
	} else {
		unavoidable = rematches(order);
	}

	const pairings: Pairing[] = [];
	while (pending.length > 0) {
		const [first, ...others] = pending;
		// `others` ya está ordenado por cercanía en la tabla; el orden es estable.
		const options = [...others].sort((a, b) => times(first.id, a.id) - times(first.id, b.id));
		for (const rival of options) {
			const rest = others.filter((p) => p !== rival);
			const cost = times(first.id, rival.id) > 0 ? 1 : 0;
			if (cost + rematches(rest) > unavoidable) continue;
			pairings.push({ player1Id: first.id, player2Id: rival.id });
			unavoidable -= cost;
			pending = rest;
			break;
		}
	}
	if (bye) pairings.push({ player1Id: bye.id, player2Id: BYE });
	return pairings;
}

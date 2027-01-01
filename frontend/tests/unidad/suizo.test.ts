import { describe, expect, it } from 'vitest';
import { BYE, calculateTotalRounds, compareStandings, computeStandings, generatePairings, isValidResult, outcomeOf, type Outcome, type Pairing, type PlayedMatch, type PlayedRound } from '$lib/torneo/suizo';
import { cheapestPairs } from '$lib/torneo/parejas';

/** Azar repetible, para que una falla se pueda volver a ver. */
function seeded(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => `j${i + 1}`);
/** Partida completa. Sin decir quién ganó es doble derrota; contra BYE gana siempre. */
const match = (player1Id: string, player2Id: string, winnerId = ''): PlayedMatch => ({ player1Id, player2Id, winnerId: player2Id === BYE ? player1Id : winnerId, status: 'completed' });
/** «a>b» ganó a, «a=b» doble derrota, «a>BYE» BYE. Cada lista es una ronda, desde la 1. */
const rounds = (...lists: string[]): PlayedRound[] =>
	lists.map((list, i) => ({
		roundNumber: i + 1,
		matches: list.split(' ').filter(Boolean).map((m) => {
			const [a, b] = m.split(/[>=]/);
			return match(a, b, m.includes('>') ? a : '');
		})
	}));
const pairKey = (p: Pick<Pairing, 'player1Id' | 'player2Id'>) => [p.player1Id, p.player2Id].sort().join('|');
const level = (names: string[]) => names.map((id) => ({ id, points: 0 }));

/** Menor cantidad de revanchas posible, probando todas las formas. Solo para pocos jugadores. */
function fewestRematches(names: string[], played: Set<string>): number {
	if (names.length === 0) return 0;
	if (names.length % 2 === 1) return Math.min(...names.map((n) => fewestRematches(names.filter((x) => x !== n), played)));
	const [first, ...rest] = names;
	return Math.min(...rest.map((rival) => (played.has([first, rival].sort().join('|')) ? 1 : 0) + fewestRematches(rest.filter((x) => x !== rival), played)));
}
type Player = { id: string; points: number };
type Played = Pick<PlayedMatch, 'player1Id' | 'player2Id'>[];
/**
 * Lo que hay que minimizar, en orden: revanchas, veces que ya tuvo BYE quien lo recibe, puntos de esa persona,
 * partidas previas entre quienes repiten, y suma de las diferencias de puntos al cuadrado.
 */
function quality(pairs: Pairing[], players: Player[], history: Played): number[] {
	const points = new Map(players.map((p) => [p.id, p.points]));
	const times = (p: Pairing) => history.filter((m) => pairKey(m) === pairKey(p)).length;
	const games = pairs.filter((p) => p.player2Id !== BYE);
	const bye = pairs.find((p) => p.player2Id === BYE);
	return [
		games.filter((p) => times(p) > 0).length,
		bye ? times(bye) : 0,
		bye ? points.get(bye.player1Id)! : 0,
		games.reduce((sum, p) => sum + times(p), 0),
		games.reduce((sum, p) => sum + (points.get(p.player1Id)! - points.get(p.player2Id)!) ** 2, 0)
	];
}
/** Todas las formas de emparejar. Con 10 jugadores son 945. */
function allPairings(names: string[]): Pairing[][] {
	if (names.length % 2 === 1) return allPairings([BYE, ...names]).map((way) => way.map((p) => (p.player1Id === BYE ? { player1Id: p.player2Id, player2Id: BYE } : p)));
	if (names.length === 0) return [[]];
	const [first, ...rest] = names;
	return rest.flatMap((rival) => allPairings(rest.filter((x) => x !== rival)).map((way) => [{ player1Id: first, player2Id: rival }, ...way]));
}
const compareLists = (a: number[], b: number[]) => a.map((v, i) => v - b[i]).find((d) => d !== 0) ?? 0;
/** Cada activo aparece una vez, y hay un BYE solo si son impares. */
function expectComplete(pairings: Pairing[], names: string[]) {
	const seen = pairings.flatMap((p) => [p.player1Id, p.player2Id]).filter((id) => id !== BYE);
	expect([...seen].sort()).toEqual([...names].sort());
	expect(pairings.filter((p) => p.player2Id === BYE)).toHaveLength(names.length % 2);
}

describe('rondas y resultados válidos', () => {
	it('calcula la cantidad de rondas', () => {
		expect([0, 1, 2, 3, 4, 5, 8, 9, 16, 17, 32, 33].map(calculateTotalRounds)).toEqual([0, 0, 1, 2, 3, 3, 3, 4, 4, 5, 5, 6]);
	});
	it('acepta solo los resultados de cada formato', () => {
		const valid = (format: 'BO1' | 'BO3', outcome: Outcome) => [-1, 0, 0.5, 1, 2, 3].flatMap((a) => [-1, 0, 0.5, 1, 2, 3].filter((b) => isValidResult(format, outcome, a, b)).map((b) => `${a}-${b}`));
		expect(valid('BO3', 'player1')).toEqual(['2-0', '2-1']);
		expect(valid('BO3', 'player2')).toEqual(['0-2', '1-2']);
		expect(valid('BO3', 'double_loss')).toEqual(['0-0', '0-1', '1-0', '1-1']);
		expect(valid('BO1', 'player1')).toEqual(['1-0']);
		expect(valid('BO1', 'player2')).toEqual(['0-1']);
		expect(valid('BO1', 'double_loss')).toEqual(['0-0']);
	});
	it('lee los empates viejos como doble derrota', () => {
		expect(['a', 'b', '', null].map((winnerId) => outcomeOf({ player1Id: 'a', player2Id: 'b', winnerId, status: 'completed' }))).toEqual(['player1', 'player2', 'double_loss', 'double_loss']);
		expect(outcomeOf({ player1Id: 'a', player2Id: 'b', winnerId: '', status: 'scheduled' })).toBeNull();
	});
});

describe('tabla', () => {
	it('da 3 por victoria o BYE, y 0 a los dos en una doble derrota', () => {
		const t = computeStandings(['a', 'b', 'c', 'd', 'e'], rounds('a>b c=d e>BYE'));
		expect(Object.values(t).map((r) => r.totalScore)).toEqual([3, 0, 0, 0, 3]);
		for (const id of ['b', 'c', 'd']) expect(t[id]).toMatchObject({ wins: 0, losses: 1, lostRoundsSquared: 1 });
		expect(t.e).toMatchObject({ wins: 1, losses: 0, hadBye: true, opponentWinPct: 0, lostRoundsSquared: 0 });
	});
	it('ejemplo oficial: 6 victorias y derrotas en las rondas 2 y 7 dan 18 puntos y 53', () => {
		const t = computeStandings(['yo', ...ids(8)], rounds('yo>j1', 'j2>yo', 'yo>j3', 'yo>j4', 'yo>j5', 'yo>j6', 'j7>yo', 'yo>j8'));
		expect(t.yo).toMatchObject({ totalScore: 18, wins: 6, losses: 2, lostRoundsSquared: 53 });
	});
	it('una doble derrota suma el cuadrado de su ronda a los dos', () => {
		const t = computeStandings(['a', 'b'], rounds('a>b', 'a=b', 'b=a'));
		expect([t.a.lostRoundsSquared, t.b.lostRoundsSquared]).toEqual([4 + 9, 1 + 4 + 9]);
	});
	it('corregir un resultado reemplaza al anterior, no suma', () => {
		const names = ['a', 'b', 'c', 'd'];
		expect(computeStandings(names, rounds('a>b c>d')).a).toMatchObject({ totalScore: 3, wins: 1, losses: 0, lostRoundsSquared: 0 });
		expect(computeStandings(names, rounds('a=b c>d')).a).toMatchObject({ totalScore: 0, wins: 0, losses: 1, lostRoundsSquared: 1 });
		expect(computeStandings(names, rounds('b>a c>d')).b).toMatchObject({ totalScore: 3, wins: 1, losses: 0 });
	});
	it('ignora partidas sin resultado, y antes de empezar no hay puestos', () => {
		const t = computeStandings(['a', 'b'], [{ roundNumber: 1, matches: [{ ...match('a', 'b'), status: 'scheduled' }] }]);
		expect(t.a).toEqual({ totalScore: 0, wins: 0, losses: 0, opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, hadBye: false });
	});
	it('calcula los porcentajes de los rivales con un decimal', () => {
		// a ganó 3 de 3, b 1 de 3, c 1 de 3, d 1 de 3.
		const t = computeStandings(['a', 'b', 'c', 'd'], rounds('a>b c>d', 'a>c d>b', 'a>d b>c'));
		expect(t.a.opponentWinPct).toBe(33.3);
		expect(t.b.opponentWinPct).toBe(55.6); // (100 + 33,3 + 33,3) / 3
		expect(t.a.opponentOpponentWinPct).toBe(55.6);
		expect(t.b.opponentOpponentWinPct).toBe(48.1); // (33,3 + 55,6 + 55,6) / 3
	});
	it('el BYE no infla los porcentajes de los rivales', () => {
		// b perdió con a y después tuvo BYE: para a, b ganó 0 de 1.
		const t = computeStandings(['a', 'b', 'c'], rounds('a>b c>BYE', 'a>c b>BYE'));
		expect(t.a.opponentWinPct).toBe(0);
		expect(t.b).toMatchObject({ totalScore: 3, opponentWinPct: 100 });
	});
	it('quien se dropea conserva puntos y cuenta como rival con lo que jugó', () => {
		const t = computeStandings(['a', 'b', 'c', 'd'], rounds('a>b c>d', 'c>a'));
		expect(t.b).toMatchObject({ totalScore: 0, opponentWinPct: 50 });
		expect(t.d.opponentWinPct).toBe(100);
	});
	it('no depende del orden de los jugadores', () => {
		const played = rounds('a>b c>d', 'c>a b=d', 'a>d b>c');
		const one = computeStandings(['a', 'b', 'c', 'd'], played);
		const other = computeStandings(['d', 'c', 'b', 'a'], played);
		for (const id of ['a', 'b', 'c', 'd']) expect(one[id]).toEqual(other[id]);
	});
	it('comparten el puesto quienes no se pueden separar, y el siguiente salta', () => {
		const t = computeStandings(['a', 'b', 'c', 'd'], rounds('a>b c>d'));
		expect([t.a.rank, t.c.rank, t.b.rank, t.d.rank]).toEqual([1, 1, 3, 3]);
		// Una doble derrota entre ellos tampoco los separa.
		expect(Object.values(computeStandings(['a', 'b'], rounds('a=b'))).map((r) => r.rank)).toEqual([1, 1]);
	});
	it('ordena por puesto, y sin puesto por el número oficial', () => {
		const row = (name: string, totalScore: number, opponentWinPct: number, opponentOpponentWinPct: number, lostRoundsSquared: number, rank = 0) => ({ name, totalScore, opponentWinPct, opponentOpponentWinPct, lostRoundsSquared, rank });
		const sorted = [row('e', 3, 50, 50, 1), row('d', 3, 50, 50, 4), row('c', 3, 50, 60, 0), row('b', 3, 60, 0, 0), row('a', 6, 0, 0, 0)].sort(compareStandings);
		expect(sorted.map((r) => r.name)).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect([row('a', 3, 0, 0, 0, 2), row('b', 3, 0, 0, 0, 1)].sort(compareStandings).map((r) => r.name)).toEqual(['b', 'a']);
	});
});

describe('cada desempate decide un puesto', () => {
	/** Otra forma de calcular lo mismo, directo del reglamento, para comparar. */
	function official(names: string[], played: PlayedRound[]) {
		const all = played.flatMap((r) => r.matches.map((m) => ({ ...m, n: r.roundNumber })));
		const real = (id: string) => all.filter((m) => m.player2Id !== BYE && (m.player1Id === id || m.player2Id === id));
		const rivals = (id: string) => real(id).map((m) => (m.player1Id === id ? m.player2Id : m.player1Id));
		const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b) / v.length : 0);
		const rate = (id: string) => real(id).filter((m) => m.winnerId === id).length / real(id).length;
		const b = (id: string) => mean(rivals(id).map(rate));
		return Object.fromEntries(names.map((id) => [id, [
			all.filter((m) => m.winnerId === id).length * 3,
			Number((b(id) * 100).toFixed(1)),
			Number((mean(rivals(id).map(b)) * 100).toFixed(1)),
			real(id).filter((m) => m.winnerId !== id).reduce((sum, m) => sum + m.n ** 2, 0)
		]]));
	}
	/** Torneo de 24 en 7 rondas: 8 juegan todos contra todos y 16 por suizo. */
	function event(seed: number): { names: string[]; played: PlayedRound[] } {
		const random = seeded(seed);
		const group = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'];
		const swiss = ids(16);
		const played: PlayedRound[] = [];
		for (let roundNumber = 1; roundNumber <= 7; roundNumber++) {
			const circle = [group[0], ...group.slice(1).map((_, i) => group[1 + ((i + roundNumber) % 7)])];
			const table = computeStandings(swiss, played);
			const pairs = [
				...[0, 1, 2, 3].map((i) => ({ player1Id: circle[i], player2Id: circle[7 - i] })),
				...generatePairings(swiss.map((id) => ({ id, points: table[id].totalScore })), played.flatMap((r) => r.matches), random)
			];
			played.push({ roundNumber, matches: pairs.map((p) => match(p.player1Id, p.player2Id, [p.player1Id, p.player2Id, ''][Math.floor(random() * 2.2)])) });
		}
		return { names: [...group, ...swiss], played };
	}
	/** Qué separó a cada uno del que le sigue. */
	function deciders({ names, played }: ReturnType<typeof event>) {
		const numbers = official(names, played);
		const table = computeStandings(names, played);
		const order = [...names].sort((a, b) => table[a].rank - table[b].rank);
		return order.slice(1).map((below, i) => {
			const above = order[i];
			const part = [0, 1, 2, 3].find((k) => numbers[above][k] !== numbers[below][k]);
			if (part !== undefined) return { above, below, by: ['puntos', 'rivales', 'rivales de rivales', 'rondas perdidas'][part], ok: numbers[above][part] > numbers[below][part] };
			const direct = played.flatMap((r) => r.matches).find((m) => [m.player1Id, m.player2Id].sort().join() === [above, below].sort().join());
			if (table[above].rank !== table[below].rank) return { above, below, by: 'partido entre ellos', ok: direct?.winnerId === above };
			return { above, below, by: 'comparten', ok: !direct?.winnerId };
		});
	}
	it('un mismo torneo usa los cinco criterios', () => {
		const torneo = event(44);
		const steps = deciders(torneo);
		expect(steps.filter((s) => !s.ok)).toEqual([]);
		expect(new Set(steps.map((s) => s.by))).toEqual(new Set(['puntos', 'rivales', 'rivales de rivales', 'rondas perdidas', 'partido entre ellos']));
		const numbers = official(torneo.names, torneo.played);
		const table = computeStandings(torneo.names, torneo.played);
		for (const id of torneo.names) expect([table[id].totalScore, table[id].opponentWinPct, table[id].opponentOpponentWinPct, table[id].lostRoundsSquared], id).toEqual(numbers[id]);
	});
	it('entre tres iguales va primero quien les ganó a los otros, y en una ronda triangular comparten', () => {
		// Todos contra todos repetido para que queden iguales en todo: a, b y c se ganan en círculo.
		const t = computeStandings(['a', 'b', 'c'], rounds('a>b', 'b>c', 'c>a'));
		expect(new Set(Object.values(t).map((r) => r.totalScore))).toEqual(new Set([3]));
		expect([t.b.rank, t.a.rank, t.c.rank]).toEqual([3, 1, 2]);
	});
});

describe('emparejamientos', () => {
	it('con pares no hay BYE y con impares hay uno solo', () => {
		for (let n = 2; n <= 33; n++) expectComplete(generatePairings(level(ids(n)), [], seeded(n)), ids(n));
	});
	it('no deja varios BYE cuando los últimos ya jugaron entre sí', () => {
		// El algoritmo anterior armaba a-b y dejaba a c y d, que ya jugaron, con un BYE cada uno.
		const points = [{ id: 'a', points: 3 }, { id: 'b', points: 3 }, { id: 'c', points: 0 }, { id: 'd', points: 0 }];
		const pairings = generatePairings(points, [match('a', 'c'), match('c', 'd')], seeded(1));
		expectComplete(pairings, ['a', 'b', 'c', 'd']);
		expect(pairings.map(pairKey).sort()).toEqual(['a|d', 'b|c']);
	});
	it('el BYE le toca al último que no lo tuvo', () => {
		const points = [{ id: 'a', points: 6 }, { id: 'b', points: 3 }, { id: 'c', points: 3 }, { id: 'd', points: 1 }, { id: 'e', points: 0 }];
		expect(generatePairings(points, [match('e', BYE)], seeded(1)).find((p) => p.player2Id === BYE)?.player1Id).toBe('d');
	});
	it('repite el BYE solo si la otra opción es repetir rival', () => {
		// a-b ya jugaron. Con c libre, jugarían a-b otra vez: el BYE va para a o b aunque ya lo hayan tenido.
		const pairings = generatePairings(level(['a', 'b', 'c']), [match('a', 'b'), match('a', BYE), match('b', BYE)], seeded(3));
		expectComplete(pairings, ['a', 'b', 'c']);
		expect(pairings.map(pairKey)).not.toContain('a|b');
	});
	it('repite rival como último recurso, y lo menos posible', () => {
		const all = [match('a', 'b'), match('c', 'd'), match('a', 'c'), match('b', 'd'), match('a', 'd')];
		expect(generatePairings(level(['a', 'b', 'c', 'd']), all, seeded(1)).map(pairKey).sort()).not.toContain('a|b');
		expectComplete(generatePairings(level(['a', 'b']), [match('a', 'b')], seeded(1)), ['a', 'b']);
	});
	it('coincide con la mejor solución posible en 1500 casos al azar', () => {
		const random = seeded(42);
		const problems: string[] = [];
		for (let round = 0; round < 1500; round++) {
			const names = ids(2 + Math.floor(random() * 7));
			const density = random();
			const history = names.flatMap((a, i) => names.slice(i + 1).filter(() => random() < density).map((b) => match(a, b)));
			const pairings = generatePairings(names.map((id) => ({ id, points: Math.floor(random() * 4) * 3 })), history, random);
			const played = new Set(history.map((m) => [m.player1Id, m.player2Id].sort().join('|')));
			const seen = pairings.flatMap((p) => [p.player1Id, p.player2Id]).filter((id) => id !== BYE);
			if (new Set(seen).size !== names.length || seen.length !== names.length) problems.push(`faltan jugadores: ${JSON.stringify(pairings)}`);
			const repeated = pairings.filter((p) => played.has(pairKey(p))).length;
			if (repeated !== fewestRematches(names, played)) problems.push(`${repeated} revanchas de más: ${JSON.stringify({ names, history, pairings })}`);
		}
		expect(problems).toEqual([]);
	});
});

describe('el mejor cruce posible', () => {
	it('en torneos de hasta 10 jugadores, con drops y rondas de más, ninguna otra combinación es mejor', () => {
		const random = seeded(2026);
		const ways = new Map<string, Pairing[][]>();
		let checked = 0;
		const worse: { got: number[]; best: number[] }[] = [];
		for (let event = 0; event < 250; event++) {
			const size = 3 + (event % 8);
			let active = ids(size);
			const played: PlayedRound[] = [];
			for (let roundNumber = 1; roundNumber <= calculateTotalRounds(size) + 2 && active.length > 1; roundNumber++) {
				const table = computeStandings(ids(size), played);
				const players = active.map((id) => ({ id, points: table[id].totalScore }));
				const history = played.flatMap((r) => r.matches);
				const pairings = generatePairings(players, history, random);
				expectComplete(pairings, active);
				if (!ways.has(active.join())) ways.set(active.join(), allPairings(active));
				const best = ways.get(active.join())!.map((way) => quality(way, players, history)).reduce((a, b) => (compareLists(b, a) < 0 ? b : a));
				const got = quality(pairings, players, history);
				checked++;
				if (compareLists(got, best) !== 0) worse.push({ got, best });
				played.push({ roundNumber, matches: pairings.map((p) => match(p.player1Id, p.player2Id, [p.player1Id, p.player2Id, ''][Math.floor(random() * 2.3)])) });
				if (random() < 0.4) active = active.filter((_, i) => i !== Math.floor(random() * active.length));
			}
		}
		expect(checked).toBeGreaterThan(900);
		expect(worse).toEqual([]);
	}, 30_000);
	it('con 2 a 12 personas y costos al azar, encuentra siempre el total más barato', () => {
		const random = seeded(7);
		for (let round = 0; round < 1000; round++) {
			const n = 2 + 2 * (round % 6);
			const highest = [1, 3, 20, 1000][round % 4];
			const costs = Array.from({ length: n }, () => Array.from({ length: n }, () => Math.floor(random() * (highest + 1))));
			const cost = (a: number, b: number) => costs[Math.min(a, b)][Math.max(a, b)];
			// Por conjuntos: lo más barato para juntar a los que marca cada número en binario.
			const best = [0];
			for (let set = 1; set < 2 ** n; set++) {
				best[set] = Infinity;
				const first = Math.log2(set & -set);
				for (let b = first + 1; b < n; b++) if (set & (1 << b)) best[set] = Math.min(best[set], cost(first, b) + best[set ^ (1 << first) ^ (1 << b)]);
			}
			const mates = cheapestPairs(n, cost);
			expect(mates.every((m, i) => m !== i && mates[m] === i)).toBe(true);
			expect(mates.reduce((sum, m, i) => sum + (i < m ? cost(i, m) : 0), 0)).toBe(best[2 ** n - 1]);
		}
	});
	it('sin drops y dentro de las rondas previstas nunca se repite un rival ni el BYE', () => {
		const repeated: string[] = [];
		for (const size of [...Array.from({ length: 39 }, (_, i) => i + 2), 63, 64]) {
			for (let seed = 0; seed < (size <= 16 ? 40 : 4); seed++) {
				const random = seeded(size * 1000 + seed);
				const seen = new Set<string>();
				const played: PlayedRound[] = [];
				for (let roundNumber = 1; roundNumber <= calculateTotalRounds(size); roundNumber++) {
					const table = computeStandings(ids(size), played);
					const pairings = generatePairings(ids(size).map((id) => ({ id, points: table[id].totalScore })), played.flatMap((r) => r.matches), random);
					for (const key of pairings.map(pairKey)) {
						if (seen.has(key)) repeated.push(`${size} jugadores, ronda ${roundNumber}: ${key}`);
						seen.add(key);
					}
					played.push({ roundNumber, matches: pairings.map((p) => match(p.player1Id, p.player2Id, [p.player1Id, p.player2Id, ''][Math.floor(random() * 2.2)])) });
				}
			}
		}
		expect(repeated).toEqual([]);
	}, 30_000);
});

describe('torneos completos simulados', () => {
	for (const size of [2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 16, 17, 24, 31, 32, 33, 64, 65]) {
		it(`${size} jugadores, con y sin drops`, () => {
			for (const drops of [false, true]) {
				const random = seeded(size * 10 + Number(drops));
				let active = ids(size);
				const played: PlayedRound[] = [];
				const total = calculateTotalRounds(size);
				for (let round = 1; round <= total; round++) {
					const table = computeStandings(ids(size), played);
					const history = played.flatMap((r) => r.matches);
					const pairings = generatePairings(active.map((id) => ({ id, points: table[id].totalScore })), history, random);
					expectComplete(pairings, active);
					played.push({ roundNumber: round, matches: pairings.map((p) => match(p.player1Id, p.player2Id, [p.player1Id, p.player2Id, ''][Math.floor(random() * 3)])) });
					if (drops && active.length > 3) active = active.filter((_, i) => i !== Math.floor(random() * active.length));
				}
				const table = Object.values(computeStandings(ids(size), played));
				// Cada partida reparte 3 puntos, salvo las dobles derrotas, que no reparten.
				const won = played.flatMap((r) => r.matches).filter((m) => outcomeOf(m) !== 'double_loss').length;
				expect(table.reduce((sum, r) => sum + r.totalScore, 0)).toBe(won * 3);
				for (const r of table) expect([r.opponentWinPct, r.opponentOpponentWinPct].every((v) => v >= 0 && v <= 100)).toBe(true);
				expect(Math.min(...table.map((r) => r.rank))).toBe(1);
			}
		});
	}
});

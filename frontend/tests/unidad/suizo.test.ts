import { describe, expect, it } from 'vitest';
import { BYE, calculateTotalRounds, compareStandings, computeStandings, generatePairings, isValidScore, type Pairing, type PlayedMatch } from '$lib/torneo/suizo';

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
const match = (player1Id: string, player2Id: string, player1Score = 0, player2Score = 0): PlayedMatch => ({ player1Id, player2Id, player1Score, player2Score, status: 'completed' });
const pairKey = (p: Pairing) => [p.player1Id, p.player2Id].sort().join('|');
const level = (names: string[]) => names.map((id) => ({ id, points: 0 }));

/** Menor cantidad de revanchas posible, probando todas las formas. Solo para pocos jugadores. */
function fewestRematches(names: string[], played: Set<string>): number {
	if (names.length === 0) return 0;
	if (names.length % 2 === 1) return Math.min(...names.map((n) => fewestRematches(names.filter((x) => x !== n), played)));
	const [first, ...rest] = names;
	return Math.min(...rest.map((rival) => (played.has([first, rival].sort().join('|')) ? 1 : 0) + fewestRematches(rest.filter((x) => x !== rival), played)));
}
/** Cada activo aparece una vez, y hay un BYE solo si son impares. */
function expectComplete(pairings: Pairing[], names: string[]) {
	const seen = pairings.flatMap((p) => [p.player1Id, p.player2Id]).filter((id) => id !== BYE);
	expect([...seen].sort()).toEqual([...names].sort());
	expect(pairings.filter((p) => p.player2Id === BYE)).toHaveLength(names.length % 2);
}

describe('rondas y resultados válidos', () => {
	it('calcula la cantidad de rondas', () => {
		expect([0, 1, 2, 3, 4, 5, 8, 9, 16, 17, 32, 33].map(calculateTotalRounds)).toEqual([0, 0, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
	});
	it('acepta solo los resultados de cada formato', () => {
		const valid = (format: 'BO1' | 'BO3') => [0, 1, 2, 3].flatMap((a) => [0, 1, 2, 3].filter((b) => isValidScore(format, a, b)).map((b) => `${a}-${b}`));
		expect(valid('BO1')).toEqual(['0-1', '1-0']);
		expect(valid('BO3')).toEqual(['0-2', '1-1', '1-2', '2-0', '2-1']);
	});
});

describe('tabla', () => {
	it('da 3 por victoria, 1 por empate y 3 por BYE', () => {
		const t = computeStandings(['a', 'b', 'c', 'd', 'e'], [match('a', 'b', 2, 1), match('c', 'd', 1, 1), match('e', BYE)]);
		expect(Object.values(t).map((r) => r.totalScore)).toEqual([3, 0, 1, 1, 3]);
		expect(t.e).toMatchObject({ wins: 1, hadBye: true, omw: 0, gw: 0, ogw: 0 });
		expect(t.a).toMatchObject({ wins: 1, losses: 0, draws: 0, gw: 2 / 3, hadBye: false });
	});
	it('corregir un resultado reemplaza al anterior, no suma', () => {
		const wrong = computeStandings(['a', 'b'], [match('a', 'b', 2, 0)]);
		const fixed = computeStandings(['a', 'b'], [match('a', 'b', 0, 2)]);
		expect(wrong.a).toMatchObject({ totalScore: 3, wins: 1, losses: 0 });
		expect(fixed.a).toMatchObject({ totalScore: 0, wins: 0, losses: 1 });
		expect(fixed.b).toMatchObject({ totalScore: 3, wins: 1, losses: 0 });
	});
	it('ignora partidas sin resultado', () => {
		expect(computeStandings(['a', 'b'], [{ ...match('a', 'b'), status: 'scheduled' }]).a).toMatchObject({ totalScore: 0, draws: 0, omw: 0 });
	});
	it('el BYE no infla los desempates de los rivales', () => {
		// b perdió con a y después tuvo BYE: para a, b ganó 0 de 1.
		const t = computeStandings(['a', 'b', 'c'], [match('a', 'b', 2, 0), match('c', BYE), match('a', 'c', 2, 1), match('b', BYE)]);
		expect(t.a.omw).toBe(0);
		expect(t.a.ogw).toBeCloseTo((0 + 1 / 3) / 2);
		expect(t.b).toMatchObject({ totalScore: 3, omw: 1, ogw: 4 / 5 });
	});
	it('quien se dropea conserva puntos y cuenta como rival con lo que jugó', () => {
		const t = computeStandings(['a', 'b', 'c', 'd'], [match('a', 'b', 2, 0), match('c', 'd', 2, 0), match('a', 'c', 0, 2)]);
		expect(t.b).toMatchObject({ totalScore: 0, omw: 1 / 2 });
		expect(t.d.omw).toBe(1);
	});
	it('calcula OGW con el GW final de cada rival, sin importar el orden de los jugadores', () => {
		const games = [match('a', 'b', 2, 1), match('c', 'd', 2, 0), match('a', 'c', 1, 2), match('b', 'd', 1, 1)];
		const one = computeStandings(['a', 'b', 'c', 'd'], games);
		const other = computeStandings(['d', 'c', 'b', 'a'], games);
		for (const id of ['a', 'b', 'c', 'd']) expect(one[id]).toEqual(other[id]);
		expect(one.a.ogw).toBeCloseTo((2 / 5 + 4 / 5) / 2);
	});
	it('ordena por puntos, OMW, GW y OGW', () => {
		const row = (name: string, totalScore: number, omw: number, gw: number, ogw: number) => ({ name, totalScore, omw, gw, ogw });
		const sorted = [row('e', 3, 0.5, 0.5, 0.1), row('d', 3, 0.5, 0.5, 0.2), row('c', 3, 0.5, 0.6, 0), row('b', 3, 0.6, 0, 0), row('a', 6, 0, 0, 0)].sort(compareStandings);
		expect(sorted.map((r) => r.name)).toEqual(['a', 'b', 'c', 'd', 'e']);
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

describe('torneos completos simulados', () => {
	for (const size of [2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 16, 17, 24, 31, 32, 33, 64, 65]) {
		it(`${size} jugadores, con y sin drops`, () => {
			for (const drops of [false, true]) {
				const random = seeded(size * 10 + Number(drops));
				let active = ids(size);
				const history: PlayedMatch[] = [];
				const total = calculateTotalRounds(size);
				for (let round = 1; round <= total; round++) {
					const table = computeStandings(ids(size), history);
					const pairings = generatePairings(active.map((id) => ({ id, points: table[id].totalScore })), history, random);
					expectComplete(pairings, active);
					if (size > 4 && !drops) {
						const before = new Set(history.map(pairKey));
						expect(pairings.filter((p) => before.has(pairKey(p)))).toEqual([]);
					}
					for (const p of pairings) {
						const [s1, s2] = p.player2Id === BYE ? [0, 0] : [[2, 0], [2, 1], [1, 1], [1, 2], [0, 2]][Math.floor(random() * 5)];
						history.push(match(p.player1Id, p.player2Id, s1, s2));
					}
					if (drops && active.length > 3) active = active.filter((_, i) => i !== Math.floor(random() * active.length));
				}
				const table = Object.values(computeStandings(ids(size), history));
				const draws = history.filter((m) => m.player2Id !== BYE && m.player1Score === m.player2Score).length;
				// Cada partida reparte 3 puntos, salvo los empates, que reparten 2.
				expect(table.reduce((sum, r) => sum + r.totalScore, 0)).toBe(history.length * 3 - draws);
				for (const r of table) expect([r.omw, r.gw, r.ogw].every((v) => v >= 0 && v <= 1)).toBe(true);
			}
		});
	}
});

import { expect, it } from 'vitest';
import { recorrido, rondasCerradas } from '../../src/lib/torneo/recorrido';
import { computeStandings, generatePairings } from '../../src/lib/torneo/suizo';
import type { Match, Player } from '../../src/lib/types/firebase';

const ficha = (datos: Partial<Player>): Player => ({ id: 'a', name: 'A', totalScore: 0, wins: 0, losses: 0, lostRoundsSquared: 0, status: 'active', hadBye: false, ...datos });

it('dice lo mismo que las partidas, en torneos enteros de hasta 6 rondas', () => {
	let semilla = 11;
	const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
	for (const n of [5, 8, 13, 33]) {
		const ids = Array.from({ length: n }, (_, i) => `p${i}`);
		const historia: { roundNumber: number; matches: Match[] }[] = [];
		const real: Record<string, boolean[]> = Object.fromEntries(ids.map((id) => [id, []]));
		let tabla = computeStandings(ids, []);
		for (let roundNumber = 1; roundNumber <= (n > 32 ? 6 : 4); roundNumber++) {
			const parejas = generatePairings(ids.map((id) => ({ id, points: tabla[id].totalScore })), historia.flatMap((h) => h.matches), azar);
			const matches = parejas.map((p, i): Match => {
				const bye = p.player2Id === 'BYE';
				const x = bye ? 0 : azar();
				const winnerId = x < 0.45 ? p.player1Id : x < 0.9 ? p.player2Id : '';
				for (const id of [p.player1Id, p.player2Id]) real[id]?.push(id === winnerId);
				return { id: `${roundNumber}-${i}`, roundId: `${roundNumber}`, ...p, player1Score: winnerId === p.player1Id ? 2 : 0, player2Score: winnerId === p.player2Id ? 2 : 0, winnerId, status: 'completed' };
			});
			historia.push({ roundNumber, matches });
			tabla = computeStandings(ids, historia);
			const fichas = ids.map((id) => ficha({ id, ...tabla[id] }));
			expect(rondasCerradas({ status: 'playing', currentRound: roundNumber }, fichas, null)).toBe(roundNumber);
			for (const f of fichas) expect(recorrido(f, roundNumber)).toEqual(real[f.id]);
		}
	}
});

it('no inventa cuando la ficha no alcanza', () => {
	expect(recorrido(ficha({ wins: 1, losses: 1, lostRoundsSquared: undefined }), 2)).toBeNull();
	// Se salteó una ronda y sigue jugando: no se sabe cuál.
	expect(recorrido(ficha({ wins: 1 }), 2)).toBeNull();
	// 1 y 8, o 4 y 7: las dos suman 65.
	expect(recorrido(ficha({ wins: 6, losses: 2, lostRoundsSquared: 65 }), 8)).toBeNull();
	// Mientras no se sabe cuántas rondas cuentan.
	expect(recorrido(ficha({ wins: 2 }), null)).toBeNull();
});

it('nunca marca mal a quien se retiró, aunque haya vuelto y se haya retirado otra vez', () => {
	// Jugó la 1 y la 3 de 4: ganó una y perdió la otra. Las marcas dirían que fueron la 1 y la 2.
	for (const lostRoundsSquared of [1, 9]) {
		expect(recorrido(ficha({ wins: 1, losses: 1, lostRoundsSquared, status: 'dropped' }), 4)).toBeNull();
		expect(recorrido(ficha({ wins: 1, losses: 1, lostRoundsSquared }), 4)).toBeNull();
	}
	// Jugó todas y se retiró al final: ahí sí se sabe.
	expect(recorrido(ficha({ wins: 1, losses: 1, lostRoundsSquared: 4, status: 'dropped' }), 2)).toEqual([true, false]);
});

it('cuenta las rondas cerradas sin confundir la ronda en curso', () => {
	const partida = (status: Match['status']) => ({ status }) as Match;
	const enCurso = { status: 'playing' as const, currentRound: 3 };
	const dos = [ficha({ wins: 2 })];
	expect(rondasCerradas(enCurso, dos, [partida('completed'), partida('scheduled')])).toBe(2);
	// Ya están los resultados y todos se saltearon alguna: con las fichas solas parecerían 2.
	expect(rondasCerradas(enCurso, dos, [partida('completed')])).toBe(3);
	expect(rondasCerradas(enCurso, dos, null)).toBeNull();
	// Finalizado con una partida sin jugar: los resultados que hay suman.
	expect(rondasCerradas({ status: 'completed', currentRound: 3 }, dos, [partida('completed'), partida('scheduled')])).toBe(3);
	expect(rondasCerradas({ status: 'completed', currentRound: 3 }, dos, [partida('scheduled')])).toBe(2);
});

import { describe, expect, it } from 'vitest';
import { esDelJuez, noCoinciden, quienCargo, reabierta } from '../../src/lib/torneo/carga';
import { tablaAlDia } from '../../src/lib/torneo/recorrido';
import type { Match, Player } from '../../src/lib/types/firebase';

const gana1 = { player1Score: 2, player2Score: 0, winnerId: 'a' };
const gana2 = { player1Score: 1, player2Score: 2, winnerId: 'b' };
const partida = (extra: Partial<Match> = {}): Match => ({ id: 'm', roundId: 'r', player1Id: 'a', player2Id: 'b', player1Score: 0, player2Score: 0, winnerId: '', status: 'scheduled', ...extra });
const hecha = (extra: Partial<Match>) => partida({ status: 'completed', ...extra });

describe('quién cargó', () => {
	it.each<[string, Match, ReturnType<typeof quienCargo>, boolean, boolean]>([
		['sin resultado', partida(), null, false, false],
		['de antes, o cerrada por tiempo', hecha(gana1), null, true, false],
		['el juez', hecha({ ...gana1, loadedBy: 'judge' }), 'judge', true, false],
		['el juez, después de que no coincidieran', hecha({ ...gana1, loadedBy: 'judge', report1: { ...gana1, times: 1 }, report2: { ...gana2, times: 1 } }), 'judge', true, false],
		['un jugador', hecha({ ...gana1, loadedBy: 'player1', report1: { ...gana1, times: 1 } }), 'player1', false, false],
		['un jugador, corregido por el juez con la app anterior', hecha({ ...gana2, loadedBy: 'player1', report1: { ...gana1, times: 1 } }), 'judge', true, false],
		['los dos lo mismo', hecha({ ...gana2, loadedBy: 'player2', report1: { ...gana2, times: 3 }, report2: { ...gana2, times: 1 } }), 'both', false, false],
		['cada uno algo distinto', hecha({ ...gana2, loadedBy: 'player2', report1: { ...gana1, times: 1 }, report2: { ...gana2, times: 1 } }), 'player2', false, true]
	])('%s', (_, m, quien, juez, distinto) => {
		expect([quienCargo(m), esDelJuez(m), noCoinciden(m)]).toEqual([quien, juez, distinto]);
	});
});

it('volver atrás deja la ronda solo para el juez, salvo con el reloj puesto', () => {
	const t = { status: 'playing' as const, currentRoundId: 'r1' };
	const clock = { roundId: 'r1' } as never;
	expect([reabierta(t), reabierta({ ...t, reopened: 'r0' }), reabierta({ ...t, reopened: 'r1' }), reabierta({ ...t, reopened: 'r1', clock })]).toEqual([false, false, true, false]);
	expect(reabierta({ ...t, reopened: 'r1', clock: { roundId: 'r0' } as never })).toBe(true);
});

describe('tabla al día', () => {
	const jugador = (id: string, wins: number, losses: number, lostRoundsSquared: number) => ({ id, name: id, wins, losses, lostRoundsSquared, totalScore: wins * 3, status: 'active', hadBye: false }) as Player;
	const t = { status: 'playing', currentRound: 2 } as const;
	const al = (jugadores: Player[], ...partidas: Match[]) => tablaAlDia(t, jugadores, partidas);
	it('una ronda sin terminar no le falta a nadie', () => {
		expect(al([jugador('a', 1, 0, 0), jugador('b', 0, 1, 1)], partida())).toBe(true);
		expect(tablaAlDia(t, [], null)).toBe(true);
	});
	it('falta la ronda entera, o cambió quién ganó', () => {
		expect(al([jugador('a', 1, 0, 0), jugador('b', 0, 1, 1)], hecha(gana1))).toBe(false);
		expect(al([jugador('a', 2, 0, 0), jugador('b', 0, 2, 5)], hecha(gana1))).toBe(true);
		expect(al([jugador('a', 2, 0, 0), jugador('b', 0, 2, 5)], hecha(gana2))).toBe(false);
		expect(al([jugador('a', 2, 0, 0), jugador('b', 0, 2, 5)], hecha({ winnerId: '' }))).toBe(false);
	});
	it('un BYE cuenta como ganada, y con alguien que se salteó una ronda no se sabe', () => {
		expect(al([jugador('a', 2, 0, 0)], hecha({ player2Id: 'BYE', winnerId: 'a' }))).toBe(true);
		expect(al([jugador('a', 2, 0, 0), jugador('b', 0, 1, 4)], hecha(gana1))).toBeNull();
	});
});

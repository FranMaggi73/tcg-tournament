import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import StandingsTable from '$lib/components/tournaments/StandingsTable.svelte';
import { generateStandingsCSV } from '$lib/services/export';
import type { Player } from '$lib/types/firebase';

const player = (name: string, totalScore: number, extra: Partial<Player> = {}): Player => ({
	id: name, uid: name, name, totalScore, wins: 0, losses: 0, opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, status: 'active', hadBye: false, ...extra
});

describe('StandingsTable', () => {
	it('muestra a los jugadores en orden y marca a los dropeados', () => {
		const { body } = render(StandingsTable, { props: { tournamentId: 't', players: [player('Ana', 3), player('Leo', 9), player('Mia', 6, { status: 'dropped' })] } });
		expect([...body.matchAll(/Ana|Leo|Mia/g)].map(([name]) => name)).toEqual(['Leo', 'Mia', 'Ana']);
		expect(body).toContain('Dropped');
	});
	it('respeta el puesto guardado, que incluye el partido entre ellos', () => {
		const { body } = render(StandingsTable, { props: { tournamentId: 't', players: [player('Ana', 3, { rank: 2 }), player('Leo', 3, { rank: 1 }), player('Mia', 3, { rank: 2 })] } });
		expect([...body.matchAll(/Ana|Leo|Mia/g)].map(([name]) => name)).toEqual(['Leo', 'Ana', 'Mia']);
		expect(body).not.toMatch(/OMW|OGW|Empat/);
	});
});

describe('exportar CSV', () => {
	it('protege comas, comillas y fórmulas en los nombres', () => {
		const lines = generateStandingsCSV([{ ...player('=HYPERLINK("x"), jaja', 3, { opponentWinPct: 50, lostRoundsSquared: 53 }), rank: 1 }]).split('\n');
		expect(lines[1]).toBe(`1,"'=HYPERLINK(""x""), jaja",3,0,0,50.0%,0.0%,53`);
	});
});

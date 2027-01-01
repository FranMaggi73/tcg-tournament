import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cajon, raiz } from './raiz.svelte';

const { refreshStandings } = vi.hoisted(() => ({ refreshStandings: vi.fn(async () => {}) }));
vi.mock('$lib/services/tournament_api', () => ({ tournamentApi: { refreshStandings } }));
const { mantenerTabla } = await import('../../src/lib/stores/tablaAlDia.svelte');

const partidas = (gano: string) => [{ id: 'm', winnerId: gano, player1Score: gano === 'a' ? 2 : 0, player2Score: gano === 'b' ? 2 : 0, status: 'completed' }];
const pasar = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); flushSync(); };
let soltar: () => void;
beforeEach(() => { vi.useFakeTimers(); refreshStandings.mockClear(); });
afterEach(() => { soltar(); vi.useRealTimers(); });

it('varios cambios seguidos rehacen la tabla una sola vez, cuando se calma', async () => {
	const vivo = cajon({ torneo: { id: 't', currentRoundId: 'r1' }, partidas: partidas('a'), tablaAlDia: false as boolean | null, confirmado: true });
	soltar = raiz(() => mantenerTabla(vivo as never, () => true));
	await pasar(1600);
	expect(refreshStandings).toHaveBeenCalledTimes(1);
	for (const gano of ['b', 'a', 'b', 'a', 'b']) { vivo.partidas = partidas(gano); await pasar(15_000); }
	expect(refreshStandings).toHaveBeenCalledTimes(1);
	await pasar(5_100);
	expect(refreshStandings).toHaveBeenCalledTimes(2);
	await pasar(60_000);
	expect(refreshStandings).toHaveBeenCalledTimes(2);
	// Si la tabla ya está al día, no hace nada.
	vivo.tablaAlDia = true;
	vivo.partidas = partidas('a');
	await pasar(60_000);
	expect(refreshStandings).toHaveBeenCalledTimes(2);
});

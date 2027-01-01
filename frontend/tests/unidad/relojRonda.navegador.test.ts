import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { raiz } from './raiz.svelte';
import type { Clock } from '../../src/lib/types/firebase';

const { hora, leerReloj } = vi.hoisted(() => ({
	hora: { lista: true, dudosa: false, ahora: () => Date.now(), sincronizar: vi.fn(async () => true) },
	leerReloj: vi.fn()
}));
vi.mock('$lib/services/hora', () => ({ horaServidor: hora }));
vi.mock('$lib/services/tournament', () => ({ leerReloj }));
const { RelojRonda } = await import('../../src/lib/stores/relojRonda.svelte');

const MIN = 60_000;
const INICIO = Date.parse('2027-01-10T20:00:00Z');
const sello = (ms: number) => ({ toMillis: () => ms }) as Clock['startedAt'];
const reloj = (left: number): Clock => ({ roundId: 'r1', left, startedAt: sello(INICIO), pausedAt: null });
const pasar = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); flushSync(); };

let servidor: Clock;
let cerrar = () => {};
const documento = Object.assign(new EventTarget(), { visibilityState: 'visible' });

/** El torneo como lo ve este celular. Firestore lo da por confirmado aunque la conexión esté cortada sin que se note. */
function abrir(left: number) {
	servidor = reloj(left);
	const vivo = { id: 't1', confirmado: true, torneo: { status: 'playing', currentRoundId: 'r1', clock: servidor } };
	let ronda!: InstanceType<typeof RelojRonda>;
	cerrar = raiz(() => (ronda = new RelojRonda(vivo as never)));
	flushSync();
	return ronda;
}
/** Bloquea la pantalla: los contadores se frenan y, al volver, la hora ya pasó. */
function dormir(ms: number) {
	documento.visibilityState = 'hidden';
	documento.dispatchEvent(new Event('visibilitychange'));
	vi.setSystemTime(Date.now() + ms);
}
function despertar() {
	documento.visibilityState = 'visible';
	documento.dispatchEvent(new Event('visibilitychange'));
	flushSync();
}

beforeEach(() => {
	vi.useFakeTimers({ now: INICIO });
	vi.stubGlobal('document', documento);
	vi.stubGlobal('window', new EventTarget());
	vi.stubGlobal('navigator', { onLine: true });
	documento.visibilityState = 'visible';
	hora.sincronizar.mockReset().mockResolvedValue(true);
	leerReloj.mockReset().mockImplementation(async () => servidor);
});
afterEach(() => { cerrar(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('despierto, el tiempo se da por cumplido al confirmarlo, con una sola lectura', async () => {
	const ronda = abrir(MIN);
	await pasar(59_000);
	expect(ronda.terminado).toBe(false);
	expect(leerReloj).not.toHaveBeenCalled();
	await pasar(1500);
	expect(ronda.terminado).toBe(true);
	await pasar(5 * MIN);
	expect(ronda.terminado).toBe(true);
	expect(leerReloj).toHaveBeenCalledTimes(1);
});

it('al despertar con la conexión cortada, no da por cumplido un reloj al que le sumaron tiempo', async () => {
	const ronda = abrir(MIN);
	await pasar(1000);
	dormir(2 * MIN);
	servidor = reloj(6 * MIN);
	despertar();
	expect(ronda.terminado).toBe(false);
	for (let i = 0; i < 40; i++) {
		await pasar(1000);
		expect(ronda.terminado).toBe(false);
	}
	expect(ronda.sinSenal).toBe(true);
	expect(leerReloj.mock.calls.length).toBeLessThanOrEqual(3);
});

it('si ya lo había dado por cumplido, al despertar lo vuelve a confirmar', async () => {
	const ronda = abrir(MIN);
	await pasar(MIN + 1000);
	expect(ronda.terminado).toBe(true);
	dormir(MIN);
	servidor = reloj(10 * MIN);
	// En algunos celulares los contadores arrancan antes de que avisen que volvió la pantalla.
	documento.visibilityState = 'visible';
	await pasar(250);
	expect(ronda.terminado).toBe(false);
	despertar();
	await pasar(1000);
	expect(ronda.terminado).toBe(false);
	dormir(MIN);
	servidor = reloj(MIN);
	despertar();
	await pasar(500);
	expect(ronda.terminado).toBe(true);
});

it('una confirmación que quedó en camino al dormirse no vale', async () => {
	const ronda = abrir(MIN);
	let contestar = (_: Clock) => {};
	leerReloj.mockImplementationOnce(() => new Promise((listo) => (contestar = listo)));
	await pasar(MIN + 500);
	expect(leerReloj).toHaveBeenCalledTimes(1);
	dormir(MIN);
	const vieja = servidor;
	servidor = reloj(10 * MIN);
	contestar(vieja);
	await pasar(0);
	expect(ronda.terminado).toBe(false);
	despertar();
	await pasar(1000);
	expect(ronda.terminado).toBe(false);
});

it('si no se puede leer el reloj o la hora, avisa «sin señal» y sigue probando', async () => {
	const ronda = abrir(MIN);
	leerReloj.mockRejectedValue(new Error('sin conexión'));
	await pasar(MIN + 4000);
	expect([ronda.terminado, ronda.sinSenal]).toEqual([false, true]);
	leerReloj.mockImplementation(async () => servidor);
	await pasar(6000);
	expect([ronda.terminado, ronda.sinSenal]).toEqual([true, false]);
	hora.sincronizar.mockResolvedValue(false);
	dormir(MIN);
	despertar();
	await pasar(1000);
	expect([ronda.terminado, ronda.sinSenal]).toEqual([false, true]);
});


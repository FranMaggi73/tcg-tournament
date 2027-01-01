import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HoraServidor } from '../../src/lib/services/hora';

const SERVIDOR = Date.parse('2027-01-10T20:00:00Z');
/** Un celular con la hora corrida, contra un servidor que contesta la hora verdadera. */
function celular(corrida: number) {
	vi.useFakeTimers({ now: SERVIDOR + corrida, toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
	const inicio = performance.now();
	const pedir = vi.fn(async (..._: unknown[]) => new Response(null, { headers: { date: new Date(SERVIDOR + performance.now() - inicio).toUTCString() } }));
	vi.stubGlobal('fetch', pedir);
	return pedir;
}
beforeEach(() => vi.useRealTimers());
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('con la hora adelantada o atrasada da la del servidor', async () => {
	for (const corrida of [0, 7 * 60_000, -3 * 3_600_000]) {
		celular(corrida);
		const hora = new HoraServidor();
		expect(hora.ahora()).toBeNull();
		expect(await hora.sincronizar()).toBe(true);
		vi.advanceTimersByTime(90_000);
		expect(Math.abs(hora.ahora()! - (SERVIDOR + 90_000))).toBeLessThanOrEqual(1000);
		expect(hora.dudosa).toBe(false);
	}
});

it('si cambian la hora del celular, avisa que hay que volver a preguntar', async () => {
	celular(0);
	const hora = new HoraServidor();
	await hora.sincronizar();
	vi.setSystemTime(Date.now() + 600_000);
	expect(hora.dudosa).toBe(true);
	await hora.sincronizar();
	expect(hora.dudosa).toBe(false);
	expect(Math.abs(hora.ahora()! - SERVIDOR)).toBeLessThanOrEqual(1000);
});

it('sin señal no inventa, y varios pedidos juntos son uno solo', async () => {
	const hora = new HoraServidor();
	vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('sin red'); }));
	expect(await hora.sincronizar()).toBe(false);
	expect(hora.ahora()).toBeNull();
	const pedir = celular(0);
	await Promise.all([hora.sincronizar(), hora.sincronizar()]);
	expect(pedir).toHaveBeenCalledTimes(1);
});

/**
 * El celular se bloquea con el pedido en camino y la respuesta, de antes de dormirse, se entrega al despertar.
 * `corre`: si el contador interno sigue andando mientras duerme, que depende del celular.
 */
async function dormirPidiendo(corre: boolean) {
	vi.useFakeTimers({ now: SERVIDOR, toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
	const DORMIDO = 10 * 60_000;
	const pedir = vi.fn(async () => {
		const date = new Date(Date.now()).toUTCString();
		if (pedir.mock.calls.length === 1) corre ? vi.advanceTimersByTime(DORMIDO) : vi.setSystemTime(Date.now() + DORMIDO);
		return new Response(null, { headers: { date } });
	});
	vi.stubGlobal('fetch', pedir);
	const hora = new HoraServidor();
	expect(await hora.sincronizar()).toBe(true);
	return { error: Math.abs(hora.ahora()! - Date.now()), pedidos: pedir.mock.calls.length };
}
it.each([true, false])('si se bloquea justo al pedir la hora, descarta esa respuesta y pide otra (contador que sigue: %s)', async (corre) => {
	const { error, pedidos } = await dormirPidiendo(corre);
	expect(error).toBeLessThanOrEqual(1000);
	expect(pedidos).toBe(2);
});

it('si todas las respuestas llegan tarde, no da ninguna por buena', async () => {
	vi.useFakeTimers({ now: SERVIDOR, toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
	const pedir = vi.fn(async () => {
		const date = new Date(Date.now()).toUTCString();
		vi.advanceTimersByTime(20_000);
		return new Response(null, { headers: { date } });
	});
	vi.stubGlobal('fetch', pedir);
	const hora = new HoraServidor();
	expect(await hora.sincronizar()).toBe(false);
	expect(hora.ahora()).toBeNull();
	expect(pedir).toHaveBeenCalledTimes(3);
});

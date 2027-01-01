import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { cumplido, MAXIMO, MINUTO, mostrar, ordenar, relojDe, restante, sugerido } from '../../src/lib/torneo/reloj';
import type { Clock } from '../../src/lib/types/firebase';

const T = 1_800_000_000_000;
const en = (min: number) => T + min * MINUTO;
const marca = (min: number) => Timestamp.fromMillis(en(min));
const reloj = (extra: Partial<Clock> = {}): Clock => ({ roundId: 'r1', left: 50 * MINUTO, startedAt: marca(0), pausedAt: null, ...extra });
/** Aplica una orden como si el servidor la recibiera en el minuto `min`. */
const dar = (orden: Parameters<typeof ordenar>[0], c: Clock | null, min: number) => ordenar(orden, c, 'r1', en(min), marca(min)) as Clock;

describe('cuánto falta', () => {
	it('baja con el tiempo, se frena en pausa y no pasa de cero', () => {
		expect(restante(reloj(), en(10))).toBe(40 * MINUTO);
		expect(restante(reloj({ pausedAt: marca(10) }), en(300))).toBe(40 * MINUTO);
		expect(restante(reloj(), en(51))).toBe(0);
		expect(restante(reloj(), en(-1))).toBe(50 * MINUTO);
	});
	it('se muestra en minutos y segundos', () => {
		expect([0, 1, 1000, 59_001, 50 * MINUTO, 180 * MINUTO].map(mostrar)).toEqual(['0:00', '0:01', '0:01', '1:00', '50:00', '180:00']);
	});
	it('la duración sugerida es la del reglamento, y 15 a un duelo', () => {
		expect([sugerido('BO3'), sugerido('BO1')]).toEqual([50 * MINUTO, 15 * MINUTO]);
	});
	it('solo cuenta el de la ronda en curso', () => {
		const t = { status: 'playing' as const, currentRoundId: 'r1', clock: reloj() };
		expect(relojDe(t)).toBe(t.clock);
		for (const otro of [{ currentRoundId: 'r2' }, { currentRoundId: '' }, { currentRoundId: undefined }, { status: 'completed' as const }, { clock: undefined }]) expect(relojDe({ ...t, ...otro })).toBeNull();
		expect(relojDe(null)).toBeNull();
	});
});

describe('tiempo cumplido', () => {
	it('solo en marcha y al llegar a cero; sumar tiempo lo deshace', () => {
		expect(cumplido(reloj(), en(49))).toBe(false);
		expect(cumplido(reloj(), en(50))).toBe(true);
		expect(cumplido(reloj({ pausedAt: marca(10) }), en(300))).toBe(false);
		expect(cumplido(reloj({ pausedAt: marca(51) }), en(300))).toBe(false);
		expect(cumplido(dar({ que: 'sumar', ms: 5 * MINUTO }, reloj(), 55), en(56))).toBe(false);
	});
	it('ya cumplido no se puede pausar', () => {
		expect(dar({ que: 'pausar' }, reloj(), 51)).toBeUndefined();
	});
});

describe('órdenes del juez', () => {
	it('pausar y seguir no pierde ni regala tiempo', () => {
		let c = dar({ que: 'arrancar', ms: 50 * MINUTO }, null, 0);
		c = dar({ que: 'pausar' }, c, 10);
		c = dar({ que: 'seguir' }, c, 25);
		expect(restante(c, en(30))).toBe(35 * MINUTO);
	});
	it('suma y resta en marcha y en pausa', () => {
		expect(restante(dar({ que: 'sumar', ms: 5 * MINUTO }, reloj(), 10), en(10))).toBe(45 * MINUTO);
		expect(restante(dar({ que: 'sumar', ms: -MINUTO }, reloj({ pausedAt: marca(10) }), 20), en(20))).toBe(39 * MINUTO);
		expect(restante(dar({ que: 'sumar', ms: -5 * MINUTO }, reloj({ left: 2 * MINUTO }), 0), en(0))).toBe(0);
	});
	it('con el tiempo terminado, lo que se suma cuenta desde ahora', () => {
		const c = dar({ que: 'sumar', ms: 5 * MINUTO }, reloj(), 58);
		expect(restante(c, en(59))).toBe(4 * MINUTO);
	});
	it('el tope de 3 horas es de lo que falta, no del total', () => {
		const largo = { left: MAXIMO };
		for (const c of [reloj(largo), reloj({ ...largo, pausedAt: marca(60) })]) {
			const mas = dar({ que: 'sumar', ms: 5 * MINUTO }, c, 60);
			expect(restante(mas, en(60))).toBe(125 * MINUTO);
			expect(!!mas.pausedAt).toBe(!!c.pausedAt);
			expect(mas.left).toBeLessThanOrEqual(MAXIMO);
		}
		expect(restante(dar({ que: 'sumar', ms: 5 * MINUTO }, reloj(largo), 2), en(2))).toBe(MAXIMO);
	});
	it('un toque repetido no cambia nada', () => {
		expect(dar({ que: 'arrancar', ms: MINUTO }, reloj(), 5)).toBeUndefined();
		expect(dar({ que: 'pausar' }, reloj({ pausedAt: marca(1) }), 5)).toBeUndefined();
		expect(dar({ que: 'seguir' }, reloj(), 5)).toBeUndefined();
		expect(dar({ que: 'reiniciar' }, null, 5)).toBeUndefined();
		expect(dar({ que: 'reiniciar' }, reloj(), 5)).toBeNull();
	});
});

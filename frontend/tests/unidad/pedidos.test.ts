import { describe, expect, it } from 'vitest';
import { abonoEscrito, cartaValida, montoValido, resumir } from '$lib/pedidos/calculos';

const gente = [{ uid: 'org', nombre: 'Org', abono: 0 }, { uid: 'ana', nombre: 'Ana', abono: 50 }, { uid: 'leo', nombre: 'Leo', abono: 0 }];
const cartas = { org: [{ cantidad: 2, precioUnitario: 10 }], ana: [{ cantidad: 3, precioUnitario: 20.5 }, { cantidad: 1, precioUnitario: 1 }], leo: [] };

describe('cuentas del pedido', () => {
	it('divide el envío solo entre quienes tienen cartas y descuenta lo abonado', () => {
		const r = resumir({ estado: 'cerrado', costoEnvio: 30 }, gente, cartas);
		expect(r.map((x) => [x.uid, x.subtotalCartas, x.costoEnvioPropio, x.total, x.restante])).toEqual([
			['org', 20, 15, 35, 35], ['ana', 62.5, 15, 77.5, 27.5], ['leo', 0, 0, 0, 0]
		]);
	});
	it('no cobra envío mientras está abierto', () => {
		expect(resumir({ estado: 'abierto', costoEnvio: 30 }, gente, cartas).every((x) => x.costoEnvioPropio === 0)).toBe(true);
	});
	it('el resto de dividir el envío no deja saldos de menos de un centavo', () => {
		const tres = ['a', 'b', 'c'].map((uid) => ({ uid, nombre: uid, abono: 34.33 }));
		const una = { a: [{ cantidad: 1, precioUnitario: 1 }], b: [{ cantidad: 1, precioUnitario: 1 }], c: [{ cantidad: 1, precioUnitario: 1 }] };
		expect(resumir({ estado: 'cerrado', costoEnvio: 100 }, tres, una).map((x) => x.restante)).toEqual([0, 0, 0]);
	});
	it('guardar el abono sin tocar el campo deja el que estaba, no lo pone en 0', () => {
		expect(abonoEscrito(undefined, 800)).toBe(800);
		expect([abonoEscrito('0', 800), abonoEscrito('12.5', 800)]).toEqual([0, 12.5]);
		expect(['', ' ', '-1', 'abc'].map((t) => abonoEscrito(t, 800))).toEqual([null, null, null, null]);
	});
	it('rechaza cantidades y montos inválidos', () => {
		const c = (cantidad: number, precioUnitario: number) => cartaValida({ cantidad, precioUnitario });
		expect([c(1, 0), c(999, 10.5)]).toEqual([true, true]);
		expect([c(0, 1), c(-1, 1), c(1.5, 1), c(1, -1), c(1, NaN), c(1000, 1)]).toEqual(Array(6).fill(false));
		expect([montoValido(0), montoValido(-1), montoValido(null), montoValido(Infinity)]).toEqual([true, false, false, false]);
	});
});

import { expect, it } from 'vitest';
import { QUIETO, Toques } from '../../src/lib/toques';

const en = (timeStamp: number, clientX = 100, clientY = 100, detail = 1) => ({ timeStamp, clientX, clientY, detail });

it('un toque solo vale, y el segundo de un doble toque no', () => {
	const t = new Toques();
	expect(t.vale('a', en(1000))).toBe(true);
	t.cambio('a', 1005);
	expect(t.vale('a', en(1060))).toBe(false);
});

it('muchos toques seguidos cuentan como uno, aunque sumen más que la espera', () => {
	const t = new Toques();
	const valen = [0, 250, 500, 750, 1000].map((x) => t.vale('a', en(1000 + x)));
	expect(valen).toEqual([true, false, false, false, false]);
	expect(t.vale('a', en(2000 + QUIETO + 1))).toBe(true);
});

it('no vale si la mesa acaba de cambiar sola, ni si el toque fue antes del cambio', () => {
	const t = new Toques();
	t.cambio('a', 1000);
	expect(t.vale('a', en(1100))).toBe(false);
	t.cambio('b', 5000);
	expect(t.vale('b', en(4990))).toBe(false);
});

it('cargar mesas distintas muy rápido vale, salvo que sea el mismo lugar', () => {
	const t = new Toques();
	expect(t.vale('a', en(1000, 100, 100))).toBe(true);
	expect(t.vale('b', en(1150, 100, 148))).toBe(true);
	expect(t.vale('c', en(1250, 102, 150))).toBe(false);
});

it('con teclado, una tecla apretada no repite, y otra mesa no espera', () => {
	const t = new Toques();
	expect(t.vale('a', en(1000, 0, 0, 0))).toBe(true);
	expect(t.vale('a', en(1030, 0, 0, 0))).toBe(false);
	expect(t.vale('b', en(1060, 0, 0, 0))).toBe(true);
});

it('sin resultado cargado, el nombre y el marcador de corrido valen', () => {
	const t = new Toques();
	expect(t.vale('a', en(1000, 100, 100))).toBe(true);
	t.cambio('a', 1010);
	expect(t.vale('a', en(1180, 300, 100), true)).toBe(true);
});

it('pero un rebote en el mismo lugar no, ni corregir de corrido un resultado cargado', () => {
	const t = new Toques();
	for (const [cuando, x] of [[1000, 300], [1130, 305], [1300, 298], [1560, 310]]) expect(t.vale('a', en(cuando, x), true)).toBe(cuando === 1000);
	expect(t.vale('b', en(5000, 100))).toBe(true);
	t.cambio('b', 5005);
	expect(t.vale('b', en(5060, 300), true)).toBe(false);
	expect(t.vale('b', en(5250, 100))).toBe(false);
});

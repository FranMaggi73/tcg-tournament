import { expect, it } from 'vitest';
import { desempate } from '../../src/lib/torneo/desempate';
import { destinoSeguro, leerCodigo } from '../../src/lib/textos';

const fila = (totalScore: number, opponentWinPct: number, opponentOpponentWinPct: number, lostRoundsSquared: number, rank: number) => ({
	totalScore, opponentWinPct, opponentOpponentWinPct, lostRoundsSquared, rank
});

it('dice cuál fue el primer desempate que los separó', () => {
	const base = fila(6, 60, 50, 9, 2);
	expect(desempate(fila(9, 0, 0, 0, 1), base)).toBe(null);
	expect(desempate(fila(6, 66.7, 0, 0, 1), base)).toBe('opponentWinPct');
	expect(desempate(fila(6, 60, 55, 0, 1), base)).toBe('opponentOpponentWinPct');
	expect(desempate(fila(6, 60, 50, 16, 1), base)).toBe('lostRoundsSquared');
	expect(desempate(fila(6, 60, 50, 9, 1), base)).toBe('entre-ellos');
	expect(desempate(fila(6, 60, 50, 9, 2), base)).toBe('iguales');
});

it('saca el código de lo que se pegue', () => {
	for (const texto of ['abcd2345', ' ABCD2345 ', 'https://x.app/unirse/abcd2345', 'Anotate en "Copa": https://x.app/unirse/abcd2345 dale'])
		expect(leerCodigo(texto)).toBe('abcd2345');
	expect(leerCodigo('hola')).toBe('hola');
});

it('después de ingresar solo se vuelve a una página propia', () => {
	expect(destinoSeguro('/unirse/abcd2345')).toBe('/unirse/abcd2345');
	for (const ruta of [null, '', 'https://otro.com', '//otro.com', '/\\otro.com', 'javascript:alert(1)', '/\t/sitio', '/\n/sitio', '/\r/sitio', '\t//sitio', '/\t\\sitio']) expect(destinoSeguro(ruta)).toBe('/');
});

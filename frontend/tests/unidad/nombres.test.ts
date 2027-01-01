import { expect, it } from 'vitest';
import { acortar } from '../../src/lib/nombres';

it('acorta los nombres largos y deja igual los que entran', () => {
	expect(acortar(['El Nico', 'Juan Cruz Santillán de la Fuente', 'Maximiliano Bustamante Rodríguez', 'Lucía Fernández Etchegaray', 'Supercalifragilístico'])).toEqual({
		'El Nico': 'El Nico',
		'Juan Cruz Santillán de la Fuente': 'Juan Cruz Santillán',
		'Maximiliano Bustamante Rodríguez': 'Maximiliano B.',
		'Lucía Fernández Etchegaray': 'Lucía Fernández',
		Supercalifragilístico: 'Supercalifragilístico'
	});
});

it('dos personas parecidas nunca quedan escritas igual', () => {
	const parecidos = ['Lucía Fernández Etchegaray', 'Lucía Fernández', 'Lucía Fernández Echeverría', 'Maximiliano Bustamante Rodríguez', 'Maximiliano Bustos', 'Maximiliano Bustamante Ríos'];
	const cortos = acortar(parecidos);
	expect(new Set(Object.values(cortos)).size).toBe(parecidos.length);
	expect(cortos['Lucía Fernández Etchegaray']).toBe('Lucía Fernández Etchegaray');
	expect(cortos['Maximiliano Bustamante Rodríguez']).toBe('Maximiliano Bustamante Rodríguez');
});

it('los espacios de más no hacen que dos personas se escriban igual', () => {
	const cortos = acortar(['Juan  Cruz Santillán Padre', 'Juan Cruz  Santillán  Hijo', ' Ana   Paz ']);
	expect(cortos).toEqual({ 'Juan  Cruz Santillán Padre': 'Juan Cruz Santillán Padre', 'Juan Cruz  Santillán  Hijo': 'Juan Cruz Santillán Hijo', ' Ana   Paz ': 'Ana Paz' });
});

it('en miles de listas de nombres parecidos, nunca hay dos iguales', () => {
	let s = 11;
	const azar = (n: number) => (s = (s * 16807) % 2147483647) % n;
	const palabras = ['Ana', 'María', 'de', 'la', 'Fernández', 'Fernando', 'Etchegaray', 'Etcheverry', 'E.', 'Maximiliano', 'M'];
	let choques = 0;
	for (let i = 0; i < 5000; i++) {
		const lista = Array.from({ length: 5 }, () => Array.from({ length: 1 + azar(5) }, () => palabras[azar(palabras.length)]).reduce((a, b) => a + ' '.repeat(1 + azar(3)) + b));
		const distintos = new Set(lista.map((n) => n.replace(/\s+/g, ' ')));
		choques += Number(new Set(Object.values(acortar(lista))).size !== distintos.size);
	}
	expect(choques).toBe(0);
});

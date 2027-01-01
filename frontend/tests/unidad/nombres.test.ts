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

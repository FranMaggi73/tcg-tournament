import { afterEach, expect, it, vi } from 'vitest';
import { conLimite } from '../../src/lib/limite';
import { textoFinalizar, textoRonda } from '../../src/lib/textos';

afterEach(() => vi.unstubAllGlobals());

// Lo que pasa de verdad con la tabla está probado en tests/emulador/torneo.test.ts.
it.each([
	['ninguno, sin BYE', 0, 3, false, 'Hay 3 partidas sin resultado, que no suman. La tabla queda como está y no se puede cambiar nada más.'],
	['ninguno, con BYE', 0, 3, true, 'Hay 3 partidas sin resultado, que no suman. Sí suma el BYE, así que la tabla puede cambiar. Después no se puede corregir nada más.'],
	['uno', 1, 2, false, 'Hay 2 partidas sin resultado, que no suman. Sí suma el resultado ya cargado, así que la tabla puede cambiar. Después no se puede corregir nada más.'],
	['algunos, con BYE', 2, 1, true, 'Hay 1 partida sin resultado, que no suma. Sí suman los resultados ya cargados y el BYE, así que la tabla puede cambiar. Después no se puede corregir nada más.'],
	['todos, con BYE', 3, 0, true, 'La tabla queda como está y no se puede cambiar nada más.']
])('al finalizar dice qué pasa con la tabla: %s', (_, cargadas, faltan, bye, texto) => {
	const partida = (status: 'completed' | 'scheduled', player2Id = 'b') => ({ status, player2Id });
	expect(textoFinalizar([...Array.from({ length: cargadas }, () => partida('completed')), ...Array.from({ length: faltan }, () => partida('scheduled')), ...(bye ? [partida('completed', 'BYE')] : [])])).toBe(texto);
});
it('al finalizar sin haber leído las partidas no promete nada de la tabla', () => {
	expect(textoFinalizar(null)).not.toContain('tabla');
});

it('la ronda para WhatsApp lleva las mesas, el BYE y el link', () => {
	vi.stubGlobal('location', { origin: 'https://ejemplo.web.app' });
	const t = { id: 't1', name: 'Copa  Barrio\nNorte', status: 'playing' as const, currentRound: 2, totalRounds: 3 };
	expect(textoRonda(t, [{ uno: 'Juan Cruz Santillán de la Fuente', otro: 'Ana', mesa: 1 }, { uno: 'Leo\n\nMesa 9: X', otro: null, mesa: null }])).toBe(
		'Copa Barrio Norte\nRonda 2 de 3\n\nMesa 1: Juan Cruz Santillán de la Fuente vs. Ana\nRonda libre (BYE): Leo Mesa 9: X\n\nMirala acá: https://ejemplo.web.app/tournaments/t1'
	);
});

it('lo que no contesta avisa, y lo que falla o sale bien pasa igual', async () => {
	await expect(conLimite(new Promise(() => {}), 20, 'sin conexión')).rejects.toThrow('sin conexión');
	await expect(conLimite(Promise.reject(new Error('otro')), 20, 'sin conexión')).rejects.toThrow('otro');
	expect(await conLimite(Promise.resolve(3), 20, 'sin conexión')).toBe(3);
});

it('un nombre con símbolos de formato de WhatsApp se ve como lo escribieron', () => {
	vi.stubGlobal('location', { origin: 'https://ejemplo.web.app' });
	const t = { id: 't_1_', name: '> *Copa* ~Norte~', status: 'playing' as const, currentRound: 1, totalRounds: 3 };
	const texto = textoRonda(t, [
		{ uno: '*Leo*', otro: '_Ana_', mesa: 1 },
		{ uno: '~Beto', otro: 'Ciro~ ```x```', mesa: 2 },
		{ uno: 'leo_99', otro: '- Juan_Cruz_Paz -', mesa: 3 }
	]);
	const [nombres, link] = texto.split('\n\nMirala acá: ');
	// Los que dan formato se cambian por otros iguales a la vista, y queda el resto del nombre.
	expect(nombres).toBe('› ∗Copa∗ ∼Norte∼\nRonda 1 de 3\n\nMesa 1: ∗Leo∗ vs. ＿Ana＿\nMesa 2: ∼Beto vs. Ciro∼ ˋˋˋxˋˋˋ\nMesa 3: leo_99 vs. - Juan_Cruz_Paz -');
	expect(nombres).not.toMatch(/[*~`]|(?<![a-z0-9])_|_(?![a-z0-9])/i);
	expect(link).toBe('https://ejemplo.web.app/tournaments/t_1_');
});

it('finalizar no dice que la tabla queda igual si falta sumar lo que cargaron los jugadores', () => {
	const todas = [{ status: 'completed' as const, player2Id: 'b' }];
	expect(textoFinalizar(todas, true)).toContain('La tabla queda como está');
	expect(textoFinalizar(todas, false)).toContain('la tabla puede cambiar');
	// Con estos datos no se sabe: no promete nada.
	expect(textoFinalizar(todas, null)).toBe('Después no se puede cambiar nada más.');
});

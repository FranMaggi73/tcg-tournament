import { afterEach, expect, it, vi } from 'vitest';
import { conLimite } from '../../src/lib/limite';
import { textoRonda } from '../../src/lib/textos';

afterEach(() => vi.unstubAllGlobals());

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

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

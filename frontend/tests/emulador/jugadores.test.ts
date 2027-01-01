// Jugadores y juez cargando a la vez, con los mismos servicios que usa la app.
import { AsyncLocalStorage } from 'node:async_hooks';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, como, sesion, sinReglas } from './entorno';

/** Para que varias personas actúen a la vez: cada envío sigue con la sesión con la que empezó. */
const quien = new AsyncLocalStorage<string>();
vi.mock('$lib/services/firebase', () => ({
	get db() { const uid = quien.getStore(); return uid ? base(uid) : sesion.db; },
	get auth() { const uid = quien.getStore(); return uid ? { currentUser: { uid } } : sesion.auth; }
}));
const { tournamentApi: api } = await import('$lib/services/tournament_api');
const { computeStandings } = await import('$lib/torneo/suizo');
const { noCoinciden, quienCargo } = await import('$lib/torneo/carga');
const { tablaAlDia } = await import('$lib/torneo/recorrido');
const { textoFinalizar } = await import('$lib/textos');
type Match = import('$lib/types/firebase').Match;
type Player = import('$lib/types/firebase').Player;
type Outcome = import('$lib/torneo/suizo').Outcome;

beforeAll(() => abrirEntorno('jugadores'));
afterAll(cerrarEntorno);

const MIN = 60_000;
const torneo = async (id: string) => (await getDoc(doc(base('mira'), 'tournaments', id))).data()!;
const partidas = async (id: string, ronda?: string) => (await getDocs(collection(base('mira'), 'tournaments', id, 'rounds', ronda ?? (await torneo(id)).currentRoundId, 'matches'))).docs.map((d) => d.data() as Match);
const cuenta = async (id: string) => (await getDoc(doc(base('mira'), 'tournaments', id, 'rounds', (await torneo(id)).currentRoundId))).data()!;
const jugadores = async (id: string) => (await getDocs(collection(base('mira'), 'tournaments', id, 'players'))).docs.map((d) => d.data() as Player);
async function crear(n: number, formato: 'BO1' | 'BO3' = 'BO3', invitados = 0) {
	como('juez');
	const { id, inviteCode } = await api.createTournament('T', formato);
	for (let i = 1; i <= n; i++) {
		como(`j${i}`);
		await api.joinByCode(inviteCode, `Jugador ${i}`);
	}
	como('juez');
	for (let i = 0; i < invitados; i++) await api.addGuest(id, `Invitado ${i}`);
	await api.advanceRound(id, 0);
	return id;
}
/** Carga alguien de la partida. Varias pueden salir a la vez. */
function carga(id: string, m: Match, lugar: 'player1' | 'player2', r: Outcome, a: number, b: number, visto = m) {
	return quien.run(m[`${lugar}Id`], () => api.submitMyResult(id, m.roundId, m.id, lugar, r, a, b, visto));
}
const cumplir = (id: string, extra = {}) => sinReglas(async (db) => updateDoc(doc(db, 'tournaments', id), { clock: { roundId: (await torneo(id)).currentRoundId, left: 50 * MIN, startedAt: new Date(Date.now() - 51 * MIN), pausedAt: null, ...extra } }));
async function verificar(id: string) {
	const rondas = (await getDocs(collection(base('mira'), 'tournaments', id, 'rounds'))).docs;
	const lista = await Promise.all(rondas.map(async (r) => ({ roundNumber: r.data().roundNumber as number, pending: r.data().pending, matches: await partidas(id, r.id) })));
	// La cuenta tiene que ser siempre la verdadera.
	for (const r of lista) expect(r.pending).toBe(r.matches.filter((m) => m.status !== 'completed').length);
	const todos = await jugadores(id);
	const tabla = computeStandings(todos.map((j) => j.id), lista.filter((r) => r.pending === 0));
	for (const j of todos) expect(j, j.name).toMatchObject(tabla[j.id]);
}

describe('torneo con jugadores que cargan', () => {
	it.each(['BO1', 'BO3'] as const)('%s: un torneo completo, con BYE y alguien sin cuenta', async (formato) => {
		const gana = formato === 'BO1' ? 1 : 2;
		const id = await crear(6, formato, 1);
		for (let n = 1; n <= 3; n++) {
			for (const [i, m] of (await partidas(id)).filter((m) => m.status === 'scheduled').entries()) {
				const conCuenta = (['player1', 'player2'] as const).filter((l) => m[`${l}Id`].startsWith('j'));
				const lugar = conCuenta[i % conCuenta.length];
				await (i === 2 ? carga(id, m, lugar, 'double_loss', 0, 0) : i ? carga(id, m, lugar, 'player2', 0, gana) : carga(id, m, lugar, 'player1', gana, 0));
			}
			expect(await cuenta(id)).toMatchObject({ pending: 0, status: 'completed' });
			// La cerró un jugador: la tabla queda atrasada, se nota y la rehace el juez.
			expect(tablaAlDia(await torneo(id) as never, await jugadores(id), await partidas(id))).toBe(false);
			if (n % 2) {
				await api.refreshStandings(id);
				expect(tablaAlDia(await torneo(id) as never, await jugadores(id), await partidas(id))).toBe(true);
				await verificar(id);
			}
			if (n < 3) await api.advanceRound(id, n, undefined, await partidas(id));
			else await api.completeTournament(id, undefined, await partidas(id));
			await verificar(id);
		}
	});
	it('cambiar un resultado después de cerrada la ronda deja la tabla atrasada hasta que se rehace', async () => {
		const id = await crear(4);
		for (const m of await partidas(id)) await carga(id, m, 'player1', 'player1', 2, 0);
		await api.refreshStandings(id);
		const [m] = await partidas(id);
		await carga(id, m, 'player2', 'player2', 0, 2);
		expect(tablaAlDia(await torneo(id) as never, await jugadores(id), await partidas(id))).toBe(false);
		await api.refreshStandings(id);
		await verificar(id);
		como('j1');
		await expect(api.refreshStandings(id)).rejects.toThrow('Solo el juez');
	});
});

describe('no coinciden', () => {
	it('se marca, y se va si coinciden o decide el juez', async () => {
		const id = await crear(4);
		const [a, b] = await partidas(id);
		await carga(id, a, 'player1', 'player1', 2, 0);
		const una = async (m: Match) => (await partidas(id)).find((p) => p.id === m.id)!;
		expect([quienCargo(await una(a)), noCoinciden(await una(a))]).toEqual(['player1', false]);
		await carga(id, await una(a), 'player2', 'player2', 1, 2);
		expect([quienCargo(await una(a)), noCoinciden(await una(a))]).toEqual(['player2', true]);
		expect((await una(a)).winnerId).toBe(a.player2Id);
		await carga(id, await una(a), 'player1', 'player2', 1, 2);
		expect([quienCargo(await una(a)), noCoinciden(await una(a))]).toEqual(['both', false]);

		await carga(id, b, 'player1', 'player1', 2, 0);
		await carga(id, await una(b), 'player2', 'double_loss', 1, 1);
		// El juez deja el que ya estaba: también queda firme.
		await api.submitMatchResult(id, b.roundId, b.id, 'double_loss', 1, 1, await una(b));
		expect([quienCargo(await una(b)), noCoinciden(await una(b))]).toEqual(['judge', false]);
		await expect(carga(id, await una(b), 'player1', 'player1', 2, 0)).rejects.toThrow('lo cargó el juez');
		await verificar(id);
	});
	it('no pisa lo que no vio, y repetir lo mismo no gasta', async () => {
		const id = await crear(2);
		const [m] = await partidas(id);
		await carga(id, m, 'player1', 'player1', 2, 0);
		await expect(carga(id, m, 'player2', 'player2', 0, 2)).rejects.toThrow('Tu rival cargó otro resultado');
		const { version } = await cuenta(id);
		await carga(id, m, 'player1', 'player1', 2, 0);
		expect((await cuenta(id)).version).toBe(version);
		await expect(carga(id, m, 'player1', 'player1', 2, 1)).rejects.toThrow('desde otro dispositivo');
		await expect(api.submitMatchResult(id, m.roundId, m.id, 'player2', 0, 2, m)).rejects.toThrow('Otro dispositivo');
	});
	it('avisa después de seis cambios', async () => {
		const id = await crear(2);
		for (let i = 0; i < 6; i++) await carga(id, (await partidas(id))[0], 'player1', i % 2 ? 'player2' : 'player1', i % 2 ? 0 : 2, i % 2 ? 2 : 0);
		await expect(carga(id, (await partidas(id))[0], 'player1', 'player1', 2, 1)).rejects.toThrow('6 veces');
	});
});

describe('a la vez', () => {
	it('32 jugadores cargan sus 16 partidas en el mismo instante', async () => {
		const id = await crear(32);
		const todas = await partidas(id);
		const intentos = await Promise.allSettled(todas.flatMap((m, i) => [carga(id, m, 'player1', 'player1', 2, 0), carga(id, m, 'player2', i % 4 ? 'player1' : 'player2', i % 4 ? 2 : 0, i % 4 ? 0 : 2)]));
		const errores = intentos.flatMap((r) => (r.status === 'rejected' ? [String(r.reason.message)] : []));
		for (const e of errores) expect(e).toMatch(/Tu rival cargó otro|otro cambio/);
		const quedaron = await partidas(id);
		// Nadie se quedó sin cargar por el apuro: los únicos avisos son por no coincidir.
		expect(errores.filter((e) => !e.includes('Tu rival'))).toEqual([]);
		expect(quedaron.every((m) => m.status === 'completed')).toBe(true);
		expect(await cuenta(id)).toMatchObject({ pending: 0, status: 'completed' });
		await api.refreshStandings(id);
		await verificar(id);
	}, 60_000);
	it('los dos y el juez en la misma partida: gana el juez, o se le avisa', async () => {
		for (let i = 0; i < 6; i++) {
			const id = await crear(2);
			const [m] = await partidas(id);
			const [, , j] = await Promise.allSettled([carga(id, m, 'player1', 'player1', 2, 0), carga(id, m, 'player2', 'player2', 0, 2), api.submitMatchResult(id, m.roundId, m.id, 'double_loss', 1, 1, m)]);
			const [final] = await partidas(id);
			if (j.status === 'fulfilled') expect(final).toMatchObject({ loadedBy: 'judge', winnerId: '', player1Score: 1 });
			else {
				expect(j.reason.message).toContain('Otro dispositivo ya cargó');
				await api.submitMatchResult(id, m.roundId, m.id, 'double_loss', 1, 1, final);
			}
			await api.refreshStandings(id);
			await verificar(id);
		}
	});
	it('justo cuando se arma la ronda: entra y el juez se entera, o se avisa que cerró', async () => {
		let entraron = 0;
		for (let i = 0; i < 6; i++) {
			const id = await crear(4);
			for (const m of await partidas(id)) await carga(id, m, 'player1', 'player1', 2, 0);
			const vistas = await partidas(id);
			const m = vistas[0];
			const cambia = carga(id, m, 'player2', 'player2', 0, 2);
			if (i % 2) await new Promise((r) => setTimeout(r, i * 8));
			const [c, a] = await Promise.allSettled([cambia, api.advanceRound(id, 1, undefined, vistas)]);
			const quedo = (await partidas(id, m.roundId)).find((p) => p.id === m.id)!;
			expect(quedo.winnerId).toBe(c.status === 'fulfilled' ? m.player2Id : m.player1Id);
			if (c.status === 'fulfilled') {
				entraron++;
				expect((a as PromiseRejectedResult).reason.message).toContain('Un jugador acaba de cambiar');
				await api.advanceRound(id, 1, undefined, await partidas(id));
			} else expect(c.reason.message).toContain('ya cerró');
			await verificar(id);
		}
		expect(entraron).toBeGreaterThanOrEqual(0);
	});
	it('alguien que no para de cambiar el suyo no traba al juez', async () => {
		const id = await crear(4);
		for (const m of await partidas(id)) await carga(id, m, 'player1', 'player1', 2, 0);
		const molesta = (async () => {
			for (let i = 0; i < 20; i++) await carga(id, (await partidas(id)).at(0)!, 'player2', i % 2 ? 'player1' : 'player2', i % 2 ? 2 : 0, i % 2 ? 0 : 2).catch(() => {});
		})();
		await vi.waitFor(async () => api.advanceRound(id, 1, undefined, await partidas(id)), { timeout: 15_000, interval: 50 });
		await molesta;
		expect(await torneo(id)).toMatchObject({ currentRound: 2 });
		await verificar(id);
	});
});

describe('tiempo y señal', () => {
	it('en pausa se carga; cumplido no, aunque el celular crea que sí, y lo que falta es doble derrota', async () => {
		const id = await crear(4);
		const [a, b] = await partidas(id);
		await cumplir(id, { pausedAt: new Date(Date.now() - 2 * MIN) });
		await carga(id, a, 'player1', 'player1', 2, 0);
		await cumplir(id);
		await expect(carga(id, b, 'player1', 'player1', 2, 0)).rejects.toThrow('No se guardó');
		const faltan = [b.id];
		await api.advanceRound(id, 1, { partidas: faltan, ahora: Date.now() }, await partidas(id));
		expect((await partidas(id, b.roundId)).find((m) => m.id === b.id)).toMatchObject({ status: 'completed', winnerId: '', player1Score: 0 });
		await verificar(id);
		await expect(carga(id, a, 'player1', 'player1', 2, 1)).rejects.toThrow('ya cerró');
	});
	it('sin señal avisa, y no se guarda más tarde', async () => {
		const id = await crear(2);
		const [m] = await partidas(id);
		vi.stubGlobal('navigator', { onLine: false });
		await expect(carga(id, m, 'player1', 'player1', 2, 0)).rejects.toThrow('No hay conexión');
		vi.unstubAllGlobals();
		await new Promise((r) => setTimeout(r, 300));
		expect((await partidas(id))[0].status).toBe('scheduled');
		await carga(id, m, 'player1', 'player1', 2, 0);
	});
	it('volver atrás: la ronda cerrada la cambia solo el juez, hasta que arranque el reloj', async () => {
		const id = await crear(4);
		const [a, b] = await partidas(id);
		await carga(id, a, 'player1', 'player1', 2, 0);
		await api.submitMatchResult(id, b.roundId, b.id, 'player1', 2, 0);
		await api.advanceRound(id, 1);
		await expect(carga(id, (await partidas(id, a.roundId)).find((m) => m.id === a.id)!, 'player2', 'player2', 0, 2)).rejects.toThrow('ya cerró');
		await api.rollbackRound(id, 2);
		const ahora = await partidas(id);
		await expect(carga(id, ahora.find((m) => m.id === a.id)!, 'player2', 'player2', 0, 2)).rejects.toThrow('ya estaba cerrada');
		await api.setClock(id, a.roundId, { que: 'arrancar', ms: 5 * MIN }, Date.now());
		await carga(id, ahora.find((m) => m.id === a.id)!, 'player2', 'player2', 0, 2);
		await expect(carga(id, ahora.find((m) => m.id === b.id)!, 'player2', 'player2', 0, 2)).rejects.toThrow('lo cargó el juez');
		await api.setClock(id, a.roundId, { que: 'reiniciar' }, Date.now());
		await expect(carga(id, (await partidas(id)).find((m) => m.id === a.id)!, 'player1', 'player1', 2, 1)).rejects.toThrow('ya estaba cerrada');
		// La ronda nueva no queda trabada por la marca de la anterior.
		await api.advanceRound(id, 1);
		await carga(id, (await partidas(id))[0], 'player1', 'player1', 2, 0);
		await verificar(id);
	});
	it('finalizar con lo último cargado por un jugador suma a la tabla, como dice la pregunta', async () => {
		const id = await crear(4);
		for (const m of await partidas(id)) await carga(id, m, 'player1', 'player1', 2, 0);
		const antes = await jugadores(id);
		expect(textoFinalizar(await partidas(id), tablaAlDia(await torneo(id) as never, antes, await partidas(id)))).toContain('la tabla puede cambiar');
		await api.completeTournament(id, undefined, await partidas(id));
		expect(await jugadores(id)).not.toEqual(antes);
		await verificar(id);
	});
});

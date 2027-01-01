import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { collection, collectionGroup, disableNetwork, doc, enableNetwork, getDoc, getDocs, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, como, comoNuevo, email, sesion, sinReglas } from './entorno';

/** Algo que pasa justo antes de la próxima lectura de una lista, para probar dos dispositivos a la vez sin depender de la suerte. */
let enElMedio: (() => Promise<unknown>) | null = null;
vi.mock('firebase/firestore', async (original) => {
	const real = await original<typeof import('firebase/firestore')>();
	const getDocsFromServer = async (q: Parameters<typeof real.getDocsFromServer>[0]) => {
		const hacer = enElMedio;
		enElMedio = null;
		await hacer?.();
		return real.getDocsFromServer(q);
	};
	return { ...real, getDocsFromServer };
});
vi.mock('$lib/services/firebase', () => ({ get db() { return sesion.db; }, get auth() { return sesion.auth; } }));
const { tournamentApi } = await import('$lib/services/tournament_api');
const { findRound, followMatches, getMyTournaments, getPlayers, leerReloj, subscribeToEmails, subscribeToPlayers, subscribeToTournament } = await import('$lib/services/tournament');
const { computeStandings } = await import('$lib/torneo/suizo');
const { relojDe, restante } = await import('$lib/torneo/reloj');
type Match = import('$lib/types/firebase').Match;
type Player = import('$lib/types/firebase').Player;
type Tournament = import('$lib/types/firebase').Tournament;

beforeAll(() => abrirEntorno('torneo'));
afterAll(cerrarEntorno);

const leerTorneo = async (id: string) => (await getDoc(doc(base('juez'), 'tournaments', id))).data() as Tournament;
async function leerRondas(id: string) {
	const rondas = (await getDocs(collection(base('juez'), 'tournaments', id, 'rounds'))).docs;
	const lista = await Promise.all(rondas.map(async (r) => ({
		id: r.id, n: r.data().roundNumber as number, pending: r.data().pending as number,
		partidas: (await getDocs(collection(r.ref, 'matches'))).docs.map((m) => m.data() as Match)
	})));
	return lista.sort((a, b) => a.n - b.n);
}
const leerJugadores = async (id: string) => (await getDocs(collection(base('juez'), 'tournaments', id, 'players'))).docs.map((d) => d.data() as Player);
/** La tabla guardada tiene que ser siempre la que sale de las partidas de rondas completas. */
async function verificarTabla(id: string) {
	const [rondas, jugadores] = await Promise.all([leerRondas(id), leerJugadores(id)]);
	const partidas = rondas.filter((r) => r.partidas.every((m) => m.status === 'completed')).map((r) => ({ roundNumber: r.n, matches: r.partidas }));
	const esperada = computeStandings(jugadores.map((j) => j.id), partidas);
	for (const j of jugadores) expect(j, j.name).toMatchObject(esperada[j.id]);
}
async function crear(jugadores: number, formato: 'BO1' | 'BO3' = 'BO3') {
	como('juez');
	const { id, inviteCode } = await tournamentApi.createTournament('Torneo de prueba', formato);
	for (let i = 1; i <= jugadores; i++) {
		como(`j${i}`);
		await tournamentApi.joinByCode(inviteCode, `Jugador ${i}`);
	}
	como('juez');
	return { id, inviteCode };
}
type Resultado = [import('$lib/torneo/suizo').Outcome, number, number];
async function jugarRonda(id: string, resultado: (i: number) => Resultado = (i) => ([['player1', 2, 0], ['player1', 2, 1], ['double_loss', 1, 1], ['player2', 0, 2]] as Resultado[])[i % 4]) {
	const ronda = (await leerRondas(id)).at(-1)!;
	const pendientes = ronda.partidas.filter((m) => m.status === 'scheduled');
	for (const [i, m] of pendientes.entries()) await tournamentApi.submitMatchResult(id, ronda.id, m.id, ...resultado(i));
}

describe('recorrido completo', () => {
	it('7 jugadores: inscribir, jugar, corregir, volver atrás, finalizar y borrar', async () => {
		const { id, inviteCode } = await crear(6);
		await tournamentApi.addGuest(id, 'Sin Cuenta');
		como('j1');
		await expect(tournamentApi.joinByCode(inviteCode.toUpperCase(), 'Otra vez')).rejects.toThrow('Ya estás en este torneo');
		await expect(tournamentApi.joinByCode('zzzzzzzz', 'X')).rejects.toThrow('El código no existe');
		como('juez');

		await tournamentApi.advanceRound(id, 0);
		expect(await leerTorneo(id)).toMatchObject({ status: 'playing', currentRound: 1, totalRounds: 3 });
		let rondas = await leerRondas(id);
		expect(rondas[0].partidas).toHaveLength(4);
		expect(rondas[0].partidas.filter((m) => m.player2Id === 'BYE')).toHaveLength(1);
		como('j9');
		await expect(tournamentApi.joinByCode(inviteCode, 'Tarde')).rejects.toThrow('ya cerró');
		// Con la pantalla abierta desde antes de que cerrara.
		const vieja = { tournamentId: id, code: inviteCode, name: '', open: true, ended: false, alreadyIn: false };
		await expect(tournamentApi.enroll(vieja, 'Tarde')).rejects.toMatchObject({ message: 'La inscripción de este torneo ya cerró.', torneo: { open: false, ended: false } });
		como('juez');
		await expect(tournamentApi.advanceRound(id, 1)).rejects.toThrow('Faltan resultados');

		await jugarRonda(id);
		await verificarTabla(id);
		const conBye = rondas[0].partidas.find((m) => m.player2Id === 'BYE')!.player1Id;
		expect((await leerJugadores(id)).find((j) => j.id === conBye)).toMatchObject({ totalScore: 3, wins: 1, hadBye: true });

		// Corregir: se reemplaza, no se suma.
		const primera = rondas[0].partidas.find((m) => m.player2Id !== 'BYE')!;
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player1', 2, 0);
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player2', 0, 2);
		let jugadores = await leerJugadores(id);
		expect(jugadores.find((j) => j.id === primera.player1Id)).toMatchObject({ totalScore: 0, wins: 0, losses: 1 });
		expect(jugadores.find((j) => j.id === primera.player2Id)).toMatchObject({ totalScore: 3, wins: 1, losses: 0 });
		await verificarTabla(id);

		// De victoria a doble derrota y al revés: nadie conserva puntos de antes.
		const fichas = async () => { const t = await leerJugadores(id); return [primera.player1Id, primera.player2Id].map((p) => t.find((j) => j.id === p)!); };
		for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
			await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'double_loss', a, b);
			for (const j of await fichas()) expect(j).toMatchObject({ totalScore: 0, wins: 0, losses: 1, lostRoundsSquared: 1 });
			await verificarTabla(id);
		}
		await expect(tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'double_loss', 2, 1)).rejects.toThrow('no vale');
		await expect(tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player1', 1, 0)).rejects.toThrow('no vale');
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player2', 1, 2);
		expect((await fichas()).map((j) => j.totalScore)).toEqual([0, 3]);
		await verificarTabla(id);

		// Dos dispositivos: no se pisa lo que cargó el otro si acá todavía no se veía.
		const vista = (await leerRondas(id))[0].partidas.find((m) => m.id === primera.id)!;
		await expect(tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player1', 2, 0, primera)).rejects.toThrow('Otro dispositivo');
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player2', 1, 2, primera);
		expect((await leerRondas(id))[0].partidas.find((m) => m.id === primera.id)).toEqual(vista);
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player2', 0, 2, vista);
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player2', 1, 2);

		const tablaRonda1 = (await leerJugadores(id)).sort((a, b) => a.id.localeCompare(b.id));
		await tournamentApi.advanceRound(id, 1);
		await jugarRonda(id);
		await verificarTabla(id);

		// Volver atrás deja la tabla exactamente como estaba, también el BYE.
		await tournamentApi.rollbackRound(id, 2);
		expect((await leerJugadores(id)).sort((a, b) => a.id.localeCompare(b.id))).toEqual(tablaRonda1);
		expect(await leerTorneo(id)).toMatchObject({ status: 'playing', currentRound: 1, currentRoundId: rondas[0].id });
		expect(await sinReglas(async (db) => (await getDocs(collectionGroup(db, 'matches'))).size)).toBe(4);

		await tournamentApi.advanceRound(id, 1);
		await jugarRonda(id);
		await tournamentApi.setPlayerStatus(id, 'j3', 'dropped');
		await tournamentApi.advanceRound(id, 2);
		rondas = await leerRondas(id);
		expect(rondas[2].partidas.flatMap((m) => [m.player1Id, m.player2Id])).not.toContain('j3');
		expect(rondas[2].partidas).toHaveLength(3);
		await jugarRonda(id);
		// Corregir una ronda anterior recalcula la tabla y no cambia los cruces.
		await tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player1', 2, 1);
		await verificarTabla(id);
		const cruces = rondas.flatMap((r) => r.partidas).map((m) => [m.player1Id, m.player2Id].sort().join('|'));
		expect(new Set(cruces).size).toBe(cruces.length);

		await tournamentApi.completeTournament(id);
		await verificarTabla(id);
		await expect(tournamentApi.advanceRound(id, 3)).rejects.toThrow('ya finalizó');
		await expect(tournamentApi.submitMatchResult(id, rondas[0].id, primera.id, 'player2', 0, 2)).rejects.toThrow('no está en curso');
		await expect(tournamentApi.rollbackRound(id, 3)).rejects.toThrow('ya finalizó');

		como('j1');
		expect((await getMyTournaments('j1')).map((t) => t.tournament.id)).toEqual([id]);
		await expect(tournamentApi.deleteTournament(id)).rejects.toThrow('Solo el juez');
		como('juez');
		await tournamentApi.deleteTournament(id);
		const restos = await sinReglas(async (db) => Promise.all(['players', 'registrations', 'rounds', 'matches', 'tournament_codes', 'tournaments'].map(async (c) => (await getDocs(collectionGroup(db, c))).size)));
		expect(restos).toEqual([0, 0, 0, 0, 0, 0]);
	});

	it('desde la ronda 1 se vuelve a la inscripción, y el mismo código sirve', async () => {
		const { id, inviteCode } = await crear(3, 'BO1');
		await tournamentApi.advanceRound(id, 0);
		await jugarRonda(id, () => ['player1', 1, 0]);
		await tournamentApi.rollbackRound(id, 1);
		expect(await leerTorneo(id)).toMatchObject({ status: 'registration', currentRound: 0, totalRounds: 0, currentRoundId: '' });
		expect((await leerJugadores(id)).every((j) => j.totalScore === 0 && !j.hadBye)).toBe(true);
		como('j4');
		await tournamentApi.joinByCode(inviteCode, 'Cuarto');
		como('juez');
		await tournamentApi.removeParticipant(id, 'j4');
		expect(await leerJugadores(id)).toHaveLength(3);
		await tournamentApi.updateTournament(id, { name: 'Otro nombre', format: 'BO3' });
		expect(await leerTorneo(id)).toMatchObject({ name: 'Otro nombre', format: 'BO3' });
	});
});

describe('dos pestañas a la vez', () => {
	it('16 resultados guardados en el mismo instante entran todos', async () => {
		const { id } = await crear(32);
		await tournamentApi.advanceRound(id, 0);
		const [ronda] = await leerRondas(id);
		const intentos = await Promise.allSettled(ronda.partidas.map((m) => tournamentApi.submitMatchResult(id, ronda.id, m.id, 'player1', 2, 0)));
		expect(intentos.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
		expect((await leerRondas(id))[0].pending).toBe(0);
		await verificarTabla(id);
	}, 60_000);
	it('avanzar dos veces genera una sola ronda', async () => {
		const { id } = await crear(8);
		const intentos = await Promise.allSettled([1, 2, 3].map(() => tournamentApi.advanceRound(id, 0)));
		expect(intentos.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const rondas = await leerRondas(id);
		expect(rondas).toHaveLength(1);
		expect(rondas[0].partidas).toHaveLength(4);
		expect(await leerTorneo(id)).toMatchObject({ currentRound: 1 });
	});
	it('guardar todos los resultados juntos no pierde ninguno', async () => {
		const { id } = await crear(8);
		await tournamentApi.advanceRound(id, 0);
		const [ronda] = await leerRondas(id);
		// Una partida se manda dos veces, como en un doble clic.
		await Promise.all([...ronda.partidas, ronda.partidas[0]].map((m) => tournamentApi.submitMatchResult(id, ronda.id, m.id, 'player1', 2, 1)));
		expect((await leerRondas(id))[0].pending).toBe(0);
		expect((await leerJugadores(id)).map((j) => j.totalScore).sort()).toEqual([0, 0, 0, 0, 3, 3, 3, 3]);
		await verificarTabla(id);
	});
});

describe('partidas en pantalla', () => {
	it('se corrige una ronda pasada sin tocar la actual, y la tabla cambia en el momento', async () => {
		const { id } = await crear(6);
		await tournamentApi.advanceRound(id, 0);
		await jugarRonda(id);
		await tournamentApi.advanceRound(id, 1);
		const [, actual] = await leerRondas(id);

		const vistas: Match[][] = [];
		const elegida = followMatches(id, (m) => vistas.push(m));
		await elegida.follow(async () => (await findRound(id, 1))!.id);
		await vi.waitFor(() => expect(vistas).toHaveLength(1));
		const ganada = vistas[0].find((m) => m.player2Id !== 'BYE' && m.winnerId === m.player1Id)!;
		await tournamentApi.submitMatchResult(id, ganada.roundId, ganada.id, 'player2', 0, 2);
		await vi.waitFor(() => expect(vistas.at(-1)!.find((m) => m.id === ganada.id)).toMatchObject({ winnerId: ganada.player2Id }));
		elegida.stop();

		const porId = Object.fromEntries((await leerJugadores(id)).map((j) => [j.id, j.totalScore]));
		expect([porId[ganada.player1Id], porId[ganada.player2Id]]).toEqual([0, 3]);
		await verificarTabla(id);
		expect((await leerRondas(id))[1]).toEqual(actual);
		expect(await leerTorneo(id)).toMatchObject({ status: 'playing', currentRound: 2, currentRoundId: actual.id });
	});
	it('sin conexión, lo que no está guardado en el celular no se toma por respuesta', async () => {
		const { id, inviteCode } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		const [ronda] = await leerRondas(id);

		// Un celular que solo tiene guardada la ficha propia, como después de leer el inicio.
		const db = comoNuevo('j1');
		const soltar: (() => void)[] = [];
		await new Promise<void>((listo) => soltar.push(onSnapshot(doc(db, 'tournaments', id, 'players', 'j1'), (d) => d.exists() && listo())));
		await disableNetwork(db);

		const torneos: (Tournament | null)[] = [], jugadores: Player[][] = [], partidas: Match[][] = [];
		const seguidor = followMatches(id, (m) => partidas.push(m));
		soltar.push(subscribeToTournament(id, (t) => torneos.push(t)), subscribeToPlayers(id, (p) => jugadores.push(p)), seguidor.stop);
		await seguidor.follow(async () => ronda.id);
		await new Promise((r) => setTimeout(r, 300));
		expect([torneos, jugadores, partidas]).toEqual([[], [], []]);
		await expect(getPlayers(id)).rejects.toThrow('Sin conexión');
		await expect(findRound(id, 1)).rejects.toThrow('Sin conexión');
		await expect(tournamentApi.joinByCode(inviteCode, 'Uno')).rejects.toThrow('No hay conexión');

		// Al volver la señal llega todo solo.
		await enableNetwork(db);
		await vi.waitFor(() => expect([torneos.at(-1)?.id, jugadores.at(-1)?.length, partidas.at(-1)?.length]).toEqual([id, 4, 2]), 15_000);
		expect([jugadores, partidas].every((v) => v.length === 1)).toBe(true);

		// Y lo que ya se vio se puede volver a ver sin señal.
		await disableNetwork(db);
		const guardados: Player[][] = [];
		soltar.push(subscribeToPlayers(id, (p) => guardados.push(p)));
		await vi.waitFor(() => expect(guardados.at(-1)).toHaveLength(4));
		await enableNetwork(db);
		soltar.forEach((s) => s());
	});
	it('un torneo vacío de verdad se ve vacío, aunque antes no hubiera señal', async () => {
		como('juez');
		const { id } = await tournamentApi.createTournament('Vacío', 'BO3');
		const db = comoNuevo('juez');
		await disableNetwork(db);
		const jugadores: Player[][] = [], emails: Record<string, string>[] = [], borrado: (Tournament | null)[] = [];
		const soltar = [
			subscribeToPlayers(id, (p) => jugadores.push(p)),
			subscribeToEmails(id, (e) => emails.push(e)),
			subscribeToTournament('no-existe', (t) => borrado.push(t))
		];
		await expect(getMyTournaments('juez')).rejects.toThrow('Sin conexión');
		await expect(tournamentApi.ensureInviteCode({ id } as Tournament)).rejects.toThrow('No hay conexión');
		expect([jugadores, emails, borrado]).toEqual([[], [], []]);
		await enableNetwork(db);
		await vi.waitFor(() => expect([jugadores, emails, borrado]).toEqual([[[]], [{}], [null]]), 15_000);

		await tournamentApi.addGuest(id, 'Invitado');
		await vi.waitFor(() => expect(jugadores.at(-1)).toHaveLength(1));
		soltar.forEach((s) => s());
	});
	it('salir de la página o cambiar de ronda mientras se busca el id no deja nada abierto', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		const [ronda] = await leerRondas(id);
		const vistas: Match[][] = [];
		const seguidor = followMatches(id, (m) => vistas.push(m));
		const buscando = () => { let listo!: (id: string) => void; return { id: new Promise<string>((r) => { listo = r; }), listo }; };

		const lenta = buscando();
		const saliendo = seguidor.follow(() => lenta.id);
		seguidor.stop();
		lenta.listo(ronda.id);
		await saliendo;
		await tournamentApi.submitMatchResult(id, ronda.id, ronda.partidas[0].id, 'player1', 2, 0);
		await new Promise((r) => setTimeout(r, 300));
		expect(vistas).toEqual([]);

		// Elegir otra ronda antes de que llegue la primera: vale solo la última.
		const vieja = buscando();
		const primera = seguidor.follow(() => vieja.id);
		await seguidor.follow(async () => ronda.id);
		vieja.listo('otra-ronda');
		await primera;
		await vi.waitFor(() => expect(vistas.at(-1)).toHaveLength(2));
		expect(vistas.every((v) => v.length === 2)).toBe(true);
		seguidor.stop();
	});
});

describe('reloj de la ronda', () => {
	const MIN = 60_000;
	const falta = async (id: string) => {
		const c = relojDe(await leerTorneo(id));
		return c && Math.round(restante(c, Date.now()) / MIN);
	};
	const dar = async (id: string, orden: import('$lib/torneo/reloj').OrdenReloj) => tournamentApi.setClock(id, (await leerTorneo(id)).currentRoundId!, orden, Date.now());

	it('arranca, pausa, sigue y suma; se va al cambiar de ronda, volver atrás y finalizar', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		expect(await falta(id)).toBeNull();
		await dar(id, { que: 'arrancar', ms: 50 * MIN });
		await dar(id, { que: 'pausar' });
		await dar(id, { que: 'sumar', ms: 5 * MIN });
		expect(await falta(id)).toBe(55);
		await dar(id, { que: 'seguir' });
		await dar(id, { que: 'sumar', ms: -MIN });
		expect(await falta(id)).toBe(54);
		await dar(id, { que: 'reiniciar' });
		expect((await leerTorneo(id)).clock).toBeUndefined();

		// Mientras corre se cargan resultados como siempre.
		await dar(id, { que: 'arrancar', ms: 50 * MIN });
		const primera = (await leerTorneo(id)).currentRoundId!;
		await jugarRonda(id);
		await tournamentApi.advanceRound(id, 1);
		expect((await leerTorneo(id)).clock).toBeUndefined();
		await expect(tournamentApi.setClock(id, primera, { que: 'arrancar', ms: MIN }, Date.now())).rejects.toThrow('La ronda ya había cambiado');

		await dar(id, { que: 'arrancar', ms: 50 * MIN });
		await tournamentApi.rollbackRound(id, 2);
		expect(await leerTorneo(id)).toMatchObject({ currentRound: 1 });
		expect((await leerTorneo(id)).clock).toBeUndefined();

		await dar(id, { que: 'arrancar', ms: 50 * MIN });
		como('j1');
		await expect(dar(id, { que: 'pausar' })).rejects.toThrow('Solo el juez');
		como('juez');
		await tournamentApi.completeTournament(id);
		expect((await leerTorneo(id)).clock).toBeUndefined();
		await expect(dar(id, { que: 'arrancar', ms: MIN })).rejects.toThrow('La ronda ya había cambiado');
		await verificarTabla(id);
		await tournamentApi.deleteTournament(id);
	});

	it('cerca del tope de 3 horas, sumar suma, en marcha y en pausa', async () => {
		const { id } = await crear(2);
		await tournamentApi.advanceRound(id, 0);
		await dar(id, { que: 'arrancar', ms: 180 * MIN });
		// Ya pasó una hora.
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', id), { 'clock.startedAt': new Date(Date.now() - 60 * MIN) }));
		await dar(id, { que: 'sumar', ms: 5 * MIN });
		expect(await falta(id)).toBe(125);
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', id), { 'clock.left': 180 * MIN, 'clock.startedAt': new Date(Date.now() - 60 * MIN) }));
		await dar(id, { que: 'pausar' });
		await dar(id, { que: 'sumar', ms: 5 * MIN });
		expect(await falta(id)).toBe(125);
		expect((await leerTorneo(id)).clock!.pausedAt).not.toBeNull();
	});

	it('dos toques al mismo tiempo lo arrancan una sola vez', async () => {
		const { id } = await crear(2);
		await tournamentApi.advanceRound(id, 0);
		await Promise.all([dar(id, { que: 'arrancar', ms: 50 * MIN }), dar(id, { que: 'arrancar', ms: 20 * MIN })]);
		const c = (await leerTorneo(id)).clock!;
		await dar(id, { que: 'arrancar', ms: 20 * MIN });
		expect((await leerTorneo(id)).clock).toEqual(c);
	});
});

describe('finalizar sin el tiempo cumplido: lo que dice la pregunta', () => {
	// La pregunta está en `textoFinalizar`: si esto cambia, hay que cambiar el texto.
	it.each([
		[6, 'ninguno', false],
		[7, 'ninguno', true],
		[6, 'algunos', true],
		[7, 'algunos', true],
		[6, 'todos', false],
		[7, 'todos', false]
	] as const)('%i jugadores con %s de los resultados: la tabla cambia = %s', async (n, cuantos, cambia) => {
		const { id } = await crear(n);
		await tournamentApi.advanceRound(id, 0);
		await jugarRonda(id);
		await tournamentApi.advanceRound(id, 1);
		const ronda = (await leerRondas(id))[1];
		const jugar = ronda.partidas.filter((m) => m.status === 'scheduled').slice(0, { ninguno: 0, algunos: 1, todos: 3 }[cuantos]);
		for (const m of jugar) await tournamentApi.submitMatchResult(id, ronda.id, m.id, 'player1', 2, 0);
		const antes = await leerJugadores(id);
		const partidas = await leerRondas(id);
		await tournamentApi.completeTournament(id);
		const despues = await leerJugadores(id);
		if (cambia) expect(despues).not.toEqual(antes);
		else expect(despues).toEqual(antes);
		// Suman las cargadas y el BYE; las que faltan quedan sin resultado.
		const ganadas = partidas.flatMap((r) => r.partidas).filter((m) => m.status === 'completed').map((m) => m.winnerId);
		for (const j of despues) expect(j.totalScore, j.name).toBe(3 * ganadas.filter((g) => g === j.id).length);
		expect(await leerRondas(id)).toEqual(partidas);
	});
});

describe('tiempo cumplido: doble derrota', () => {
	const MIN = 60_000;
	/** Arranca el reloj de la ronda en curso y lo deja en cero hace un minuto, sin esperar. */
	async function cumplir(id: string) {
		const t = await leerTorneo(id);
		if (!relojDe(t)) await tournamentApi.setClock(id, t.currentRoundId!, { que: 'arrancar', ms: 50 * MIN }, Date.now());
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', id), { 'clock.left': 50 * MIN, 'clock.startedAt': new Date(Date.now() - 51 * MIN), 'clock.pausedAt': null }));
	}
	const pendientes = async (id: string) => (await leerRondas(id)).at(-1)!.partidas.filter((m) => m.status === 'scheduled');
	const cierre = async (id: string) => ({ partidas: (await pendientes(id)).map((m) => m.id), ahora: Date.now() });
	const resultado = (m: Match) => [m.status, m.player1Score, m.player2Score, m.winnerId];
	const DOBLE = ['completed', 0, 0, ''];

	it.each(['BO1', 'BO3'] as const)('%s con BYE: se guardan juntas al avanzar, la cargada queda y la tabla es la de una doble derrota a mano', async (formato) => {
		const { id } = await crear(7, formato);
		await tournamentApi.advanceRound(id, 0);
		const [primera] = await pendientes(id);
		const ronda = (await leerRondas(id))[0];
		await tournamentApi.submitMatchResult(id, ronda.id, primera.id, 'player1', formato === 'BO1' ? 1 : 2, 0);
		await cumplir(id);
		// Mirar no guarda nada.
		expect(await pendientes(id)).toHaveLength(2);
		await expect(tournamentApi.advanceRound(id, 1)).rejects.toThrow('Faltan resultados');
		const c = await cierre(id);
		await tournamentApi.advanceRound(id, 1, c);
		const [r1, r2] = await leerRondas(id);
		expect(await leerTorneo(id)).toMatchObject({ currentRound: 2, currentRoundId: r2.id });
		expect((await leerTorneo(id)).clock).toBeUndefined();
		expect(r1.pending).toBe(0);
		expect(resultado(r1.partidas.find((m) => m.id === primera.id)!)).toEqual(['completed', formato === 'BO1' ? 1 : 2, 0, primera.player1Id]);
		for (const m of r1.partidas.filter((m) => c.partidas.includes(m.id))) expect(resultado(m)).toEqual(DOBLE);
		const bye = r1.partidas.find((m) => m.player2Id === 'BYE')!;
		expect(bye.winnerId).toBe(bye.player1Id);
		await verificarTabla(id);
		expect((await leerJugadores(id)).filter((j) => j.totalScore === 3)).toHaveLength(2);

		// Guardada, se corrige como cualquiera.
		const cambiar = r1.partidas.find((m) => m.id === c.partidas[0])!;
		await tournamentApi.submitMatchResult(id, r1.id, cambiar.id, 'player2', 0, formato === 'BO1' ? 1 : 2);
		await verificarTabla(id);
		expect((await leerJugadores(id)).find((j) => j.id === cambiar.player2Id)!.totalScore).toBe(3);
	});

	it('la tabla sale idéntica a la de cargar las dobles derrotas a mano', async () => {
		const { id } = await crear(6);
		await tournamentApi.advanceRound(id, 0);
		const ronda = (await leerRondas(id))[0];
		await tournamentApi.submitMatchResult(id, ronda.id, ronda.partidas[0].id, 'player1', 2, 1);
		const faltan = await pendientes(id);
		await cumplir(id);
		await tournamentApi.advanceRound(id, 1, await cierre(id));
		const porTiempo = await leerJugadores(id);
		await tournamentApi.rollbackRound(id, 2);
		for (const m of faltan) await tournamentApi.submitMatchResult(id, ronda.id, m.id, 'double_loss', 0, 0);
		expect(await leerJugadores(id)).toEqual(porTiempo);
	});

	it('todas sin resultado, y finalizar en la última ronda', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		await cumplir(id);
		await tournamentApi.advanceRound(id, 1, await cierre(id));
		expect((await leerRondas(id))[0].partidas.map(resultado)).toEqual([DOBLE, DOBLE]);
		await cumplir(id);
		await tournamentApi.completeTournament(id, await cierre(id));
		expect(await leerTorneo(id)).toMatchObject({ status: 'completed' });
		expect((await leerRondas(id))[1]).toMatchObject({ pending: 0 });
		expect((await leerRondas(id))[1].partidas.map(resultado)).toEqual([DOBLE, DOBLE]);
		for (const j of await leerJugadores(id)) expect(j).toMatchObject({ totalScore: 0, losses: 2 });
		await verificarTabla(id);
	});

	it('ninguna sin resultado: avanza como siempre', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		await jugarRonda(id);
		const antes = (await leerRondas(id))[0].partidas;
		await cumplir(id);
		await tournamentApi.advanceRound(id, 1, { partidas: [], ahora: Date.now() });
		expect((await leerRondas(id))[0].partidas).toEqual(antes);
		await verificarTabla(id);
	});

	it('si otro dispositivo cargó un resultado en el medio, gana ese', async () => {
		const { id } = await crear(6);
		await tournamentApi.advanceRound(id, 0);
		await cumplir(id);
		const c = await cierre(id);
		const ronda = (await leerRondas(id))[0];
		const m = ronda.partidas.find((p) => p.id === c.partidas[1])!;
		await tournamentApi.submitMatchResult(id, ronda.id, m.id, 'player2', 1, 2);
		await tournamentApi.advanceRound(id, 1, c);
		const [r1] = await leerRondas(id);
		expect(resultado(r1.partidas.find((p) => p.id === m.id)!)).toEqual(['completed', 1, 2, m.player2Id]);
		expect(r1.partidas.filter((p) => resultado(p).join() === DOBLE.join())).toHaveLength(2);
		await verificarTabla(id);
	});

	it('dos sesiones en el mismo instante: o gana el resultado, o avisa; nunca queda a medias', async () => {
		for (let vuelta = 0; vuelta < 4; vuelta++) {
			const { id } = await crear(6);
			await tournamentApi.advanceRound(id, 0);
			await cumplir(id);
			const c = await cierre(id);
			const ronda = (await leerRondas(id))[0];
			const m = ronda.partidas.find((p) => p.id === c.partidas[0])!;
			const [avance, carga] = await Promise.allSettled([tournamentApi.advanceRound(id, 1, c), tournamentApi.submitMatchResult(id, ronda.id, m.id, 'player1', 2, 0, m), tournamentApi.advanceRound(id, 1, c)]);
			const rondas = await leerRondas(id);
			expect(rondas).toHaveLength(2);
			expect(rondas[0]).toMatchObject({ pending: 0 });
			expect(rondas[0].partidas.every((p) => p.status === 'completed')).toBe(true);
			const quedo = resultado(rondas[0].partidas.find((p) => p.id === m.id)!);
			expect(quedo).toEqual(carga.status === 'fulfilled' ? ['completed', 2, 0, m.player1Id] : DOBLE);
			if (carga.status === 'rejected') expect(carga.reason.message).toContain('Otro dispositivo ya cargó');
			if (avance.status === 'rejected') expect(avance.reason.message).toContain('ya había avanzado');
			await verificarTabla(id);
		}
	});

	it('sin reloj, en pausa, con minutos de más o con otra partida, no guarda nada', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		const c = await cierre(id);
		const igual = async () => {
			expect(await leerTorneo(id)).toMatchObject({ status: 'playing', currentRound: 1 });
			expect(await pendientes(id)).toHaveLength(2);
			expect(await leerRondas(id)).toHaveLength(1);
		};
		const falla = async (con = c) => {
			await expect(tournamentApi.advanceRound(id, 1, con)).rejects.toThrow('mientras confirmabas');
			await expect(tournamentApi.completeTournament(id, con)).rejects.toThrow('mientras confirmabas');
			await igual();
		};
		await falla();
		await cumplir(id);
		// Solo las que se confirmaron.
		await falla({ ...c, partidas: c.partidas.slice(1) });
		const ronda = (await leerTorneo(id)).currentRoundId!;
		await tournamentApi.setClock(id, ronda, { que: 'sumar', ms: 5 * MIN }, Date.now());
		await falla();
		await tournamentApi.setClock(id, ronda, { que: 'pausar' }, Date.now());
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', id), { 'clock.startedAt': new Date(Date.now() - 90 * MIN) }));
		await falla();
		await tournamentApi.setClock(id, ronda, { que: 'reiniciar' }, Date.now());
		await falla();
		// La app cree que ya se cumplió, pero el servidor sabe que no.
		await tournamentApi.setClock(id, ronda, { que: 'arrancar', ms: 50 * MIN }, Date.now());
		await expect(tournamentApi.advanceRound(id, 1, { ...c, ahora: Date.now() + 60 * MIN })).rejects.toThrow('No se guardó');
		await igual();
		await expect(tournamentApi.completeTournament(id, { ...c, ahora: Date.now() + 60 * MIN })).rejects.toThrow('No se guardó');
		await igual();
	});

	it('al confirmar justo en el cero, dice que se está cumpliendo y no que algo cambió', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		await cumplir(id);
		const c = await cierre(id);
		const cero = Date.now() - MIN;
		for (const guardar of [() => tournamentApi.advanceRound(id, 1, { ...c, ahora: cero - 900 }), () => tournamentApi.completeTournament(id, { ...c, ahora: cero - 900 })]) {
			await expect(guardar()).rejects.toThrow('justo ahora');
		}
		expect(await pendientes(id)).toHaveLength(2);
		// Con minutos de más, sí cambió.
		await expect(tournamentApi.advanceRound(id, 1, { ...c, ahora: cero - 2 * MIN })).rejects.toThrow('mientras confirmabas');
		await tournamentApi.advanceRound(id, 1, c);
		expect(await leerTorneo(id)).toMatchObject({ currentRound: 2 });
	});

	it.each([false, true])('dos dispositivos arman la ronda a la vez: el segundo lee que ya había avanzado (por tiempo: %s)', async (porTiempo) => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		if (porTiempo) await cumplir(id);
		else await jugarRonda(id);
		const c = porTiempo ? await cierre(id) : undefined;
		// El otro termina entre que este lee el torneo y lee las rondas.
		enElMedio = () => tournamentApi.advanceRound(id, 1, c);
		await expect(tournamentApi.advanceRound(id, 1, c)).rejects.toThrow('ya había avanzado');
		expect(enElMedio).toBeNull();
		expect(await leerRondas(id)).toHaveLength(2);
		await verificarTabla(id);
	});

	it('un jugador lee el reloj del servidor sin guardar nada', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		como('j1');
		expect(await leerReloj(id)).toBeNull();
		como('juez');
		await cumplir(id);
		como('j1');
		expect(await leerReloj(id)).toEqual((await leerTorneo(id)).clock);
		expect(await leerReloj('no-existe')).toBeNull();
	});

	it('volver atrás con el tiempo cumplido no guarda dobles derrotas', async () => {
		const { id } = await crear(4);
		await tournamentApi.advanceRound(id, 0);
		await jugarRonda(id);
		const antes = await leerJugadores(id);
		await tournamentApi.advanceRound(id, 1);
		await cumplir(id);
		await tournamentApi.rollbackRound(id, 2);
		expect(await leerJugadores(id)).toEqual(antes);
		expect(await leerRondas(id)).toHaveLength(1);
		expect((await leerTorneo(id)).clock).toBeUndefined();
	});
});

describe('torneos de antes', () => {
	it('un torneo en curso sin los campos nuevos se puede seguir jugando', async () => {
		const id = 'viejo';
		await sinReglas(async (db) => {
			await setDoc(doc(db, 'tournaments', id), { id, name: 'Viejo', createdBy: 'juez', status: 'playing', currentRound: 1, totalRounds: 0, maxPlayers: 0, format: 'BO3', inviteCode: 'a1b2c3d4', date: new Date() });
			for (const p of ['a', 'b', 'c', 'd']) {
				await setDoc(doc(db, 'tournaments', id, 'players', p), { id: p, name: p, email: email(p), totalScore: 9, wins: 3, losses: 0, draws: 0, omw: 0, gw: 0, ogw: 0, status: 'active', hadBye: false });
			}
			await setDoc(doc(db, 'tournaments', id, 'rounds', 'r1'), { id: 'r1', tournamentId: id, roundNumber: 1, status: 'playing', createdAt: new Date() });
			for (const [m, p1, p2] of [['m1', 'a', 'b'], ['m2', 'c', 'd']]) {
				await setDoc(doc(db, 'tournaments', id, 'rounds', 'r1', 'matches', m), { id: m, roundId: 'r1', player1Id: p1, player2Id: p2, player1Score: 0, player2Score: 0, winnerId: '', status: 'scheduled' });
			}
		});
		como('juez');
		await jugarRonda(id, () => ['player1', 2, 0]);
		await verificarTabla(id);
		await tournamentApi.advanceRound(id, 1);
		expect(await leerTorneo(id)).toMatchObject({ currentRound: 2, totalRounds: 3 });
		await jugarRonda(id);
		await tournamentApi.rollbackRound(id, 2);
		await tournamentApi.completeTournament(id);
		await verificarTabla(id);
	});
	it('un torneo viejo en inscripción pasa su código a privado', async () => {
		await sinReglas((db) => setDoc(doc(db, 'tournaments', 'viejo2'), { id: 'viejo2', name: 'V', createdBy: 'juez', status: 'registration', currentRound: 0, totalRounds: 0, format: 'BO3', inviteCode: 'b1b2c3d4', date: new Date() }));
		como('juez');
		expect(await tournamentApi.ensureInviteCode(await leerTorneo('viejo2'))).toBe('b1b2c3d4');
		expect(await leerTorneo('viejo2')).not.toHaveProperty('inviteCode');
		como('j1');
		expect(await tournamentApi.joinByCode('b1b2c3d4', 'Uno')).toEqual({ tournamentId: 'viejo2' });
	});
});

describe('límites de las reglas', () => {
	it('130 jugadores entran en una sola ronda', async () => {
		como('juez');
		const { id } = await tournamentApi.createTournament('Grande', 'BO1');
		await sinReglas(async (db) => {
			for (let i = 0; i < 130; i++) await setDoc(doc(db, 'tournaments', id, 'players', `p${i}`), { id: `p${i}`, uid: '', name: `P${i}`, totalScore: 0, wins: 0, losses: 0, opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, status: 'active', hadBye: false });
		});
		await tournamentApi.advanceRound(id, 0);
		const [ronda] = await leerRondas(id);
		expect(ronda.partidas).toHaveLength(65);
		// Se adelantan las demás sin reglas; la última recalcula a los 130 en un solo envío.
		await sinReglas(async (db) => {
			for (const m of ronda.partidas.slice(1)) await updateDoc(doc(db, 'tournaments', id, 'rounds', ronda.id, 'matches', m.id), { player1Score: 1, winnerId: m.player1Id, status: 'completed' });
			await updateDoc(doc(db, 'tournaments', id, 'rounds', ronda.id), { pending: 1 });
		});
		await tournamentApi.submitMatchResult(id, ronda.id, ronda.partidas[0].id, 'player2', 0, 1);
		await verificarTabla(id);

		// Las 65 por tiempo, la ronda siguiente y la tabla de los 130: también en un solo envío.
		await tournamentApi.advanceRound(id, 1);
		const segunda = (await leerRondas(id))[1];
		const pendientes = segunda.partidas.filter((m) => m.status === 'scheduled').map((m) => m.id);
		expect(pendientes).toHaveLength(65);
		await tournamentApi.setClock(id, segunda.id, { que: 'arrancar', ms: 60_000 }, Date.now());
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', id), { 'clock.startedAt': new Date(Date.now() - 120_000) }));
		await tournamentApi.advanceRound(id, 2, { partidas: pendientes, ahora: Date.now() });
		expect((await leerRondas(id)).map((r) => r.pending)).toEqual([0, 0, 65]);
		await verificarTabla(id);
	}, 60_000);
});

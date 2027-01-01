// Ligas: permisos hablando directo con la base, como lo haría un tramposo, y el recorrido completo con los servicios.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertFails as no, assertSucceeds as si, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, como, comoNuevo, sesion, sinReglas } from './entorno';

vi.mock('$lib/services/firebase', () => ({ get db() { return sesion.db; }, get auth() { return sesion.auth; } }));
const { tournamentApi } = await import('$lib/services/tournament_api');
const { leagueApi, getMyLeagues, getTorneosSueltos } = await import('$lib/services/league');
const { tablaLiga, unir } = await import('$lib/liga/tabla');
type League = import('$lib/types/firebase').League;
type Match = import('$lib/types/firebase').Match;
type Player = import('$lib/types/firebase').Player;

let env: RulesTestEnvironment;
beforeAll(async () => { env = await abrirEntorno('ligas'); });
afterAll(cerrarEntorno);
beforeEach(() => env.clearFirestore());

const ligaNueva = (extra = {}) => ({ id: 'l', name: 'Liga', createdBy: 'juez', createdAt: serverTimestamp(), status: 'open', points: [10, 7, 5, 3], rest: 1, tournaments: {}, members: [], links: {}, ...extra });
const entrada = (extra = {}) => ({ name: 'T', date: new Date(), done: false, players: [], ...extra });
const torneo = (id: string, extra = {}) => ({ id, name: 'T', createdBy: 'juez', date: new Date(), status: 'registration', currentRound: 0, currentRoundId: '', totalRounds: 0, format: 'BO3', ...extra });
const ref = (uid: string | null, ruta: string) => doc(base(uid), ruta);
const leer = async <T,>(ruta: string) => (await sinReglas((db) => getDoc(doc(db, ruta)))).data() as T;

describe('permisos', () => {
	// `l` es del juez, con el torneo `t` en curso, donde juega ana. `suelto` es del juez; `ajeno` y la liga `x`, de leo.
	beforeEach(() => sinReglas(async (db) => {
		const b = writeBatch(db);
		b.set(doc(db, 'leagues/l'), ligaNueva({ tournaments: { t: entrada({ players: [{ id: 'ana', name: 'ana', rank: 0 }] }) }, members: ['ana'] }));
		b.set(doc(db, 'leagues/x'), ligaNueva({ id: 'x', createdBy: 'leo' }));
		b.set(doc(db, 'tournaments/t'), torneo('t', { status: 'playing', leagueId: 'l' }));
		b.set(doc(db, 'tournaments/suelto'), torneo('suelto', { status: 'completed' }));
		b.set(doc(db, 'tournaments/ajeno'), torneo('ajeno', { createdBy: 'leo', status: 'completed' }));
		await b.commit();
	}));
	/** Los dos pasos juntos, como los manda la app. */
	async function sumar(uid: string, liga: string, t: string, { enTorneo = true, enLiga = true } = {}) {
		const b = writeBatch(base(uid));
		if (enTorneo) b.update(ref(uid, `tournaments/${t}`), { leagueId: liga });
		if (enLiga) b.update(ref(uid, `leagues/${liga}`), new FieldPath('tournaments', t), entrada());
		await b.commit();
	}
	async function sacar(uid: string, liga: string, t: string, { enTorneo = true, enLiga = true, mas = {} } = {}) {
		const b = writeBatch(base(uid));
		if (enTorneo) b.update(ref(uid, `tournaments/${t}`), { leagueId: deleteField(), ...mas });
		if (enLiga) b.update(ref(uid, `leagues/${liga}`), new FieldPath('tournaments', t), deleteField());
		await b.commit();
	}

	it('la ven el organizador y quienes jugaron; nadie lista ligas ajenas', async () => {
		await si(getDoc(ref('juez', 'leagues/l')));
		await si(getDoc(ref('ana', 'leagues/l')));
		await no(getDoc(ref('leo', 'leagues/l')));
		await no(getDoc(ref(null, 'leagues/l')));
		await no(getDocs(collection(base('ana'), 'leagues')));
		await no(getDocs(query(collection(base('ana'), 'leagues'), where('createdBy', '==', 'juez'))));
		await no(getDocs(query(collection(base('ana'), 'leagues'), where('members', 'array-contains', 'ana'))));
		expect((await si(getDocs(query(collection(base('juez'), 'leagues'), where('createdBy', '==', 'juez'))))).size).toBe(1);
	});
	it('se crea a nombre propio, abierta, vacía y con puntos válidos', async () => {
		await si(setDoc(ref('ana', 'leagues/n'), ligaNueva({ id: 'n', createdBy: 'ana' })));
		const malas = [
			{ createdBy: 'leo' }, { id: 'otro' }, { name: '' }, { name: 'x'.repeat(61) }, { status: 'closed' }, { members: ['leo'] }, { tournaments: { t: entrada() } }, { links: { a: 'b' } },
			{ points: [] }, { points: Array(17).fill(1) }, { points: ['10'] }, { points: [-1] }, { points: [1, 2, 3, 1.5] }, { points: [1001] }, { rest: -1 }, { rest: '1' }, { extra: 1 }, { createdAt: new Date(2020, 1, 1) }
		];
		for (const mala of malas) await no(setDoc(ref('ana', 'leagues/n2'), ligaNueva({ id: 'n2', createdBy: 'ana', ...mala })));
		await no(setDoc(ref(null, 'leagues/n3'), ligaNueva({ id: 'n3' })));
	});
	it('un jugador no toca nada de la liga: ni puntos, ni puestos, ni uniones, ni quién la ve', async () => {
		for (const trampa of [
			{ name: 'Mía' }, { points: [0, 99] }, { status: 'closed' }, { createdBy: 'ana' }, { members: ['ana', 'leo'] }, { links: { x: 'ana' } },
			{ tournaments: { t: entrada({ done: true, players: [{ id: 'ana', name: 'ana', rank: 1 }] }) } }
		]) {
			await no(updateDoc(ref('ana', 'leagues/l'), trampa));
			await no(updateDoc(ref('leo', 'leagues/l'), trampa));
		}
		await no(deleteDoc(ref('ana', 'leagues/l')));
	});
	it('el organizador cambia nombre y puntos, pero no el dueño ni la fecha', async () => {
		await si(updateDoc(ref('juez', 'leagues/l'), { name: 'Otra', points: [3, 2], rest: 0 }));
		for (const malo of [{ createdBy: 'leo' }, { createdAt: serverTimestamp() }, { id: 'z' }, { points: ['x'] }, { name: '' }, { status: 'otra' }, { extra: 1 }, { members: 'ana' }]) await no(updateDoc(ref('juez', 'leagues/l'), malo));
	});
	it('un torneo propio entra y sale de la liga propia, también terminado', async () => {
		await si(sumar('juez', 'l', 'suelto'));
		await si(sacar('juez', 'l', 'suelto'));
		expect((await leer<object>('tournaments/suelto'))).not.toHaveProperty('leagueId');
	});
	it('el torneo y la liga cambian juntos o no cambia ninguno', async () => {
		await no(sumar('juez', 'l', 'suelto', { enLiga: false }));
		await no(sumar('juez', 'l', 'suelto', { enTorneo: false }));
		await no(sacar('juez', 'l', 't', { enLiga: false }));
		await no(sacar('juez', 'l', 't', { enTorneo: false }));
	});
	it('nadie mete un torneo en una liga ajena, ni uno ajeno en la suya', async () => {
		await no(sumar('leo', 'l', 'ajeno'));
		await no(sumar('leo', 'l', 'ajeno', { enLiga: false }));
		await no(sumar('juez', 'x', 'suelto'));
		await no(sumar('juez', 'l', 'ajeno'));
		await no(sumar('juez', 'l', 'ajeno', { enTorneo: false }));
		await no(sumar('leo', 'x', 'suelto'));
		await no(sumar('juez', 'noexiste', 'suelto', { enLiga: false }));
		const crear = (leagueId: unknown) => setDoc(ref('leo', 'tournaments/n'), torneo('n', { createdBy: 'leo', date: serverTimestamp(), leagueId }));
		for (const id of ['l', 'x', 'noexiste', 5, '', null]) await no(crear(id));
	});
	it('crear un torneo adentro de la liga va en un solo envío', async () => {
		const crear = (uid: string, liga: string) => {
			const b = writeBatch(base(uid));
			b.set(ref(uid, 'tournaments/n'), torneo('n', { createdBy: uid, date: serverTimestamp(), leagueId: liga }));
			b.update(ref(uid, `leagues/${liga}`), new FieldPath('tournaments', 'n'), entrada({ date: serverTimestamp() }));
			return b.commit();
		};
		await no(crear('ana', 'l'));
		await no(crear('leo', 'l'));
		await si(crear('juez', 'l'));
	});
	it('un torneo está en una sola liga', async () => {
		await sinReglas((db) => setDoc(doc(db, 'leagues/m'), ligaNueva({ id: 'm' })));
		await no(sumar('juez', 'm', 't'));
		await no(sumar('juez', 'm', 't', { enTorneo: false }));
		const b = writeBatch(base('juez'));
		b.update(ref('juez', 'tournaments/t'), { leagueId: 'm' });
		b.update(ref('juez', 'leagues/m'), new FieldPath('tournaments', 't'), entrada());
		b.update(ref('juez', 'leagues/l'), new FieldPath('tournaments', 't'), deleteField());
		await no(b.commit());
	});
	it('cambiar de liga no deja tocar el resto de un torneo terminado', async () => {
		const b = writeBatch(base('juez'));
		b.update(ref('juez', 'tournaments/suelto'), { leagueId: 'l', name: 'Otro', status: 'playing' });
		b.update(ref('juez', 'leagues/l'), new FieldPath('tournaments', 'suelto'), entrada());
		await no(b.commit());
	});
	it('borrar un torneo lo saca de la liga en el mismo paso', async () => {
		await sinReglas((db) => updateDoc(doc(db, 'tournaments/t'), { status: 'completed' }));
		await no(updateDoc(ref('juez', 'tournaments/t'), { deleting: true }));
		await no(updateDoc(ref('juez', 'tournaments/t'), { deleting: true, leagueId: deleteField() }));
		await si(sacar('juez', 'l', 't', { mas: { deleting: true } }));
		await no(sumar('juez', 'l', 't'));
	});
	it('terminada es de solo lectura, hasta reabrirla', async () => {
		await si(updateDoc(ref('juez', 'leagues/l'), { status: 'closed' }));
		await no(updateDoc(ref('juez', 'leagues/l'), { name: 'Otra' }));
		await no(updateDoc(ref('juez', 'leagues/l'), { status: 'open', points: [1] }));
		await no(sumar('juez', 'l', 'suelto'));
		await no(sacar('juez', 'l', 't'));
		await no(updateDoc(ref('leo', 'leagues/l'), { status: 'open' }));
		await si(getDoc(ref('ana', 'leagues/l')));
		await si(updateDoc(ref('juez', 'leagues/l'), { status: 'open' }));
		await si(sumar('juez', 'l', 'suelto'));
	});
	it('se borra solo sin torneos', async () => {
		await no(deleteDoc(ref('juez', 'leagues/l')));
		await no(deleteDoc(ref('juez', 'leagues/x')));
		await si(deleteDoc(ref('leo', 'leagues/x')));
	});
	it('no entran más de 50 torneos, y solo de a uno', async () => {
		await sinReglas(async (db) => {
			await setDoc(doc(db, 'leagues/l'), ligaNueva({ tournaments: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, entrada()])) }));
			await setDoc(doc(db, 'tournaments/otro'), torneo('otro'));
		});
		await no(sumar('juez', 'l', 'suelto'));
		await sinReglas((db) => setDoc(doc(db, 'leagues/l'), ligaNueva()));
		const b = writeBatch(base('juez'));
		for (const t of ['suelto', 'otro']) b.update(ref('juez', `tournaments/${t}`), { leagueId: 'l' });
		b.update(ref('juez', 'leagues/l'), { tournaments: { suelto: entrada(), otro: entrada() } });
		await no(b.commit());
	});
});

describe('recorrido completo', () => {
	const verLiga = async (id: string) => ({ ...(await leer<League>(`leagues/${id}`)), id });
	const tabla = async (id: string) => tablaLiga(await verLiga(id));
	const resumen = async (id: string) => Object.fromEntries((await tabla(id)).map((f) => [f.id, f.puntos]));
	async function anotar(codigo: string, jugadores: string[]) {
		for (const j of jugadores) {
			como(j);
			await tournamentApi.joinByCode(codigo, `Jugador ${j}`);
		}
		como('juez');
	}
	/** Gana siempre el id más chico: los puestos se conocen de antemano. */
	async function jugarRonda(t: string) {
		const actual = await leer<import('$lib/types/firebase').Tournament>(`tournaments/${t}`);
		await tournamentApi.advanceRound(t, actual.currentRound);
		const { currentRoundId: r } = await leer<import('$lib/types/firebase').Tournament>(`tournaments/${t}`);
		const partidas = (await sinReglas((db) => getDocs(collection(db, `tournaments/${t}/rounds/${r}/matches`)))).docs.map((d) => d.data() as Match);
		for (const m of partidas.filter((m) => m.status === 'scheduled')) {
			await (m.player1Id < m.player2Id ? tournamentApi.submitMatchResult(t, r!, m.id, 'player1', 2, 0) : tournamentApi.submitMatchResult(t, r!, m.id, 'player2', 0, 2));
		}
	}
	const jugadoresDe = async (t: string) => (await sinReglas((db) => getDocs(collection(db, `tournaments/${t}/players`)))).docs.map((d) => d.data() as Player);
	/** Los puntos guardados tienen que salir de la tabla de cada torneo, sin faltar ni repetir ninguno. */
	async function verificar(id: string, torneos: string[]) {
		const esperado: Record<string, number> = {};
		for (const t of torneos) for (const p of await jugadoresDe(t)) esperado[p.uid || p.id] = (esperado[p.uid || p.id] ?? 0) + ([10, 7, 5, 3][p.rank! - 1] ?? 1);
		expect(await resumen(id)).toEqual(esperado);
	}

	it('crear la liga, jugar dos torneos, sumar uno viejo, cambiar puntos, sacar, borrar, terminar y reabrir', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const uno = await tournamentApi.createTournament('Fecha 1', 'BO3', liga);
		await anotar(uno.inviteCode, ['a', 'b', 'c', 'd']);
		await no(getDoc(doc(comoNuevo('a'), 'leagues', liga)));
		como('juez');
		await tournamentApi.updateTournament(uno.id, { name: 'Fecha uno' });

		await jugarRonda(uno.id);
		// Empezado: se ve, los jugadores ya pueden abrirla, y no suma.
		expect((await verLiga(liga)).tournaments[uno.id]).toMatchObject({ name: 'Fecha uno', done: false });
		expect(await resumen(liga)).toEqual({});
		await si(getDoc(doc(comoNuevo('a'), 'leagues', liga)));
		expect((await getMyLeagues('a', [liga])).map((l) => l.id)).toEqual([liga]);
		como('zoe');
		expect(await getMyLeagues('zoe', [])).toEqual([]);
		como('juez');
		await expect(leagueApi.closeLeague(liga)).rejects.toThrow(/sin terminar/);

		// Volver a la inscripción: todavía nadie jugó.
		await tournamentApi.rollbackRound(uno.id, 1);
		expect((await verLiga(liga)).members).toEqual([]);
		await jugarRonda(uno.id);
		await jugarRonda(uno.id);
		await tournamentApi.completeTournament(uno.id);
		await verificar(liga, [uno.id]);
		expect((await tabla(liga))[0]).toMatchObject({ id: 'a', posicion: 1, puntos: 10, ganados: 1 });

		// Uno suelto, ya terminado, con alguien sin cuenta y alguien que se retira.
		const dos = await tournamentApi.createTournament('Viejo', 'BO1');
		await anotar(dos.inviteCode, ['a', 'e']);
		await tournamentApi.addGuest(dos.id, 'Jugador b');
		await tournamentApi.updateTournament(dos.id, { format: 'BO3' });
		await jugarRonda(dos.id);
		await tournamentApi.setPlayerStatus(dos.id, 'e', 'dropped');
		await tournamentApi.completeTournament(dos.id);
		await verificar(liga, [uno.id]);
		expect((await getTorneosSueltos()).map((t) => t.id)).toEqual([dos.id]);
		const antes = await jugadoresDe(dos.id);
		await leagueApi.addTournament(liga, dos.id);
		await leagueApi.addTournament(liga, dos.id); // repetirlo no suma dos veces
		expect(await jugadoresDe(dos.id)).toEqual(antes);
		await verificar(liga, [uno.id, dos.id]);
		expect(await getTorneosSueltos()).toEqual([]);

		// «Jugador b» sin cuenta no se junta solo con la cuenta del mismo nombre.
		const filas = await tabla(liga);
		const invitado = filas.find((f) => f.sinCuenta)!;
		expect(filas.filter((f) => f.nombre === 'Jugador b')).toHaveLength(2);
		const deB = filas.find((f) => f.id === 'b')!.puntos;
		await leagueApi.setLinks(liga, (l) => unir(l.links, invitado, 'b'));
		expect(await resumen(liga)).toMatchObject({ b: deB + invitado.puntos });
		await leagueApi.setLinks(liga, () => ({}));

		// Otros puntos: se recalcula todo.
		await leagueApi.updateLeague(liga, { name: 'Liga 2', points: [1], rest: 0 });
		expect(Object.values(await resumen(liga)).reduce((a, b) => a + b, 0)).toBe(2);
		await leagueApi.updateLeague(liga, { name: 'Liga 2', points: [10, 7, 5, 3], rest: 1 });

		// Sacar y volver a sumar; otra liga no se lo puede quedar mientras tanto.
		const otra = await leagueApi.createLeague({ name: 'Otra' });
		await expect(leagueApi.addTournament(otra, dos.id)).rejects.toThrow(/otra liga/);
		await leagueApi.removeTournament(liga, dos.id);
		await verificar(liga, [uno.id]);
		await no(getDoc(doc(comoNuevo('e'), 'leagues', liga)));
		como('juez');
		await leagueApi.addTournament(liga, dos.id);

		// Terminada no se toca: ni por el costado, borrando un torneo.
		await leagueApi.closeLeague(liga);
		await expect(leagueApi.updateLeague(liga, { name: 'X', points: [1], rest: 0 })).rejects.toThrow(/reabrila/);
		await expect(leagueApi.removeTournament(liga, dos.id)).rejects.toThrow(/reabrila/);
		await expect(tournamentApi.deleteTournament(dos.id)).rejects.toThrow(/reabrí la liga/);
		await expect(tournamentApi.createTournament('Tarde', 'BO3', liga)).rejects.toThrow();
		await verificar(liga, [uno.id, dos.id]);
		await leagueApi.reopenLeague(liga);

		await tournamentApi.deleteTournament(dos.id);
		expect(await leer(`tournaments/${dos.id}`)).toBeUndefined();
		await verificar(liga, [uno.id]);
		await expect(leagueApi.deleteLeague(liga)).rejects.toThrow();
		await leagueApi.deleteLeague(otra);
	});

	it('otra persona no puede usar los servicios sobre una liga ajena', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		como('leo');
		const suyo = await tournamentApi.createTournament('De leo', 'BO3');
		await expect(leagueApi.addTournament(liga, suyo.id)).rejects.toThrow();
		await expect(tournamentApi.createTournament('Colado', 'BO3', liga)).rejects.toThrow();
		await expect(leagueApi.updateLeague(liga, { name: 'X', points: [1], rest: 0 })).rejects.toThrow();
		expect((await verLiga(liga)).tournaments).toEqual({});
	});

	it('si lo jugó y finalizó una app anterior, se pone al día al abrir la liga', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const t = await tournamentApi.createTournament('Fecha', 'BO3', liga);
		await anotar(t.inviteCode, ['a', 'b']);
		await leagueApi.syncTournament(liga, t.id); // en inscripción no hay nada que hacer
		await jugarRonda(t.id);
		await tournamentApi.completeTournament(t.id);
		const bien = await verLiga(liga);
		await sinReglas((db) => updateDoc(doc(db, 'leagues', liga), { [`tournaments.${t.id}.done`]: false, [`tournaments.${t.id}.players`]: [], members: [] }));
		await leagueApi.syncTournament(liga, t.id);
		expect(await verLiga(liga)).toEqual(bien);
		// Un torneo borrado a mano desde la consola también se saca.
		await sinReglas(async (db) => {
			await updateDoc(doc(db, 'leagues', liga), { [`tournaments.${t.id}.done`]: false });
			await deleteDoc(doc(db, 'tournaments', t.id));
		});
		await leagueApi.syncTournament(liga, t.id);
		expect((await verLiga(liga)).tournaments).toEqual({});
	});

	it('dos torneos que terminan a la vez suman los dos', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const ids: string[] = [];
		for (const n of [1, 2]) {
			const t = await tournamentApi.createTournament(`Fecha ${n}`, 'BO3', liga);
			await anotar(t.inviteCode, ['a', 'b', 'c']);
			await jugarRonda(t.id);
			ids.push(t.id);
		}
		await Promise.all(ids.map((t) => tournamentApi.completeTournament(t)));
		await verificar(liga, ids);
	});
});

// Ligas: permisos hablando directo con la base, como lo haría un tramposo, y el recorrido completo con los servicios.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertFails as no, assertSucceeds as si, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, disableNetwork, doc, enableNetwork, FieldPath, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, como, comoNuevo, sesion, sinReglas } from './entorno';

vi.mock('$lib/services/firebase', () => ({ get db() { return sesion.db; }, get auth() { return sesion.auth; } }));
/** Las rutas que leen los servicios, para cuidar que no lean de más. */
let leidas: string[] = [];
vi.mock('firebase/firestore', async (original) => {
	const f = await original<typeof import('firebase/firestore')>();
	const anotar = (rutas: string[]) => void leidas.push(...rutas);
	return {
		...f,
		getDoc: (r: never) => (anotar([(r as { path: string }).path]), f.getDoc(r)),
		getDocs: async (q: never) => {
			const s = await f.getDocs(q);
			anotar(s.docs.map((d) => d.ref.path));
			return s;
		},
		runTransaction: (db: never, hacer: (tx: unknown) => Promise<unknown>) =>
			f.runTransaction(db, (tx) => hacer(new Proxy(tx, { get: (t, k) => (k === 'get' ? (r: never) => (anotar([(r as { path: string }).path]), t.get(r)) : (t[k as 'set'] as () => unknown).bind(t)) })))
	};
});
const leerLigas = async (hacer: () => Promise<unknown>) => {
	leidas = [];
	await hacer();
	return leidas.filter((r) => r.startsWith('leagues/'));
};
const { tournamentApi } = await import('$lib/services/tournament_api');
const { leagueApi, getMyLeagues, getTorneosSueltos, seguirTorneos } = await import('$lib/services/league');
const { getMyTournaments } = await import('$lib/services/tournament');
const { deshacer, tablaLiga, unir } = await import('$lib/liga/tabla');
type League = import('$lib/types/firebase').League;
type Match = import('$lib/types/firebase').Match;
type Player = import('$lib/types/firebase').Player;
type Tournament = import('$lib/types/firebase').Tournament;

let env: RulesTestEnvironment;
beforeAll(async () => { env = await abrirEntorno('ligas'); });
afterAll(cerrarEntorno);
beforeEach(() => env.clearFirestore());

const ligaNueva = (extra = {}) => ({ id: 'l', name: 'Liga', createdBy: 'juez', createdAt: serverTimestamp(), status: 'open', points: [10, 7, 5, 3], rest: 1, tournaments: {}, members: [], links: {}, changed: '', ...extra });
const FECHA = new Date(2026, 5, 1);
const entrada = (extra = {}) => ({ name: 'T', date: FECHA, done: false, players: [], ...extra });
const torneo = (id: string, extra = {}) => ({ id, name: 'T', createdBy: 'juez', date: FECHA, status: 'registration', currentRound: 0, currentRoundId: '', totalRounds: 0, format: 'BO3', ...extra });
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
	async function sumar(uid: string, liga: string, t: string, { enTorneo = true, enLiga = true, copia = entrada({ done: t === 'suelto' || t === 'ajeno' }) as unknown, changed = t } = {}) {
		const b = writeBatch(base(uid));
		if (enTorneo) b.update(ref(uid, `tournaments/${t}`), { leagueId: liga });
		if (enLiga) b.update(ref(uid, `leagues/${liga}`), new FieldPath('tournaments', t), copia, 'changed', changed);
		await b.commit();
	}
	async function sacar(uid: string, liga: string, t: string, { enTorneo = true, enLiga = true, mas = {} } = {}) {
		const b = writeBatch(base(uid));
		if (enTorneo) b.update(ref(uid, `tournaments/${t}`), { leagueId: deleteField(), ...mas });
		if (enLiga) b.update(ref(uid, `leagues/${liga}`), new FieldPath('tournaments', t), deleteField(), 'changed', t);
		await b.commit();
	}

	it('la ven el organizador y quienes jugaron; cada uno lista solo las que puede ver', async () => {
		await si(getDoc(ref('juez', 'leagues/l')));
		await si(getDoc(ref('ana', 'leagues/l')));
		await no(getDoc(ref('leo', 'leagues/l')));
		await no(getDoc(ref(null, 'leagues/l')));
		await no(getDocs(collection(base('ana'), 'leagues')));
		await no(getDocs(query(collection(base('ana'), 'leagues'), where('createdBy', '==', 'juez'))));
		expect((await si(getDocs(query(collection(base('ana'), 'leagues'), where('members', 'array-contains', 'ana'))))).size).toBe(1);
		const conJuez = (uid: string, quien: string) => getDocs(query(collection(base(uid), 'leagues'), where('members', 'array-contains', quien), where('createdBy', 'in', ['juez', 'leo']), limit(20)));
		expect((await si(conJuez('ana', 'ana'))).size).toBe(1);
		await no(conJuez('leo', 'ana'));
		await no(getDocs(query(collection(base('leo'), 'leagues'), where('members', 'array-contains', 'ana'))));
		await no(getDocs(query(collection(base(null), 'leagues'), where('members', 'array-contains', 'ana'))));
		expect((await si(getDocs(query(collection(base('juez'), 'leagues'), where('createdBy', '==', 'juez'))))).size).toBe(1);
	});
	it('se crea a nombre propio, abierta, vacía y con puntos válidos', async () => {
		await si(setDoc(ref('ana', 'leagues/n'), ligaNueva({ id: 'n', createdBy: 'ana' })));
		const malas = [
			{ createdBy: 'leo' }, { id: 'otro' }, { name: '' }, { name: 'x'.repeat(61) }, { status: 'closed' }, { members: ['leo'] }, { tournaments: { t: entrada() } }, { links: { a: 'b' } },
			{ points: [] }, { points: Array(17).fill(1) }, { points: ['10'] }, { points: [-1] }, { points: [1, 2, 3, 1.5] }, { points: [1001] }, { rest: -1 }, { rest: '1' }, { extra: 1 }, { changed: 't' }, { createdAt: new Date(2020, 1, 1) }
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
	it('menor 5: un torneo viejo con la liga vacía o null se puede sumar; con cualquier otra cosa, no', async () => {
		const con = (leagueId: unknown) => sinReglas((db) => updateDoc(doc(db, 'tournaments/suelto'), { leagueId }));
		for (const nada of ['', null]) {
			await con(nada);
			// Las trampas de siempre siguen sin poder.
			await no(sumar('juez', 'l', 'suelto', { enLiga: false }));
			await no(sumar('juez', 'x', 'suelto'));
			await no(sumar('leo', 'x', 'suelto'));
			await no(updateDoc(ref('juez', 'tournaments/suelto'), { leagueId: 'noexiste' }));
			await si(sumar('juez', 'l', 'suelto'));
			await si(sacar('juez', 'l', 'suelto'));
		}
		for (const otra of ['x', 'noexiste', 0, false, {}]) {
			await con(otra);
			await no(sumar('juez', 'l', 'suelto'));
		}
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
			b.update(ref(uid, `leagues/${liga}`), new FieldPath('tournaments', 'n'), entrada({ date: serverTimestamp() }), 'changed', 'n');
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
		b.update(ref('juez', 'leagues/m'), new FieldPath('tournaments', 't'), entrada(), 'changed', 't');
		b.update(ref('juez', 'leagues/l'), new FieldPath('tournaments', 't'), deleteField(), 'changed', 't');
		await no(b.commit());
	});
	it('cambiar de liga no deja tocar el resto de un torneo terminado', async () => {
		const b = writeBatch(base('juez'));
		b.update(ref('juez', 'tournaments/suelto'), { leagueId: 'l', name: 'Otro', status: 'playing' });
		b.update(ref('juez', 'leagues/l'), new FieldPath('tournaments', 'suelto'), entrada(), 'changed', 'suelto');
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
		b.update(ref('juez', 'leagues/l'), { tournaments: { suelto: entrada({ done: true }), otro: entrada() }, changed: 'otro' });
		await no(b.commit());
	});
	it('falla 3: la copia de un torneo tiene forma y coincide con el torneo', async () => {
		const rotas = [null, 'x', 5, [], {}, entrada({ done: true, players: null }), entrada({ done: true, players: 'x' }), entrada({ done: true, name: 'x'.repeat(200_000) }), entrada({ done: true, name: null }),
			entrada({ done: true, date: 'ayer' }), entrada({ done: 'si' }), entrada({ done: false }), entrada({ done: true, extra: 1 }), entrada({ done: true, players: Array(1001).fill(0) })];
		for (const copia of rotas) await no(sumar('juez', 'l', 'suelto', { copia }));
		await no(sumar('juez', 'l', 'suelto', { changed: 't' }));
		// Tampoco una que ya estaba, ni sin decir cuál se toca.
		const t = new FieldPath('tournaments', 't');
		for (const copia of [null, entrada({ players: null }), entrada({ done: true })]) await no(updateDoc(ref('juez', 'leagues/l'), t, copia, 'changed', 't'));
		await no(updateDoc(ref('juez', 'leagues/l'), t, entrada()));
		await si(updateDoc(ref('juez', 'leagues/l'), t, entrada(), 'changed', 't'));
		await si(sumar('juez', 'l', 'suelto'));
		await no(updateDoc(ref('juez', 'leagues/l'), { members: Array.from({ length: 10_001 }, (_, i) => `u${i}`) }));
		await no(updateDoc(ref('juez', 'leagues/l'), { members: null }));
		await no(updateDoc(ref('juez', 'leagues/l'), { links: null }));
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
		expect((await getMyLeagues('a', [await leer<Tournament>(`tournaments/${uno.id}`)])).ligas.map((l) => l.id)).toEqual([liga]);
		como('zoe');
		expect((await getMyLeagues('zoe', [])).ligas).toEqual([]);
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

	/** Un torneo de dos personas, terminado. */
	async function terminado(liga = '', jugadores = ['a', 'b']) {
		como('juez');
		const t = await tournamentApi.createTournament('Fecha', 'BO3', liga);
		await anotar(t.inviteCode, jugadores);
		await jugarRonda(t.id);
		await tournamentApi.completeTournament(t.id);
		return t.id;
	}
	/** Lo que ve alguien en el inicio, con los torneos guardados en su celular. */
	async function inicio(uid: string) {
		como(uid);
		const lista = await getMyTournaments(uid);
		return getMyLeagues(uid, lista.filter((m) => m.me).map((m) => m.tournament));
	}

	it('falla 1: con el torneo terminado ya guardado en el celular, la liga aparece y desaparece', async () => {
		const t = await terminado();
		comoNuevo('a');
		expect((await inicio('a')).ligas).toEqual([]);
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		await leagueApi.addTournament(liga, t);
		expect((await inicio('a')).ligas.map((l) => l.id)).toEqual([liga]);
		como('juez');
		await leagueApi.removeTournament(liga, t);
		expect((await inicio('a')).ligas).toEqual([]);
	});

	it('falla 1: que un desconocido me ponga en su liga no me la muestra', async () => {
		await sinReglas((db) => setDoc(doc(db, 'leagues/spam'), ligaNueva({ id: 'spam', createdBy: 'leo', members: ['a'] })));
		expect((await inicio('a')).ligas).toEqual([]);
	});

	it('falla 4: avisa si falta sumar un torneo terminado, lo juegue o no, y si sale de la memoria', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const [uno, dos] = [await terminado(liga), await terminado(liga, ['b', 'c'])];
		expect((await inicio('a')).porSumar).toEqual({ [liga]: 0 });
		await sinReglas((db) => updateDoc(doc(db, 'leagues', liga), { [`tournaments.${dos}.done`]: false }));
		expect((await inicio('a')).porSumar).toEqual({ [liga]: 1 });
		await sinReglas((db) => updateDoc(doc(db, 'leagues', liga), { [`tournaments.${uno}.done`]: false }));
		expect(await inicio('b')).toMatchObject({ porSumar: { [liga]: 2 }, guardada: false });
		const jugados = await Promise.all([uno, dos].map((t) => leer<Tournament>(`tournaments/${t}`)));
		await disableNetwork(base('b'));
		try {
			expect(await getMyLeagues('b', jugados)).toMatchObject({ porSumar: { [liga]: 2 }, guardada: true });
		} finally {
			await enableNetwork(base('b'));
		}
	});

	it('falla 5: cambiar el nombre y los puntos desde dos pestañas guarda las dos cosas', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		await Promise.all([leagueApi.updateLeague(liga, { name: 'Otra' }), leagueApi.updateLeague(liga, { points: [3], rest: 0 })]);
		expect(await verLiga(liga)).toMatchObject({ name: 'Otra', points: [3], rest: 0 });
	});

	it('falla 6: con la liga llena el torneo se finaliza igual, y al sumarlo explica por qué no entra', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const t = await tournamentApi.createTournament('Fecha', 'BO3', liga);
		await anotar(t.inviteCode, ['a', 'b']);
		await jugarRonda(t.id);
		const grande = Array.from({ length: 850 }, (_, i) => ({ id: `${'u'.repeat(24)}${1000 + i}`, name: 'n'.repeat(60), rank: 1 }));
		const relleno = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, entrada({ done: true, players: grande })]));
		await sinReglas(async (db) => {
			const l = (await getDoc(doc(db, 'leagues', liga))).data()!;
			// 849 KB, justo debajo del tope; los miembros todavía no están.
			await setDoc(doc(db, 'leagues', liga), { ...l, tournaments: { ...l.tournaments, ...relleno } });
		});
		expect(await tournamentApi.completeTournament(t.id)).toBe(false);
		expect((await leer<{ status: string }>(`tournaments/${t.id}`)).status).toBe('completed');
		await expect(leagueApi.syncTournament(liga, t.id)).rejects.toThrow(/tamaño máximo/);
		const suelto = await terminado();
		await expect(leagueApi.addTournament(liga, suelto)).rejects.toThrow(/tamaño máximo/);
		// Y se puede sacar.
		await leagueApi.removeTournament(liga, t.id);
		expect((await verLiga(liga)).tournaments[t.id]).toBeUndefined();
	});

	it('falla 6: si las reglas rechazan la parte de la liga, el torneo también se finaliza', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const t = await tournamentApi.createTournament('Fecha', 'BO3', liga);
		await anotar(t.inviteCode, ['a', 'b']);
		await jugarRonda(t.id);
		await sinReglas((db) => updateDoc(doc(db, 'leagues', liga), { points: ['rota'] }));
		expect(await tournamentApi.completeTournament(t.id)).toBe(false);
		expect((await leer<{ status: string }>(`tournaments/${t.id}`)).status).toBe('completed');
	});

	it('falla 7: si una app anterior volvió a la inscripción, al abrir la liga se va la lista vieja', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const t = await tournamentApi.createTournament('Fecha', 'BO3', liga);
		await anotar(t.inviteCode, ['a', 'b']);
		await jugarRonda(t.id);
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', t.id), { status: 'registration', currentRound: 0, currentRoundId: '' }));
		await leagueApi.syncTournament(liga, t.id);
		expect((await verLiga(liga)).members).toEqual([]);
	});

	it('falla 8: participa quien tuvo partida aunque quedó sin resultado, no quien se fue antes de empezar', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const t = await tournamentApi.createTournament('Fecha', 'BO3', liga);
		await anotar(t.inviteCode, ['a', 'b', 'c', 'd', 'e']);
		await tournamentApi.setPlayerStatus(t.id, 'e', 'dropped');
		await tournamentApi.advanceRound(t.id, 0);
		expect((await verLiga(liga)).members).toEqual(['a', 'b', 'c', 'd']);
		const { currentRoundId: r } = await leer<import('$lib/types/firebase').Tournament>(`tournaments/${t.id}`);
		const [m] = (await sinReglas((db) => getDocs(collection(db, `tournaments/${t.id}/rounds/${r}/matches`)))).docs.map((d) => d.data() as Match);
		await tournamentApi.submitMatchResult(t.id, r!, m.id, 'player1', 2, 0);
		await tournamentApi.completeTournament(t.id);
		const puestos = Object.fromEntries((await jugadoresDe(t.id)).map((p) => [p.id, p.rank]));
		const comprobar = async () => {
			const filas = await tabla(liga);
			expect(filas.map((f) => f.id).sort()).toEqual(['a', 'b', 'c', 'd']);
			for (const f of filas) expect(f.resultados[0].puesto).toBe(puestos[f.id]);
			expect((await verLiga(liga)).members).toEqual(['a', 'b', 'c', 'd']);
		};
		await comprobar();
		// Lo mismo si se suma ya terminado: ahí hay que mirar las partidas de la última ronda.
		await leagueApi.removeTournament(liga, t.id);
		await leagueApi.addTournament(liga, t.id);
		await comprobar();
	});

	it('menor 1: deshacer una unión respeta la que hizo otra pestaña', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		let [antes, despues] = [{}, {}] as League['links'][];
		await leagueApi.setLinks(liga, (l) => ((antes = l.links), (despues = { ...l.links, juan: 'ana' })));
		await leagueApi.setLinks(liga, (l) => ({ ...l.links, juancito: 'beto' }));
		await leagueApi.setLinks(liga, (l) => deshacer(l.links, antes, despues)!);
		expect((await verLiga(liga)).links).toEqual({ juancito: 'beto' });
	});

	it('menor 2: quien se reactiva ve la liga desde su primera ronda, sin lecturas de más', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		for (const en of [liga, '']) {
			const t = await tournamentApi.createTournament('Fecha', 'BO3', en);
			await anotar(t.inviteCode, ['a', 'b', 'c', 'd', 'e']);
			await tournamentApi.setPlayerStatus(t.id, 'e', 'dropped');
			expect(await leerLigas(() => jugarRonda(t.id))).toEqual(en ? [`leagues/${liga}`] : []);
			if (en) expect((await verLiga(liga)).members).toEqual(['a', 'b', 'c', 'd']);
			// Quien ya jugó y se retira sigue viéndola.
			await tournamentApi.setPlayerStatus(t.id, 'd', 'dropped');
			await tournamentApi.setPlayerStatus(t.id, 'e', 'active');
			expect(await leerLigas(() => jugarRonda(t.id))).toEqual(en ? [`leagues/${liga}`] : []);
			if (en) {
				expect((await verLiga(liga)).members).toEqual(['a', 'b', 'c', 'd', 'e']);
				await si(getDoc(doc(comoNuevo('e'), 'leagues', liga)));
				como('juez');
			}
			// Nadie nuevo: no hace falta ni mirarla.
			expect(await leerLigas(() => jugarRonda(t.id))).toEqual([]);
		}
	});

	it('menor 3: las ligas de un extraño no se leen, y las de un conocido tienen tope sin esconder ninguna', async () => {
		const llenar = (quien: string, n: number) =>
			sinReglas(async (db) => {
				const b = writeBatch(db);
				// Van antes que cualquier id automático.
				for (let i = 0; i < n; i++) b.set(doc(db, `leagues/!${quien}${i}`), ligaNueva({ id: `!${quien}${i}`, createdBy: quien, members: ['a'] }));
				await b.commit();
			});
		const t = await terminado();
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		await leagueApi.addTournament(liga, t);
		await llenar('leo', 60);
		comoNuevo('a');
		expect(await leerLigas(() => inicio('a'))).toEqual([`leagues/${liga}`]);
		expect((await inicio('a')).ligas.map((l) => l.id)).toEqual([liga]);
		await llenar('juez', 60);
		// El tope, más la que faltaba. El torneo terminado estaba guardado en el celular.
		expect(await leerLigas(() => inicio('a'))).toHaveLength(21);
		expect((await inicio('a')).ligas.map((l) => l.id)).toEqual([liga]);
	});

	it('menor 4: unir a muchísimos anda hasta el tope, y después explica qué hacer', async () => {
		como('juez');
		const g = (i: number) => `g${String(i).padStart(19, '0')}`;
		const llena = (n: number) => ligaNueva({
			createdAt: FECHA,
			tournaments: Object.fromEntries(Array.from({ length: 50 }, (_, t) => [`t${t}`, entrada({ done: true, players: Array.from({ length: n / 50 }, (_, j) => ({ id: g((t * n) / 50 + j), name: 'Jugador', rank: j + 1, guest: true })) })]))
		});
		const uniones = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [g(i), 'u'.repeat(28)]));
		await sinReglas((db) => setDoc(doc(db, 'leagues/l'), llena(6400)));
		await leagueApi.setLinks('l', () => uniones(6400));
		await sinReglas((db) => setDoc(doc(db, 'leagues/l'), llena(10_000)));
		await expect(leagueApi.setLinks('l', () => uniones(10_000))).rejects.toThrow(/Sacá algún torneo/);
		await leagueApi.setLinks('l', () => uniones(3000));
		await expect(leagueApi.setLinks('l', () => uniones(3001))).rejects.toThrow(/Sacá algún torneo/);
		await leagueApi.setLinks('l', () => uniones(2999));
		expect(Object.keys((await verLiga('l')).links)).toHaveLength(2999);
	});

	it('menor 5: un torneo viejo que no dice en qué ronda terminó se puede sumar', async () => {
		como('juez');
		const liga = await leagueApi.createLeague({ name: 'Liga' });
		const t = await tournamentApi.createTournament('Vieja', 'BO3');
		await anotar(t.inviteCode, ['a', 'b', 'c', 'd', 'e']);
		await tournamentApi.setPlayerStatus(t.id, 'e', 'dropped');
		await tournamentApi.advanceRound(t.id, 0);
		await tournamentApi.completeTournament(t.id);
		await sinReglas((db) => updateDoc(doc(db, 'tournaments', t.id), { currentRound: deleteField(), currentRoundId: deleteField(), leagueId: null }));
		await leagueApi.addTournament(liga, t.id);
		expect((await verLiga(liga)).members).toEqual(['a', 'b', 'c', 'd']);
	});

	it('menor 6: con la liga abierta se entera de que un torneo terminó', async () => {
		como('juez');
		const t = await tournamentApi.createTournament('Fecha', 'BO3');
		await anotar(t.inviteCode, ['a', 'b']);
		await jugarRonda(t.id);
		como('a');
		const avisos: string[] = [];
		const seguidos = seguirTorneos((id, torneo, seguro) => void (seguro && avisos.push(`${id} ${torneo?.status}`)));
		seguidos.seguir([t.id]);
		await vi.waitFor(() => expect(avisos).toEqual([`${t.id} playing`]), 5000);
		seguidos.seguir([t.id]); // pedirlo de nuevo no lo lee otra vez
		como('juez');
		await tournamentApi.completeTournament(t.id);
		await vi.waitFor(() => expect(avisos).toEqual([`${t.id} playing`, `${t.id} completed`]), 5000);
		seguidos.seguir([]);
		await tournamentApi.deleteTournament(t.id);
		expect(avisos).toHaveLength(2);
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

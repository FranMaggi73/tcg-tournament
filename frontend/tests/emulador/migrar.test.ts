import { afterAll, beforeAll, expect, it } from 'vitest';
import { collection, collectionGroup, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { abrirEntorno, cerrarEntorno, email, sinReglas } from './entorno';
import { emailsPublicos, migrar } from '../../../scripts/migrar.mjs';

beforeAll(() => abrirEntorno('migrar'));
afterAll(cerrarEntorno);

/** Todo lo que hay guardado, para comparar antes y después. */
const foto = () => sinReglas(async (db) => {
	const grupos = ['users', 'tournaments', 'tournament_codes', 'players', 'registrations', 'rounds', 'matches', 'pedidos', 'participantes', 'cartas', 'items'];
	const listas = await Promise.all(grupos.map((g) => getDocs(collectionGroup(db, g))));
	return Object.fromEntries(listas.flatMap((s) => s.docs.map((d) => [d.ref.path, d.data()])));
});

it('simula sin escribir, migra, y repetirlo no cambia nada', async () => {
	const jugador = (id: string, uid: string, extra = {}) => ({ id, name: uid, email: email(uid), totalScore: 0, wins: 0, losses: 0, draws: 0, omw: 0, gw: 0, ogw: 0, status: 'active', hadBye: false, ...extra });
	await sinReglas(async (db) => {
		const poner = (ruta: string, datos: object) => setDoc(doc(db, ruta), datos);
		await poner('users/ana', { uid: 'ana', displayName: 'Ana', email: email('ana') });
		await poner('tournaments/ins', { id: 'ins', name: 'Inscripción', createdBy: 'juez', status: 'registration', currentRound: 0, totalRounds: 0, format: 'BO3', inviteCode: 'a1b2c3d4' });
		await poner('tournaments/ins/players/uuid-1', jugador('uuid-1', 'ana'));
		await poner('tournaments/ins/players/uuid-2', jugador('uuid-2', 'desconocida'));
		await poner('tournaments/fin', { id: 'fin', name: 'Terminado', createdBy: 'juez', status: 'completed', currentRound: 2, totalRounds: 0, format: 'BO3', inviteCode: 'b1b2c3d4' });
		await poner('tournaments/fin/players/uuid-3', jugador('uuid-3', 'ana', { totalScore: 6, wins: 2 }));
		await poner('tournaments/fin/players/uuid-4', jugador('uuid-4', 'leo'));
		await poner('tournaments/fin/rounds/r1', { id: 'r1', tournamentId: 'fin', roundNumber: 1, status: 'playing' });
		await poner('tournaments/fin/rounds/r1/matches/m1', { id: 'm1', roundId: 'r1', player1Id: 'uuid-3', player2Id: 'uuid-4', player1Score: 2, player2Score: 0, winnerId: 'uuid-3', status: 'completed' });
		// Empate viejo: pasa a doble derrota.
		await poner('tournaments/fin/rounds/r2', { id: 'r2', tournamentId: 'fin', roundNumber: 2, status: 'playing' });
		await poner('tournaments/fin/rounds/r2/matches/m2', { id: 'm2', roundId: 'r2', player1Id: 'uuid-3', player2Id: 'uuid-4', player1Score: 1, player2Score: 1, winnerId: '', status: 'completed' });
		await poner('tournaments/borrado/players/uuid-5', jugador('uuid-5', 'leo', { name: 'leo@example.com' }));
		// Jugador viejo sin nombre: antes cortaba la migración.
		const { name: _, ...sinNombre } = jugador('uuid-6', 'leo');
		await poner('tournaments/ins/players/uuid-6', sinNombre);
		await poner('users/leo', { uid: 'leo', displayName: 'leo@example.com', photoURL: `https://x/${'a'.repeat(3000)}` });
		await poner('users/mia', { uid: 'mia', photoURL: 'https://x/y.jpg' });
		// Pedidos viejos, uno de ellos ya eliminado a medias: la migración no los toca.
		await poner('pedidos/borrado/participantes/leo', { uid: 'leo', nombre: 'Leo', email: email('leo') });
		await poner('pedidos/p', { id: 'p', nombre: 'P', organizadorId: 'org', estado: 'cerrado' });
		await poner('pedidos/p/participantes/ana', { uid: 'ana', nombre: 'ana@example.com', email: email('ana') });
		await poner('pedidos/p/participantes/ana/cartas/c', { id: 'c' });
		await poner('notificaciones_pedido/ana/items/x', { pedidoId: 'p', tipo: 'cobro' });
	});
	const { initializeApp } = await import('firebase-admin/app' as string);
	const { getFirestore } = await import('firebase-admin/firestore' as string);
	const db = getFirestore(initializeApp({ projectId: 'demo-migrar' }));
	const auth = { listUsers: async () => ({ users: ['ana', 'leo', 'mia'].map((uid) => ({ uid, email: email(uid), displayName: uid === 'mia' ? 'Mia de Google' : undefined })) }) };
	const correr = (opciones = {}) => migrar({ db, auth, log: () => {}, ...opciones });

	const antes = await foto();
	const pedidos = (todo: Record<string, unknown>) => Object.fromEntries(Object.entries(todo).filter(([ruta]) => /^(pedidos|notificaciones_pedido)\//.test(ruta)));
	expect(Object.keys(pedidos(antes))).toHaveLength(5);
	expect(Object.keys(await correr({ borrarHuerfanos: true })).length).toBeGreaterThan(5);
	expect(await foto()).toEqual(antes);
	// Los de pedidos no cuentan: las reglas no dejan leerlos (está probado en reglas.test.ts).
	expect((await emailsPublicos(db)).sort()).toEqual(['tournaments/borrado/players/uuid-5', 'tournaments/fin/players/uuid-3', 'tournaments/fin/players/uuid-4', 'tournaments/ins/players/uuid-1', 'tournaments/ins/players/uuid-2', 'tournaments/ins/players/uuid-6', 'users/ana', 'users/leo']);

	await correr({ aplicar: true });
	const despues = await foto();
	// Sin --borrar-huerfanos los restos siguen, pero sin emails.
	expect(despues['tournaments/borrado/players/uuid-5']).toMatchObject({ id: 'uuid-5', name: 'leo' });
	expect(pedidos(despues)).toEqual(pedidos(antes));
	expect(await emailsPublicos(db)).toEqual([]);
	expect(Object.entries(despues).filter(([ruta, d]) => !ruta.includes('/registrations/') && !ruta.startsWith('pedidos/') && JSON.stringify(d).includes('@example.com'))).toEqual([]);
	expect(despues['tournaments/ins/players/leo']).toMatchObject({ uid: 'leo', name: 'Jugador' });
	expect(despues['users/leo']).toEqual({ uid: 'leo', displayName: 'leo', photoURL: null });
	expect(despues['users/mia']).toEqual({ uid: 'mia', displayName: 'Mia de Google', photoURL: 'https://x/y.jpg' });
	expect(despues['users/ana']).not.toHaveProperty('email');
	expect(despues['tournament_codes/a1b2c3d4']).toEqual({ tournamentId: 'ins', createdBy: 'juez' });
	expect(despues['tournaments/ins']).not.toHaveProperty('inviteCode');
	expect(despues['tournaments/ins/players/uuid-1']).toBeUndefined();
	expect(despues['tournaments/ins/players/ana']).toMatchObject({ id: 'ana', uid: 'ana' });
	expect(despues['tournaments/ins/players/uuid-2']).toMatchObject({ uid: '' });
	expect(despues['tournaments/ins/registrations/ana']).toMatchObject({ email: email('ana'), code: 'a1b2c3d4' });
	expect(despues['tournaments/fin']).toMatchObject({ currentRoundId: 'r2', totalRounds: 2 });
	expect(despues['tournaments/fin/rounds/r1']).toMatchObject({ pending: 0, status: 'completed' });
	expect(despues['tournaments/fin/players/uuid-3']).toMatchObject({ uid: 'ana', totalScore: 3, wins: 1, losses: 1, lostRoundsSquared: 4, rank: 1 });
	expect(despues['tournaments/fin/players/uuid-4']).toMatchObject({ totalScore: 0, wins: 0, losses: 2, lostRoundsSquared: 5, rank: 2 });
	for (const campo of ['draws', 'omw', 'gw', 'ogw']) expect(despues['tournaments/fin/players/uuid-3']).not.toHaveProperty(campo);

	await correr({ aplicar: true, borrarHuerfanos: true });
	const final = await foto();
	expect(final['tournaments/borrado/players/uuid-5']).toBeUndefined();
	expect(pedidos(final)).toEqual(pedidos(antes));
	const publicos = Object.entries(final).filter(([ruta]) => !ruta.includes('/registrations/') && !ruta.startsWith('pedidos/'));
	expect(JSON.stringify(publicos)).not.toContain('@example.com');
	expect(await correr({ aplicar: true })).toEqual({});
	expect((await sinReglas(async (d) => getDoc(doc(collection(d, 'tournaments'), 'ins')))).exists()).toBe(true);
});

it('si un dato no sirve, el error dice en qué documento y campo, sin emails, al simular y al aplicar', async () => {
	const { getApps } = await import('firebase-admin/app' as string);
	const { getFirestore } = await import('firebase-admin/firestore' as string);
	const db = getFirestore(getApps()[0]);
	const auth = { listUsers: async () => ({ users: [] }) };
	const falla = (opciones = {}) => migrar({ db, auth, log: () => {}, ...opciones }).then(() => '', (e: Error) => `${e.message} ${e.cause ?? ''}`);
	expect(await falla()).toBe('');

	await sinReglas((d) => setDoc(doc(d, 'tournaments/malo'), { id: 'malo', name: email('ana'), status: 'registration', currentRound: 0, format: 'BO3', inviteCode: 'mal23456' }));
	for (const aplicar of [false, true]) {
		const mensaje = await falla({ aplicar });
		expect(mensaje).toContain('tournaments/malo');
		expect(mensaje).toContain('«createdBy»');
		expect(mensaje).not.toContain('@');
	}
	await sinReglas((d) => setDoc(doc(d, 'tournaments/malo'), { createdBy: 'juez' }, { merge: true }));
	expect(await falla({ aplicar: true })).toBe('');

	// Un error que no viene de un campo también dice el documento, y tapa los emails de su texto.
	const rota = { collection: (n: string) => (n === 'users' ? { get: async () => ({ docs: [{ ref: { path: 'users/raro' }, data: () => { throw new Error(`dato raro de ${email('ana')}`); } }] }) } : db.collection(n)) };
	expect(await migrar({ db: rota, auth, log: () => {} }).catch((e: Error) => e.message)).toBe('En el documento users/raro: dato raro de [email]');
});

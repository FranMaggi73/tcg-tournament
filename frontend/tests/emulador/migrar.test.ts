import { afterAll, beforeAll, expect, it } from 'vitest';
import { collection, collectionGroup, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { abrirEntorno, cerrarEntorno, email, sinReglas } from './entorno';
import { migrar } from '../../../scripts/migrar.mjs';

beforeAll(() => abrirEntorno('migrar'));
afterAll(cerrarEntorno);

/** Todo lo que hay guardado, para comparar antes y después. */
const foto = () => sinReglas(async (db) => {
	const grupos = ['users', 'tournaments', 'tournament_codes', 'players', 'registrations', 'rounds', 'matches', 'pedidos', 'pedido_codes', 'participantes'];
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
		await poner('tournaments/fin', { id: 'fin', name: 'Terminado', createdBy: 'juez', status: 'completed', currentRound: 1, totalRounds: 0, format: 'BO3', inviteCode: 'b1b2c3d4' });
		await poner('tournaments/fin/players/uuid-3', jugador('uuid-3', 'ana', { totalScore: 6, wins: 2 }));
		await poner('tournaments/fin/players/uuid-4', jugador('uuid-4', 'leo'));
		await poner('tournaments/fin/rounds/r1', { id: 'r1', tournamentId: 'fin', roundNumber: 1, status: 'playing' });
		await poner('tournaments/fin/rounds/r1/matches/m1', { id: 'm1', roundId: 'r1', player1Id: 'uuid-3', player2Id: 'uuid-4', player1Score: 2, player2Score: 0, winnerId: 'uuid-3', status: 'completed' });
		await poner('tournaments/borrado/players/uuid-5', jugador('uuid-5', 'leo'));
		await poner('pedidos/p', { id: 'p', nombre: 'P', vendedor: 'V', organizadorId: 'org', estado: 'cerrado', inviteCode: 'c1b2c3d4' });
		await poner('pedidos/p/participantes/ana', { uid: 'ana', nombre: 'ana@example.com', email: '', fcmToken: null, abono: 10, listo: true });
	});
	const { initializeApp } = await import('firebase-admin/app' as string);
	const { getFirestore } = await import('firebase-admin/firestore' as string);
	const db = getFirestore(initializeApp({ projectId: 'demo-migrar' }));
	const auth = { listUsers: async () => ({ users: ['ana', 'leo'].map((uid) => ({ uid, email: email(uid) })) }) };
	const correr = (opciones = {}) => migrar({ db, auth, log: () => {}, ...opciones });

	const antes = await foto();
	expect(Object.keys(await correr({ borrarHuerfanos: true })).length).toBeGreaterThan(5);
	expect(await foto()).toEqual(antes);

	await correr({ aplicar: true });
	const despues = await foto();
	expect(despues['tournaments/borrado/players/uuid-5']).toBeDefined();
	expect(despues['users/ana']).not.toHaveProperty('email');
	expect(despues['tournament_codes/a1b2c3d4']).toEqual({ tournamentId: 'ins', createdBy: 'juez' });
	expect(despues['tournaments/ins']).not.toHaveProperty('inviteCode');
	expect(despues['tournaments/ins/players/uuid-1']).toBeUndefined();
	expect(despues['tournaments/ins/players/ana']).toMatchObject({ id: 'ana', uid: 'ana' });
	expect(despues['tournaments/ins/players/uuid-2']).toMatchObject({ uid: '' });
	expect(despues['tournaments/ins/registrations/ana']).toMatchObject({ email: email('ana'), code: 'a1b2c3d4' });
	expect(despues['tournaments/fin']).toMatchObject({ currentRoundId: 'r1', totalRounds: 1 });
	expect(despues['tournaments/fin/rounds/r1']).toMatchObject({ pending: 0, status: 'completed' });
	expect(despues['tournaments/fin/players/uuid-3']).toMatchObject({ uid: 'ana', totalScore: 3, wins: 1 });
	expect(despues['pedido_codes/c1b2c3d4']).toMatchObject({ pedidoId: 'p', estado: 'cerrado' });
	expect(despues['pedidos/p/participantes/ana']).toEqual({ uid: 'ana', nombre: 'ana', abono: 10, listo: true });

	await correr({ aplicar: true, borrarHuerfanos: true });
	const final = await foto();
	expect(final['tournaments/borrado/players/uuid-5']).toBeUndefined();
	const publicos = Object.entries(final).filter(([ruta]) => !ruta.includes('/registrations/'));
	expect(JSON.stringify(publicos)).not.toContain('@example.com');
	expect(await correr({ aplicar: true })).toEqual({});
	expect((await sinReglas(async (d) => getDoc(doc(collection(d, 'tournaments'), 'ins')))).exists()).toBe(true);
});

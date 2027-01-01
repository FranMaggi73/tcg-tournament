// Permisos: qué deja hacer Firestore y qué no, hablando directo con la base como lo haría un atacante.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
	collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore
} from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, email, sinReglas } from './entorno';

let env: RulesTestEnvironment;
const no = assertFails;
const si = assertSucceeds;
const juez = () => base('juez');
const ana = () => base('ana');
const leo = () => base('leo');
const nadie = () => base(null);

const DIA = 86_400_000;
const CEROS = { totalScore: 0, wins: 0, losses: 0, opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, status: 'active', hadBye: false };
const jugador = (id: string, extra = {}) => ({ id, uid: id, name: id, ...CEROS, ...extra });
const partida = (id: string, p1: string, p2: string, extra = {}) => ({ id, roundId: 'r1', player1Id: p1, player2Id: p2, player1Score: 0, player2Score: 0, winnerId: '', status: 'scheduled', ...extra });
const torneo = (extra = {}) => ({ id: 't', name: 'T', createdBy: 'juez', date: new Date(), status: 'registration', currentRound: 0, currentRoundId: '', totalRounds: 0, format: 'BO3', ...extra });
const pedido = (extra = {}) => ({ id: 'p', nombre: 'P', vendedor: 'V', organizadorId: 'org', estado: 'abierto', costoEnvio: 0, tracking: '', courier: '', inviteCode: 'pedido22', creadoEn: new Date(), ...extra });
const miembro = (uid: string, extra = {}) => ({ uid, nombre: uid, abono: 0, listo: false, codigo: 'pedido22', totalCartas: 0, ...extra });
const carta = (extra = {}) => ({ id: 'c', nombre: 'Kuriboh', imagen: 'https://images.ygoprodeck.com/images/cards_small/1.jpg', cardId: 1, cantidad: 3, precioUnitario: 0.1, subtotal: 3 * 0.1, rareza: 'Common', ...extra });

beforeAll(async () => { env = await abrirEntorno('reglas'); });
afterAll(cerrarEntorno);
beforeEach(async () => {
	await env.clearFirestore();
	await sinReglas(async (db) => {
		const b = writeBatch(db);
		for (const uid of ['juez', 'ana', 'leo', 'org']) b.set(doc(db, 'users', uid), { uid, displayName: uid, photoURL: null, updatedAt: new Date() });
		b.set(doc(db, 'tournaments/t'), torneo());
		b.set(doc(db, 'tournament_codes/torneo22'), { tournamentId: 't', createdBy: 'juez' });
		b.set(doc(db, 'friendships/vieja'), { id: 'vieja', user1Id: 'juez', user2Id: 'ana', status: 'accepted', createdAt: new Date(), expiresAt: new Date() });
		b.set(doc(db, 'friendships/vieja2'), { id: 'vieja2', user1Id: 'ana', user2Id: 'org', status: 'accepted', createdAt: new Date(), expiresAt: new Date() });
		b.set(doc(db, 'pedidos/p'), pedido());
		b.set(doc(db, 'pedido_codes/pedido22'), { pedidoId: 'p', organizadorId: 'org', nombre: 'P', vendedor: 'V', estado: 'abierto' });
		b.set(doc(db, 'pedidos/p/participantes/org'), miembro('org'));
		b.set(doc(db, 'pedidos/p/participantes/ana'), miembro('ana', { totalCartas: 1 }));
		b.set(doc(db, 'pedidos/p/participantes/ana/cartas/c'), carta());
		await b.commit();
	});
});
const poner = (ruta: string, datos: object) => sinReglas((db) => updateDoc(doc(db, ruta), datos));
/** Torneo en la ronda 1, con una partida sin jugar y un BYE. */
async function enJuego(pending = 1) {
	await sinReglas(async (db) => {
		const b = writeBatch(db);
		b.update(doc(db, 'tournaments/t'), { status: 'playing', currentRound: 1, currentRoundId: 'r1', totalRounds: 2 });
		for (const id of ['ana', 'leo', 'mia']) b.set(doc(db, 'tournaments/t/players', id), jugador(id));
		b.set(doc(db, 'tournaments/t/rounds/r1'), { id: 'r1', tournamentId: 't', roundNumber: 1, status: 'playing', createdAt: new Date(), pending, version: 0 });
		b.set(doc(db, 'tournaments/t/rounds/r1/matches/m1'), partida('m1', 'ana', 'leo'));
		b.set(doc(db, 'tournaments/t/rounds/r1/matches/m2'), partida('m2', 'mia', 'BYE', { winnerId: 'mia', status: 'completed' }));
		await b.commit();
	});
}

describe('perfiles', () => {
	it('cada uno edita el suyo, sin email, y no se pueden listar', async () => {
		await si(getDoc(doc(leo(), 'users/ana')));
		await no(getDoc(doc(nadie(), 'users/ana')));
		await no(getDocs(collection(leo(), 'users')));
		await si(updateDoc(doc(ana(), 'users/ana'), { bio: 'hola' }));
		await no(updateDoc(doc(leo(), 'users/ana'), { bio: 'hola' }));
		await no(updateDoc(doc(ana(), 'users/ana'), { email: email('ana') }));
		await no(setDoc(doc(base('nuevo'), 'users/nuevo'), { uid: 'nuevo', displayName: 'N', photoURL: null, email: 'x@x', updatedAt: new Date() }));
		await si(setDoc(doc(base('nuevo'), 'users/nuevo'), { uid: 'nuevo', displayName: 'N', photoURL: null, updatedAt: new Date() }));
	});
	it('la foto viene solo de Google y la fecha es una fecha', async () => {
		const ref = doc(ana(), 'users/ana');
		for (const photoURL of ['http://x/y.jpg', 'javascript:alert(1)', 'data:image/png;base64,AA', `https://lh3.googleusercontent.com/${'a'.repeat(2000)}`, 5, 'https://otro.com/x.jpg', 'http://lh3.googleusercontent.com/a', 'https://lh3.googleusercontent.com.otro.com/a', 'https://otro.com/https://lh3.googleusercontent.com/a', 'https://lh3xgoogleusercontent.com/a', 'https://lh3.googleusercontent.com@otro.com/a']) await no(updateDoc(ref, { photoURL }));
		for (const photoURL of ['https://lh3.googleusercontent.com/a/x=s96-c', '', null]) await si(updateDoc(ref, { photoURL }));
		for (const updatedAt of ['x'.repeat(1000), { a: 1 }, 5, null]) await no(updateDoc(ref, { updatedAt }));
		await si(updateDoc(ref, { updatedAt: new Date() }));
		await no(setDoc(doc(base('nuevo'), 'users/nuevo'), { uid: 'nuevo', displayName: 'N', photoURL: null, updatedAt: 'hoy' }));
	});
	it('un perfil viejo con foto de otro sitio se puede editar, pero no cambiarla por otra así', async () => {
		const ref = doc(ana(), 'users/ana');
		await poner('users/ana', { photoURL: 'https://otro.com/x.jpg' });
		await si(updateDoc(ref, { bio: 'hola', updatedAt: new Date() }));
		await no(updateDoc(ref, { photoURL: 'https://otro.com/y.jpg' }));
		await si(updateDoc(ref, { photoURL: null, bio: 'chau' }));
		await no(updateDoc(ref, { photoURL: 'https://otro.com/x.jpg' }));
	});
	it('un perfil viejo sin nombre y con una foto larguísima no queda trabado', async () => {
		await sinReglas((db) => setDoc(doc(db, 'users/ana'), { uid: 'ana', email: email('ana'), photoURL: `http://x/${'a'.repeat(3000)}`, updatedAt: 'ayer' }));
		await si(updateDoc(doc(ana(), 'users/ana'), { email: deleteField() }));
		await si(updateDoc(doc(ana(), 'users/ana'), { bio: 'hola', updatedAt: new Date() }));
		await si(updateDoc(doc(ana(), 'users/ana'), { displayName: 'Ana' }));
	});
	it('un perfil viejo con email se puede editar y limpiar', async () => {
		await poner('users/ana', { email: email('ana') });
		await si(updateDoc(doc(ana(), 'users/ana'), { bio: 'x' }));
		await no(updateDoc(doc(ana(), 'users/ana'), { email: 'otro@x' }));
		await si(updateDoc(doc(ana(), 'users/ana'), { email: deleteField() }));
	});
});

describe('torneos', () => {
	const nuevo = (extra = {}) => torneo({ id: 'n', createdBy: 'ana', date: serverTimestamp(), ...extra });
	it('se crea a nombre propio, vacío y en inscripción', async () => {
		await si(setDoc(doc(ana(), 'tournaments/n'), nuevo()));
		for (const malo of [{ createdBy: 'leo' }, { status: 'playing' }, { currentRound: 3 }, { format: 'BO5' }, { name: '' }, { inviteCode: 'aaaabbbb' }, { deleting: true }]) {
			await no(setDoc(doc(ana(), 'tournaments/n2'), nuevo({ id: 'n2', ...malo })));
		}
		await no(setDoc(doc(nadie(), 'tournaments/n3'), nuevo({ id: 'n3' })));
	});
	it('sin sesión no se lee nada, y nadie lista torneos ajenos', async () => {
		await no(getDoc(doc(nadie(), 'tournaments/t')));
		await no(getDocs(collection(nadie(), 'tournaments/t/players')));
		await no(getDocs(collectionGroup(nadie(), 'players')));
		await si(getDoc(doc(leo(), 'tournaments/t')));
		await no(getDocs(collection(leo(), 'tournaments')));
		await si(getDocs(query(collection(juez(), 'tournaments'), where('createdBy', '==', 'juez'))));
		await no(getDocs(query(collection(leo(), 'tournaments'), where('createdBy', '==', 'juez'))));
	});
	it('cada uno busca solo sus torneos; adentro de un torneo se ven los jugadores', async () => {
		await enJuego();
		await no(getDocs(collectionGroup(leo(), 'players')));
		await no(getDocs(query(collectionGroup(leo(), 'players'), where('uid', '==', 'ana'))));
		await no(getDocs(query(collectionGroup(leo(), 'players'), where('name', '==', 'leo'))));
		await no(getDocs(query(collectionGroup(juez(), 'players'), where('uid', '==', ''))));
		expect((await si(getDocs(query(collectionGroup(leo(), 'players'), where('uid', '==', 'leo'))))).size).toBe(1);
		expect((await si(getDocs(collection(leo(), 'tournaments/t/players')))).size).toBe(3);
		await si(getDoc(doc(leo(), 'tournaments/t/players/ana')));
	});
	it('solo el juez lo cambia, y solo con pasos válidos', async () => {
		await no(updateDoc(doc(leo(), 'tournaments/t'), { name: 'Hackeado' }));
		await si(updateDoc(doc(juez(), 'tournaments/t'), { name: 'Otro', format: 'BO1' }));
		await no(updateDoc(doc(juez(), 'tournaments/t'), { createdBy: 'leo' }));
		await no(updateDoc(doc(juez(), 'tournaments/t'), { status: 'completed' }));
		await no(updateDoc(doc(juez(), 'tournaments/t'), { currentRound: 1 }));
		await si(updateDoc(doc(juez(), 'tournaments/t'), { status: 'playing' }));
		await no(updateDoc(doc(juez(), 'tournaments/t'), { name: 'Tarde' }));
		await no(updateDoc(doc(juez(), 'tournaments/t'), { format: 'BO3' }));
	});
	it('no se borra en curso, ni sin haberlo marcado antes', async () => {
		await no(deleteDoc(doc(juez(), 'tournaments/t')));
		await no(updateDoc(doc(leo(), 'tournaments/t'), { deleting: true }));
		await si(updateDoc(doc(juez(), 'tournaments/t'), { deleting: true }));
		await no(deleteDoc(doc(leo(), 'tournaments/t')));
		await si(deleteDoc(doc(juez(), 'tournaments/t')));
		await sinReglas((db) => setDoc(doc(db, 'tournaments/t'), torneo({ status: 'playing' })));
		await no(updateDoc(doc(juez(), 'tournaments/t'), { deleting: true }));
	});
	it('los códigos no se listan, no se pisan y solo los crea el juez', async () => {
		await si(getDoc(doc(leo(), 'tournament_codes/torneo22')));
		await no(getDoc(doc(nadie(), 'tournament_codes/torneo22')));
		await no(getDocs(collection(leo(), 'tournament_codes')));
		await no(getDocs(query(collection(leo(), 'tournament_codes'), where('tournamentId', '==', 't'))));
		await si(getDocs(query(collection(juez(), 'tournament_codes'), where('createdBy', '==', 'juez'))));
		await no(setDoc(doc(leo(), 'tournament_codes/leoleo22'), { tournamentId: 't', createdBy: 'leo' }));
		await no(setDoc(doc(juez(), 'tournament_codes/torneo22'), { tournamentId: 't', createdBy: 'juez' }));
		await no(setDoc(doc(juez(), 'tournament_codes/corto'), { tournamentId: 't', createdBy: 'juez' }));
		await no(deleteDoc(doc(leo(), 'tournament_codes/torneo22')));
	});
});

describe('inscripción', () => {
	function anotar(db: Firestore, uid: string, extra = {}, registro: object | null = {}) {
		const b = writeBatch(db);
		b.set(doc(db, 'tournaments/t/players', uid), jugador(uid, extra));
		if (registro) b.set(doc(db, 'tournaments/t/registrations', uid), { uid, email: email(uid), code: 'torneo22', createdAt: serverTimestamp(), ...registro });
		return b.commit();
	}
	it('con el código se entra una sola vez', async () => {
		await si(anotar(ana(), 'ana'));
		await no(anotar(ana(), 'ana'));
		await no(setDoc(doc(ana(), 'tournaments/t/players/ana2'), jugador('ana2', { uid: 'ana' })));
	});
	it('no se entra sin código, con uno falso o con email ajeno', async () => {
		await no(anotar(ana(), 'ana', {}, null));
		await no(anotar(ana(), 'ana', {}, { code: 'falso222' }));
		await no(anotar(ana(), 'ana', {}, { email: email('leo') }));
		await sinReglas((db) => setDoc(doc(db, 'tournament_codes/deotro22'), { tournamentId: 'otro', createdBy: 'leo' }));
		await no(anotar(ana(), 'ana', {}, { code: 'deotro22' }));
		await no(anotar(nadie(), 'ana'));
	});
	it('no se entra con puntos, dropeado, con email público ni a nombre de otro', async () => {
		for (const malo of [{ totalScore: 9 }, { wins: 1 }, { opponentWinPct: 1 }, { rank: 1 }, { lostRoundsSquared: 1 }, { draws: 0 }, { hadBye: true }, { status: 'dropped' }, { email: email('ana') }, { uid: 'leo' }, { name: '' }, { name: 'x'.repeat(61) }]) {
			await no(anotar(ana(), 'ana', malo));
		}
		await no(anotar(ana(), 'leo'));
	});
	it('no se entra con la inscripción cerrada o el torneo borrándose', async () => {
		await poner('tournaments/t', { deleting: true });
		await no(anotar(ana(), 'ana'));
		for (const status of ['playing', 'completed']) {
			await poner('tournaments/t', { status, deleting: false });
			await no(anotar(ana(), 'ana'));
			await no(setDoc(doc(juez(), 'tournaments/t/players/juez'), jugador('juez')));
		}
	});
	it('el juez se anota y agrega gente sin cuenta, pero no anota a otra cuenta', async () => {
		await si(setDoc(doc(juez(), 'tournaments/t/players/juez'), jugador('juez')));
		const ref = doc(collection(juez(), 'tournaments/t/players'));
		await si(setDoc(ref, jugador(ref.id, { uid: '', name: 'Invitado' })));
		await no(setDoc(doc(juez(), 'tournaments/t/players/ana'), jugador('ana')));
		await no(setDoc(doc(juez(), 'tournaments/t/players/ana'), jugador('ana', { uid: '' })));
		const ajeno = doc(collection(leo(), 'tournaments/t/players'));
		await no(setDoc(ajeno, jugador(ajeno.id, { uid: '' })));
	});
	it('un jugador no puede tocar a nadie, ni a sí mismo; el juez saca gente solo en la inscripción', async () => {
		await anotar(ana(), 'ana');
		for (const db of [ana(), leo()]) {
			await no(updateDoc(doc(db, 'tournaments/t/players/ana'), { totalScore: 30 }));
			await no(updateDoc(doc(db, 'tournaments/t/players/ana'), { name: 'X' }));
			await no(deleteDoc(doc(db, 'tournaments/t/players/ana')));
		}
		await no(updateDoc(doc(juez(), 'tournaments/t/players/ana'), { uid: 'leo' }));
		await poner('tournaments/t', { status: 'playing' });
		await no(deleteDoc(doc(juez(), 'tournaments/t/players/ana')));
		await poner('tournaments/t', { status: 'registration' });
		await si(deleteDoc(doc(juez(), 'tournaments/t/players/ana')));
	});
	it('el email solo lo ven el juez y esa persona', async () => {
		await anotar(ana(), 'ana');
		await si(getDoc(doc(ana(), 'tournaments/t/registrations/ana')));
		await si(getDocs(collection(juez(), 'tournaments/t/registrations')));
		await no(getDoc(doc(leo(), 'tournaments/t/registrations/ana')));
		await no(getDocs(collection(leo(), 'tournaments/t/registrations')));
		await no(getDocs(collectionGroup(leo(), 'registrations')));
		const publico = await getDocs(collection(leo(), 'tournaments/t/players'));
		expect(publico.size).toBe(1);
		expect(publico.docs.map((d) => Object.keys(d.data())).flat()).not.toContain('email');
	});
});

describe('rondas y resultados', () => {
	const M1 = 'tournaments/t/rounds/r1/matches/m1';
	function resultado(db: Firestore, a: number, b: number, extra = {}, ronda: object | null = {}) {
		const lote = writeBatch(db);
		lote.update(doc(db, M1), { player1Score: a, player2Score: b, winnerId: a > b ? 'ana' : b > a ? 'leo' : '', status: 'completed', ...extra });
		if (ronda) lote.update(doc(db, 'tournaments/t/rounds/r1'), { pending: 0, version: increment(1), status: 'completed', ...ronda });
		return lote.commit();
	}
	function avanzar(db: Firestore, n: number, extra: { torneo?: object; ronda?: object; partida?: object } = {}) {
		const id = `r${n}`;
		const b = writeBatch(db);
		b.update(doc(db, 'tournaments/t'), { currentRound: n, currentRoundId: id, totalRounds: 2, ...extra.torneo });
		b.set(doc(db, 'tournaments/t/rounds', id), { id, tournamentId: 't', roundNumber: n, status: 'playing', createdAt: serverTimestamp(), pending: 1, version: 0, ...extra.ronda });
		b.set(doc(db, 'tournaments/t/rounds', id, 'matches/x'), partida('x', 'ana', 'mia', { roundId: id, ...extra.partida }));
		return b.commit();
	}
	it('solo el juez carga resultados, y solo los que valen para el formato', async () => {
		await enJuego();
		await no(resultado(ana(), 2, 0));
		for (const [a, b] of [[3, 0], [2, 2], [-1, 2], [1.5, 1]]) await no(resultado(juez(), a, b));
		await no(resultado(juez(), 2, 0, { winnerId: 'leo' }));
		await no(resultado(juez(), 2, 0, { player1Id: 'mia' }));
		await no(resultado(juez(), 2, 0, {}, null));
		await no(resultado(juez(), 2, 0, {}, { pending: 1 }));
		await si(resultado(juez(), 2, 0));
		// Doble derrota: sin ganador, con cualquier marcador en el que nadie llegó a dos duelos.
		for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) await si(resultado(juez(), a, b, { winnerId: '' }));
		for (const [a, b] of [[2, 0], [2, 1], [1, 2], [0, 2], [2, 2]]) await no(resultado(juez(), a, b, { winnerId: '' }));
		// Nadie gana con un solo duelo.
		await no(resultado(juez(), 1, 0));
		await no(resultado(juez(), 0, 1));
		await poner('tournaments/t', { format: 'BO1' });
		await no(resultado(juez(), 1, 1, { winnerId: '' }));
		await no(resultado(juez(), 1, 0, { winnerId: '' }));
		await no(resultado(juez(), 2, 0));
		await si(resultado(juez(), 0, 0, { winnerId: '' }));
		await si(resultado(juez(), 0, 1));
		await poner('tournaments/t', { status: 'completed' });
		await no(resultado(juez(), 1, 0));
	});
	it('un BYE no se puede editar, y nadie crea ni borra partidas sueltas', async () => {
		await enJuego();
		const b = writeBatch(juez());
		b.update(doc(juez(), 'tournaments/t/rounds/r1/matches/m2'), { player1Score: 0, player2Score: 2, winnerId: 'BYE' });
		b.update(doc(juez(), 'tournaments/t/rounds/r1'), { version: 1, pending: 1 });
		await no(b.commit());
		for (const db of [juez(), ana()]) {
			await no(setDoc(doc(db, 'tournaments/t/rounds/r1/matches/z'), partida('z', 'ana', 'mia')));
			await no(deleteDoc(doc(db, M1)));
			await no(deleteDoc(doc(db, 'tournaments/t/rounds/r1')));
			await no(setDoc(doc(db, 'tournaments/t/rounds/rx'), { id: 'rx', tournamentId: 't', roundNumber: 2, status: 'playing', createdAt: serverTimestamp(), pending: 0, version: 0 }));
		}
	});
	it('avanza de a una ronda, sin pendientes y sin haber finalizado', async () => {
		await enJuego();
		await no(avanzar(juez(), 2));
		await poner('tournaments/t/rounds/r1', { pending: 0 });
		await no(avanzar(ana(), 2));
		await no(avanzar(juez(), 3));
		await no(avanzar(juez(), 2, { ronda: { roundNumber: 5 } }));
		await no(avanzar(juez(), 2, { partida: { status: 'completed', winnerId: 'ana', player1Score: 2 } }));
		await no(avanzar(juez(), 2, { partida: { player2Id: 'ana' } }));
		await no(avanzar(juez(), 2, { partida: { player2Id: 'BYE' } }));
		await poner('tournaments/t', { status: 'completed' });
		await no(avanzar(juez(), 2));
		await poner('tournaments/t', { status: 'playing' });
		await si(avanzar(juez(), 2));
		await no(avanzar(juez(), 2));
	});
	it('volver atrás exige borrar la ronda, y solo lo hace el juez', async () => {
		await enJuego();
		const volver = (db: Firestore, borrarRonda = true) => {
			const b = writeBatch(db);
			b.update(doc(db, 'tournaments/t'), { currentRound: 0, currentRoundId: '', status: 'registration', totalRounds: 0 });
			for (const m of ['m1', 'm2']) b.delete(doc(db, 'tournaments/t/rounds/r1/matches', m));
			if (borrarRonda) b.delete(doc(db, 'tournaments/t/rounds/r1'));
			return b.commit();
		};
		await no(volver(ana()));
		await no(volver(juez(), false));
		await si(volver(juez()));
	});
	it('los puntos solo los guarda el juez, en curso y con números que cierran', async () => {
		await enJuego();
		const fila = { totalScore: 3, wins: 1, losses: 1, opponentWinPct: 66.7, opponentOpponentWinPct: 50, lostRoundsSquared: 4, rank: 2, hadBye: false };
		const ref = (db: Firestore) => doc(db, 'tournaments/t/players/ana');
		await no(updateDoc(ref(ana()), fila));
		await no(updateDoc(ref(juez()), { ...fila, totalScore: 30 }));
		// Ya no hay punto por empate.
		await no(updateDoc(ref(juez()), { ...fila, totalScore: 4 }));
		await no(updateDoc(ref(juez()), { ...fila, draws: 1 }));
		await no(updateDoc(ref(juez()), { ...fila, opponentWinPct: 100.1 }));
		await si(updateDoc(ref(juez()), fila));
		await no(updateDoc(ref(ana()), { status: 'dropped' }));
		await no(updateDoc(ref(juez()), { status: 'campeon' }));
		await si(updateDoc(ref(juez()), { status: 'dropped' }));
		await poner('tournaments/t', { status: 'completed' });
		await no(updateDoc(ref(juez()), { ...fila, wins: 2, totalScore: 6 }));
		await no(updateDoc(ref(juez()), { status: 'active' }));
	});
});

describe('amistades', () => {
	const pedir = (db: Firestore, extra = {}, id = 'ana_leo') => setDoc(doc(db, 'friendships', id), { id, user1Id: 'ana', user2Id: 'leo', status: 'pending', createdAt: serverTimestamp(), expiresAt: new Date(Date.now() + DIA), ...extra });
	it('se pide a nombre propio, a alguien que existe y una sola vez', async () => {
		await no(pedir(leo()));
		await no(pedir(ana(), { status: 'accepted' }));
		await no(pedir(ana(), {}, 'otroid'));
		await no(pedir(ana(), { user2Id: 'fantasma' }, 'ana_fantasma'));
		await no(pedir(ana(), { user2Id: 'ana' }, 'ana_ana'));
		await no(pedir(ana(), { expiresAt: new Date(Date.now() + 30 * DIA) }));
		await si(pedir(ana()));
		await no(pedir(ana()));
	});
	it('solo acepta quien la recibe, sin cambiar nada más', async () => {
		await pedir(ana());
		const ref = (db: Firestore) => doc(db, 'friendships/ana_leo');
		await no(updateDoc(ref(ana()), { status: 'accepted' }));
		await no(updateDoc(ref(juez()), { status: 'accepted' }));
		await no(updateDoc(ref(leo()), { status: 'accepted', user1Id: 'juez' }));
		await no(updateDoc(ref(leo()), { status: 'otra' }));
		await si(updateDoc(ref(leo()), { status: 'accepted' }));
		await no(updateDoc(ref(leo()), { status: 'declined' }));
		await no(getDoc(ref(juez())));
		await no(deleteDoc(ref(juez())));
		await si(deleteDoc(ref(ana())));
	});
	it('quien fue rechazado no puede borrar el rechazo para insistir', async () => {
		await pedir(ana());
		await updateDoc(doc(leo(), 'friendships/ana_leo'), { status: 'declined' });
		await no(deleteDoc(doc(ana(), 'friendships/ana_leo')));
		await no(pedir(ana()));
		await si(deleteDoc(doc(leo(), 'friendships/ana_leo')));
		await si(pedir(ana()));
	});
	it('nadie lista amistades ajenas', async () => {
		await no(getDocs(collection(leo(), 'friendships')));
		await si(getDocs(query(collection(leo(), 'friendships'), where('user2Id', '==', 'leo'), where('status', '==', 'pending'))));
	});
});

describe('invitaciones a torneos', () => {
	const invitar = (db: Firestore, extra = {}, id = 't_ana') => setDoc(doc(db, 'notifications', id), {
		type: 'tournament_invite', recipientId: 'ana', senderId: 'juez', friendshipId: 'vieja', tournamentId: 't', inviteCode: 'torneo22', tournamentName: 'T',
		message: 'Has sido invitado al torneo T', read: false, createdAt: serverTimestamp(), expiresAt: new Date(Date.now() + 7 * DIA), ...extra
	});
	it('solo el juez, a un amigo, con datos verdaderos y sin repetir', async () => {
		await no(invitar(leo()));
		await no(invitar(leo(), { senderId: 'leo' }));
		await no(invitar(juez(), { recipientId: 'leo' }, 't_leo'));
		for (const malo of [{ message: 'Entrá a http://malo' }, { tournamentName: 'Otro' }, { inviteCode: 'falso222' }, { type: 'otro' }, { read: true }, { link: 'x' }, { expiresAt: new Date(Date.now() + 60 * DIA) }, { createdAt: new Date(0) }]) {
			await no(invitar(juez(), malo));
		}
		await si(invitar(juez()));
		await no(invitar(juez()));
		await poner('notifications/t_ana', { expiresAt: new Date(Date.now() - DIA) });
		await si(invitar(juez()));
	});
	it('solo quien la recibe la lee, la marca leída y la borra', async () => {
		await invitar(juez());
		const ref = (db: Firestore) => doc(db, 'notifications/t_ana');
		await no(getDoc(ref(leo())));
		await no(getDocs(collection(leo(), 'notifications')));
		await si(getDocs(query(collection(ana(), 'notifications'), where('recipientId', '==', 'ana'))));
		await no(updateDoc(ref(ana()), { tournamentName: 'X' }));
		await si(updateDoc(ref(ana()), { read: true }));
		await no(deleteDoc(ref(juez())));
		await si(deleteDoc(ref(ana())));
	});
});

describe('pedidos', () => {
	const org = () => base('org');
	const P = (db: Firestore) => doc(db, 'pedidos/p');
	it('solo lo ven quienes participan, y nadie lo lista', async () => {
		await si(getDoc(P(ana())));
		await no(getDoc(P(leo())));
		await no(getDoc(P(nadie())));
		await no(getDocs(collection(leo(), 'pedidos')));
		await si(getDocs(query(collection(org(), 'pedidos'), where('organizadorId', '==', 'org'))));
		await no(getDocs(collection(leo(), 'pedidos/p/participantes')));
		await no(getDocs(collection(leo(), 'pedidos/p/participantes/ana/cartas')));
		await no(getDocs(collectionGroup(leo(), 'participantes')));
		await no(getDocs(query(collectionGroup(leo(), 'participantes'), where('uid', '==', 'ana'))));
		await si(getDocs(query(collectionGroup(ana(), 'participantes'), where('uid', '==', 'ana'))));
		await no(getDocs(collectionGroup(ana(), 'cartas')));
	});
	it('el link muestra lo básico sin sesión, pero los códigos no se listan ni se falsifican', async () => {
		const snap = await si(getDoc(doc(nadie(), 'pedido_codes/pedido22')));
		expect(Object.keys(snap.data()!).sort()).toEqual(['estado', 'nombre', 'organizadorId', 'pedidoId', 'vendedor']);
		await no(getDocs(collection(nadie(), 'pedido_codes')));
		await no(getDocs(collection(leo(), 'pedido_codes')));
		await no(updateDoc(doc(leo(), 'pedido_codes/pedido22'), { nombre: 'X' }));
		await no(updateDoc(doc(org(), 'pedido_codes/pedido22'), { estado: 'cerrado' }));
		await no(setDoc(doc(leo(), 'pedido_codes/leoleo22'), { pedidoId: 'p', organizadorId: 'leo', nombre: 'P', vendedor: 'V', estado: 'abierto' }));
	});
	it('se crea a nombre propio y abierto', async () => {
		const nuevo = (extra = {}) => pedido({ id: 'n', organizadorId: 'leo', inviteCode: 'nuevo222', creadoEn: serverTimestamp(), ...extra });
		await no(setDoc(doc(leo(), 'pedidos/n'), nuevo({ organizadorId: 'ana' })));
		await no(setDoc(doc(leo(), 'pedidos/n'), nuevo({ estado: 'cerrado' })));
		await no(setDoc(doc(leo(), 'pedidos/n'), nuevo({ costoEnvio: -5 })));
		await si(setDoc(doc(leo(), 'pedidos/n'), nuevo()));
	});
	it('entrar pide el código, sin abono cargado y con el pedido abierto', async () => {
		const entrar = (extra = {}) => setDoc(doc(leo(), 'pedidos/p/participantes/leo'), miembro('leo', extra));
		await no(entrar({ codigo: 'falso222' }));
		await no(setDoc(doc(leo(), 'pedidos/p/participantes/leo'), { uid: 'leo', nombre: 'leo', abono: 0, listo: false, totalCartas: 0 }));
		await no(entrar({ abono: 500 }));
		await no(entrar({ totalCartas: 3 }));
		await no(entrar({ ultimoCobro: {} }));
		await no(entrar({ uid: 'ana' }));
		await no(setDoc(doc(leo(), 'pedidos/p/participantes/mia'), miembro('mia')));
		await no(setDoc(doc(org(), 'pedidos/p/participantes/leo'), miembro('leo')));
		for (const cerrado of [{ estado: 'cerrado' }, { estado: 'abierto', congelado: true }]) {
			await poner('pedidos/p', cerrado);
			await no(entrar());
		}
		await poner('pedidos/p', { congelado: false });
		await si(entrar());
		await no(entrar());
	});
	it('solo el organizador cambia el estado, y en orden', async () => {
		const pasar = (datos: object, db = org()) => updateDoc(P(db), datos);
		await no(pasar({ congelado: true }, ana()));
		await no(pasar({ estado: 'cerrado', costoEnvio: 10, congelado: false, cerradoEn: serverTimestamp() }));
		await no(pasar({ estado: 'entregado' }));
		await no(pasar({ estado: 'en_camino', tracking: 'A', courier: 'OCA' }));
		await no(pasar({ organizadorId: 'ana' }));
		await si(pasar({ congelado: true }));
		await no(pasar({ estado: 'cerrado', costoEnvio: 10, congelado: false }));
		await no(pasar({ estado: 'cerrado', costoEnvio: 10, congelado: false, cerradoEn: new Date(0) }));
		await no(pasar({ estado: 'cerrado', costoEnvio: -1, congelado: false, cerradoEn: serverTimestamp() }));
		await no(pasar({ estado: 'cerrado', costoEnvio: 10, congelado: false, cerradoEn: serverTimestamp() }, ana()));
		await si(pasar({ estado: 'cerrado', costoEnvio: 10, congelado: false, cerradoEn: serverTimestamp() }));
		await no(pasar({ costoEnvio: 99 }));
		await no(pasar({ estado: 'abierto', costoEnvio: 0 }, ana()));
		await si(pasar({ estado: 'abierto', costoEnvio: 0 }));
		await poner('pedidos/p', { estado: 'cerrado' });
		await no(pasar({ estado: 'en_camino', tracking: '', courier: 'OCA' }));
		await no(pasar({ estado: 'en_camino', tracking: 'A', courier: 'Paloma' }));
		await no(pasar({ estado: 'en_camino', tracking: 'A', courier: 'OCA' }, ana()));
		await si(pasar({ estado: 'en_camino', tracking: 'A', courier: 'OCA' }));
		await no(pasar({ estado: 'entregado' }, ana()));
		await si(pasar({ estado: 'entregado' }));
		await no(pasar({ estado: 'abierto', costoEnvio: 0 }));
		await no(deleteDoc(P(org())));
	});
	it('el abono es del organizador y el listo de cada uno', async () => {
		const ref = (db: Firestore) => doc(db, 'pedidos/p/participantes/ana');
		await no(updateDoc(ref(ana()), { abono: 1000 }));
		await no(updateDoc(ref(org()), { abono: -1 }));
		await no(updateDoc(ref(org()), { listo: true }));
		await no(updateDoc(ref(org()), { nombre: 'X' }));
		await si(updateDoc(ref(org()), { abono: 50.5 }));
		await no(updateDoc(ref(leo()), { listo: true }));
		await no(updateDoc(ref(ana()), { listo: true, abono: 0 }));
		await si(updateDoc(ref(ana()), { listo: true }));
		await poner('pedidos/p', { estado: 'cerrado' });
		await no(updateDoc(ref(ana()), { listo: false }));
		await no(deleteDoc(ref(ana())));
		await si(updateDoc(ref(org()), { abono: 60 }));
	});
	it('con un abono cargado no se sale, ni se vuelve a entrar en cero', async () => {
		const ficha = doc(ana(), 'pedidos/p/participantes/ana');
		await poner('pedidos/p/participantes/ana', { abono: 5000 });
		await no(deleteDoc(ficha));
		await no(setDoc(ficha, miembro('ana')));
		await poner('pedidos/p/participantes/ana', { abono: 0 });
		await si(deleteDoc(ficha));
		await si(setDoc(ficha, miembro('ana')));
	});
	it('la cuenta de cartas no se puede falsear', async () => {
		const ruta = (uid: string, id = '') => `pedidos/p/participantes/${uid}${id && `/cartas/${id}`}`;
		const lote = (db: Firestore, hacer: (b: ReturnType<typeof writeBatch>) => void) => { const b = writeBatch(db); hacer(b); return b.commit(); };
		const contar = (b: ReturnType<typeof writeBatch>, db: Firestore, cuanto: number, id: string) => b.update(doc(db, ruta('ana')), { totalCartas: increment(cuanto), ultimaCarta: id });
		const agregar = (id: string, cuanto = 1, nombrada = id) => lote(ana(), (b) => { b.set(doc(ana(), ruta('ana', id)), carta({ id })); contar(b, ana(), cuanto, nombrada); });

		// Sin contarla, contándola mal, o dos cartas con un solo aumento.
		await no(setDoc(doc(ana(), ruta('ana', 'd')), carta({ id: 'd' })));
		await no(agregar('d', 0));
		await no(agregar('d', 2));
		await no(agregar('d', -1));
		await no(agregar('d', 1, 'c'));
		await no(lote(ana(), (b) => { for (const id of ['d', 'e']) b.set(doc(ana(), ruta('ana', id)), carta({ id })); contar(b, ana(), 1, 'd'); }));
		await no(lote(ana(), (b) => { for (const id of ['d', 'e']) b.set(doc(ana(), ruta('ana', id)), carta({ id })); contar(b, ana(), 2, 'd'); }));
		// Tocar la cuenta sin tocar cartas: ni la persona ni el organizador.
		for (const db of [ana(), org(), leo()]) for (const datos of [{ totalCartas: 0 }, { totalCartas: increment(-1), ultimaCarta: 'c' }, { totalCartas: increment(1), ultimaCarta: 'z' }, { totalCartas: deleteField() }, { ultimaCarta: 'c' }]) await no(updateDoc(doc(db, ruta('ana')), datos));

		await si(agregar('d'));
		await no(agregar('d'));
		await no(deleteDoc(doc(ana(), ruta('ana', 'd'))));
		await no(lote(ana(), (b) => { for (const id of ['c', 'd']) b.delete(doc(ana(), ruta('ana', id))); contar(b, ana(), -1, 'd'); }));
		await si(lote(ana(), (b) => { b.delete(doc(ana(), ruta('ana', 'd'))); contar(b, ana(), -1, 'd'); }));
		expect((await getDoc(doc(ana(), ruta('ana')))).data()).toMatchObject({ totalCartas: 1 });
		// Una ficha vieja sin cuenta sigue funcionando sin ella, y no puede inventarla.
		await poner(ruta('ana'), { totalCartas: deleteField(), ultimaCarta: deleteField() });
		await no(agregar('e'));
		await si(setDoc(doc(ana(), ruta('ana', 'e')), carta({ id: 'e' })));
		await si(deleteDoc(doc(ana(), ruta('ana', 'e'))));
		// Al salir se van todas juntas.
		await poner(ruta('ana'), { totalCartas: 1 });
		await si(lote(ana(), (b) => { b.delete(doc(ana(), ruta('ana'))); b.delete(doc(ana(), ruta('ana', 'c'))); }));
	});
	it('el organizador saca gente solo al cerrar, sin abono ni cartas, o al borrar todo el pedido', async () => {
		const ana1 = (db: Firestore) => doc(db, 'pedidos/p/participantes/ana');
		const cerrarSinAna = (db = org()) => {
			const b = writeBatch(db);
			b.update(P(db), { estado: 'cerrado', costoEnvio: 10, congelado: false, cerradoEn: serverTimestamp() });
			b.delete(ana1(db));
			return b.commit();
		};
		await no(deleteDoc(ana1(org())));
		await si(updateDoc(P(org()), { congelado: true }));
		await no(deleteDoc(ana1(org())));
		await no(deleteDoc(doc(org(), 'pedidos/p/participantes/ana/cartas/c')));
		await no(deleteDoc(P(org())));
		await poner('pedidos/p/participantes/ana', { abono: 5 });
		await no(cerrarSinAna());
		await poner('pedidos/p/participantes/ana', { abono: 0 });
		// Tiene una carta cargada. Tampoco se puede bajando la cuenta o borrando la carta en el mismo envío.
		await no(cerrarSinAna());
		await no(updateDoc(ana1(org()), { totalCartas: 0 }));
		const conCarta = writeBatch(org());
		conCarta.update(P(org()), { estado: 'cerrado', costoEnvio: 10, congelado: false, cerradoEn: serverTimestamp() });
		conCarta.delete(ana1(org()));
		conCarta.delete(doc(org(), 'pedidos/p/participantes/ana/cartas/c'));
		await no(conCarta.commit());
		// Una ficha vieja sin la cuenta tampoco se saca.
		await poner('pedidos/p/participantes/ana', { totalCartas: deleteField() });
		await no(cerrarSinAna());
		await poner('pedidos/p/participantes/ana', { totalCartas: 0 });
		await no(cerrarSinAna(leo()));
		await si(cerrarSinAna());
		await no(deleteDoc(doc(org(), 'pedidos/p/participantes/org')));
	});
	it('borrar un pedido no tiene vuelta atrás', async () => {
		await no(updateDoc(P(ana()), { congelado: true, borrando: true }));
		await si(updateDoc(P(org()), { congelado: true, borrando: true }));
		await no(updateDoc(P(org()), { congelado: false }));
		await no(updateDoc(P(org()), { congelado: false, borrando: false }));
		await no(updateDoc(P(org()), { estado: 'cerrado', costoEnvio: 1, congelado: false, cerradoEn: serverTimestamp() }));
		// Las cartas solo se van junto con la ficha.
		await no(deleteDoc(doc(org(), 'pedidos/p/participantes/ana/cartas/c')));
		const b = writeBatch(org());
		b.delete(doc(org(), 'pedidos/p/participantes/ana'));
		b.delete(doc(org(), 'pedidos/p/participantes/ana/cartas/c'));
		await si(b.commit());
		await si(deleteDoc(P(org())));
	});
	it('cada uno toca solo sus cartas, válidas y con el pedido abierto', async () => {
		const C = 'pedidos/p/participantes/ana/cartas/c';
		for (const malo of [{ cantidad: -3, subtotal: -0.3 }, { cantidad: 0, subtotal: 0 }, { cantidad: 1.5, subtotal: 1.5 * 0.1 }, { precioUnitario: -1, subtotal: -3 }, { subtotal: 0 }, { cantidad: 1000, subtotal: 1000 * 0.1 }, { imagen: 'javascript:alert(1)' }, { imagen: 'https://otro.com/x.jpg' }, { imagen: 'https://images.ygoprodeck.com.otro.com/x.jpg' }, { extra: 1 }]) {
			await no(setDoc(doc(ana(), C), carta(malo)));
		}
		await si(setDoc(doc(ana(), C), carta({ cantidad: 7, precioUnitario: 1234.56, subtotal: 7 * 1234.56 })));
		await si(setDoc(doc(ana(), C), carta({ imagen: '' })));
		// Una carta vieja con otra imagen se puede seguir editando, pero no cambiar a una ajena.
		await poner(C, { imagen: 'https://vieja.com/x.jpg' });
		await si(setDoc(doc(ana(), C), carta({ imagen: 'https://vieja.com/x.jpg', cantidad: 1, subtotal: 0.1 })));
		await no(setDoc(doc(ana(), C), carta({ imagen: 'https://otra.com/x.jpg' })));
		for (const db of [org(), leo()]) {
			await no(setDoc(doc(db, C), carta()));
			await no(deleteDoc(doc(db, C)));
		}
		await no(setDoc(doc(leo(), 'pedidos/p/participantes/leo/cartas/c'), carta()));
		await si(getDoc(doc(org(), C)));
		for (const fijo of [{ congelado: true }, { congelado: false, estado: 'cerrado' }]) {
			await poner('pedidos/p', fijo);
			await no(setDoc(doc(ana(), C), carta()));
			await no(deleteDoc(doc(ana(), C)));
			await no(deleteDoc(doc(org(), C)));
		}
	});
});

describe('avisos de pedidos', () => {
	const org = () => base('org');
	const invitacion = (extra = {}) => ({ pedidoId: 'p', pedidoNombre: 'P', remitenteId: 'org', friendshipId: 'vieja2', tipo: 'invitacion_pedido', inviteCode: 'pedido22', organizadorNombre: 'Org', leida: false, creadaEn: serverTimestamp(), ...extra });
	const cobro = (extra = {}) => ({ pedidoId: 'p', pedidoNombre: 'P', remitenteId: 'org', tipo: 'cobro', subtotalCartas: 1, costoEnvioPropio: 1, total: 2, abono: 0, restante: 2, leida: false, creadaEn: serverTimestamp(), ...extra });
	/** Manda un cobro como lo hace la app: el aviso y la anotación en la ficha, juntos. */
	const cobrar = (datos: ReturnType<typeof cobro>, db = org(), uid = 'ana', id = 'cobro_p', anotado: object = {}) => {
		const b = writeBatch(db);
		const { subtotalCartas, costoEnvioPropio, total, abono, restante } = datos;
		b.set(doc(db, 'notificaciones_pedido', uid, 'items', id), datos);
		b.update(doc(db, 'pedidos/p/participantes', uid), { ultimoCobro: { subtotalCartas, costoEnvioPropio, total, abono, restante, en: serverTimestamp(), ...anotado } });
		return b.commit();
	};
	const cerrarOtraVez = () => sinReglas((db) => updateDoc(doc(db, 'pedidos/p'), { estado: 'cerrado', cerradoEn: serverTimestamp() }));
	it('la invitación la manda el organizador a un amigo, una vez', async () => {
		const mandar = (db: Firestore, datos: object, uid = 'ana') => setDoc(doc(db, 'notificaciones_pedido', uid, 'items/inv_p'), datos);
		await no(mandar(leo(), invitacion()));
		await no(mandar(leo(), invitacion({ remitenteId: 'leo' })));
		await no(mandar(org(), invitacion(), 'leo'));
		await no(mandar(org(), invitacion({ inviteCode: 'falso222' })));
		await no(mandar(org(), invitacion({ pedidoNombre: 'Premio' })));
		await si(mandar(org(), invitacion()));
		await no(mandar(org(), invitacion()));
	});
	it('el cobro y la llegada van solo a participantes, en su momento y una vez', async () => {
		const mandar = (db: Firestore, datos: { tipo: string; pedidoId: string }, uid = 'ana', id = `${datos.tipo}_${datos.pedidoId}`) => setDoc(doc(db, 'notificaciones_pedido', uid, 'items', id), datos);
		const llegada = { pedidoId: 'p', pedidoNombre: 'P', remitenteId: 'org', tipo: 'llegada', leida: false, creadaEn: serverTimestamp() };
		await no(cobrar(cobro()));
		await poner('pedidos/p', { costoEnvio: 10 });
		await cerrarOtraVez();
		await no(cobrar(cobro(), ana(), 'org'));
		await no(cobrar(cobro(), org(), 'leo'));
		await no(cobrar(cobro({ tipo: 'premio' })));
		await no(mandar(org(), llegada));
		await no(cobrar(cobro(), org(), 'ana', 'otro_id'));
		// Sin anotarlo en la ficha, o anotando otra cosa, tampoco.
		await no(mandar(org(), cobro()));
		await no(cobrar(cobro(), org(), 'ana', 'cobro_p', { total: 1 }));
		await no(cobrar(cobro(), org(), 'ana', 'cobro_p', { en: new Date(0) }));
		await si(cobrar(cobro()));
		await no(cobrar(cobro()));
		await poner('pedidos/p', { estado: 'entregado' });
		await si(mandar(org(), llegada));
		await no(mandar(org(), llegada));
	});
	it('borrar un cobro no deja que lo repitan; un cierre nuevo con otro monto sí avisa', async () => {
		const aviso = (db: Firestore) => doc(db, 'notificaciones_pedido/ana/items/cobro_p');
		const ficha = doc(org(), 'pedidos/p/participantes/ana');
		await poner('pedidos/p', { costoEnvio: 10 });
		await cerrarOtraVez();
		await si(cobrar(cobro()));
		await si(deleteDoc(aviso(ana())));
		const otro = cobro({ subtotalCartas: 5, total: 6, restante: 6 });
		await no(cobrar(cobro()));
		await no(cobrar(otro));
		await no(setDoc(aviso(org()), cobro()));
		for (const datos of [{ ultimoCobro: deleteField() }, { ultimoCobro: {} }, { ultimoCobro: { en: new Date(0) } }]) await no(updateDoc(ficha, datos));
		await cerrarOtraVez();
		await no(cobrar(cobro()));
		await no(cobrar(otro, ana()));
		await si(cobrar(otro));
		await no(cobrar(otro));
		await cerrarOtraVez();
		await si(cobrar(cobro()));
	});
	it('el organizador retira un cobro solo de quien ya no participa', async () => {
		const aviso = (db: Firestore, id = 'cobro_p') => doc(db, 'notificaciones_pedido/ana/items', id);
		await sinReglas(async (db) => {
			await setDoc(aviso(db), cobro());
			await setDoc(aviso(db, 'llegada_p'), cobro({ tipo: 'llegada' }));
			await setDoc(aviso(db, 'cobro_q'), cobro({ remitenteId: 'leo' }));
		});
		await no(deleteDoc(aviso(org())));
		await sinReglas((db) => deleteDoc(doc(db, 'pedidos/p/participantes/ana')));
		await no(deleteDoc(aviso(leo())));
		await no(deleteDoc(aviso(nadie())));
		await no(deleteDoc(aviso(org(), 'llegada_p')));
		await no(deleteDoc(aviso(org(), 'cobro_q')));
		await si(deleteDoc(aviso(org())));
		// Si ya no estaba, no pasa nada.
		await si(deleteDoc(aviso(org())));
	});
	it('las cuentas del cobro cierran, con tolerancia de centavos', async () => {
		await poner('pedidos/p', { costoEnvio: 10 });
		await cerrarOtraVez();
		await poner('pedidos/p/participantes/ana', { abono: 4 });
		const bien = { subtotalCartas: 20, costoEnvioPropio: 3.333333, total: 23.333333, abono: 4, restante: 19.33 };
		const mandar = (extra: object) => cobrar(cobro({ ...bien, ...extra }));
		for (const malo of [{ abono: 0, restante: 23.33 }, { total: 1_000_000_000 }, { total: 23.4, restante: 19.4 }, { restante: 25 }, { restante: 0 }, { restante: -1 }, { total: -2 }, { total: NaN, restante: NaN }, { costoEnvioPropio: 11, total: 31, restante: 27 }]) await no(mandar(malo));
		await si(mandar({}));
		// Si ya pagó de más, no debe nada.
		await poner('pedidos/p/participantes/ana', { abono: 50 });
		await cerrarOtraVez();
		await si(mandar({ abono: 50, restante: 0 }));
	});
	it('solo los lee su dueño', async () => {
		await sinReglas((db) => setDoc(doc(db, 'notificaciones_pedido/ana/items/x'), cobro()));
		await no(getDocs(collection(org(), 'notificaciones_pedido/ana/items')));
		await si(getDocs(collection(ana(), 'notificaciones_pedido/ana/items')));
		await no(updateDoc(doc(ana(), 'notificaciones_pedido/ana/items/x'), { total: 0 }));
		await si(updateDoc(doc(ana(), 'notificaciones_pedido/ana/items/x'), { leida: true }));
		await no(deleteDoc(doc(org(), 'notificaciones_pedido/ana/items/x')));
		await si(deleteDoc(doc(ana(), 'notificaciones_pedido/ana/items/x')));
	});
});

it('lo que no está previsto queda cerrado', async () => {
	await no(getDoc(doc(ana(), 'otra/x')));
	await no(setDoc(doc(ana(), 'otra/x'), { a: 1 }));
});

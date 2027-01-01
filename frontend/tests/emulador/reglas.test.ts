// Permisos: qué deja hacer Firestore y qué no, hablando directo con la base como lo haría un atacante.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
	collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore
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

beforeAll(async () => { env = await abrirEntorno('reglas'); });
afterAll(cerrarEntorno);
beforeEach(async () => {
	await env.clearFirestore();
	await sinReglas(async (db) => {
		const b = writeBatch(db);
		for (const uid of ['juez', 'ana', 'leo']) b.set(doc(db, 'users', uid), { uid, displayName: uid, photoURL: null, updatedAt: new Date() });
		b.set(doc(db, 'tournaments/t'), torneo());
		b.set(doc(db, 'tournament_codes/torneo22'), { tournamentId: 't', createdBy: 'juez' });
		b.set(doc(db, 'friendships/vieja'), { id: 'vieja', user1Id: 'juez', user2Id: 'ana', status: 'accepted', createdAt: new Date(), expiresAt: new Date() });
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

describe('reloj de la ronda', () => {
	const ref = (db: Firestore) => doc(db, 'tournaments/t');
	const MIN = 60_000;
	const nuevo = (extra = {}) => ({ roundId: 'r1', left: 50 * MIN, startedAt: serverTimestamp(), pausedAt: null, ...extra });
	const guardado = async () => (await getDoc(ref(juez()))).data()!.clock;

	it('el juez lo arranca, pausa, sigue, suma y saca', async () => {
		await enJuego();
		await si(updateDoc(ref(juez()), { clock: nuevo() }));
		await si(updateDoc(ref(juez()), { clock: { ...(await guardado()), pausedAt: serverTimestamp() } }));
		await si(updateDoc(ref(juez()), { clock: { ...(await guardado()), left: 55 * MIN } }));
		await si(updateDoc(ref(juez()), { clock: nuevo({ left: 20 * MIN }) }));
		await si(updateDoc(ref(juez()), { clock: { ...(await guardado()), left: 0 } }));
		await si(updateDoc(ref(juez()), { clock: deleteField() }));
	});
	it('un jugador, un ajeno o alguien sin sesión no lo tocan; con sesión se ve', async () => {
		await enJuego();
		for (const db of [ana(), base('ajeno'), nadie()]) await no(updateDoc(ref(db), { clock: nuevo() }));
		await updateDoc(ref(juez()), { clock: nuevo() });
		const c = await guardado();
		for (const db of [ana(), base('ajeno'), nadie()]) {
			await no(updateDoc(ref(db), { clock: { ...c, pausedAt: serverTimestamp() } }));
			await no(updateDoc(ref(db), { 'clock.left': 0 }));
			await no(updateDoc(ref(db), { clock: deleteField() }));
		}
		await si(getDoc(ref(ana())));
		await no(getDoc(ref(nadie())));
	});
	it('no acepta valores raros, campos de más ni de menos', async () => {
		await enJuego();
		for (const malo of [
			{ left: -1 }, { left: 180 * MIN + 1 }, { left: 1.5 }, { left: '50' }, { left: null }, { left: NaN }, { roundId: 'r2' }, { roundId: '' }, { roundId: 5 },
			{ startedAt: null }, { startedAt: 'hoy' }, { startedAt: Date.now() }, { startedAt: new Date() }, { startedAt: new Date(Date.now() + DIA) }, { startedAt: new Date(0) },
			{ pausedAt: new Date() }, { pausedAt: 'ya' }, { pausedAt: 0 }, { pausedAt: true }, { mensaje: 'hola' }, { email: email('ana') }
		]) await no(updateDoc(ref(juez()), { clock: nuevo(malo) }));
		for (const malo of [null, 'hola', 50, [], {}]) await no(updateDoc(ref(juez()), { clock: malo }));
		for (const campo of ['roundId', 'left', 'startedAt', 'pausedAt']) {
			const incompleto: Record<string, unknown> = nuevo();
			delete incompleto[campo];
			await no(updateDoc(ref(juez()), { clock: incompleto }));
		}
		await si(updateDoc(ref(juez()), { clock: nuevo({ left: 180 * MIN }) }));
		// Las horas que ya estaban se conservan o se renuevan: no se cambian por otras.
		const c = await guardado();
		await no(updateDoc(ref(juez()), { clock: { ...c, startedAt: Timestamp.fromMillis(c.startedAt.toMillis() - MIN) } }));
		await no(updateDoc(ref(juez()), { clock: { ...c, pausedAt: Timestamp.fromMillis(c.startedAt.toMillis() + 1) } }));
	});
	it('no sirve para colar otro cambio en el torneo', async () => {
		await enJuego();
		for (const otro of [{ name: 'Otro' }, { format: 'BO1' }, { currentRound: 5 }, { currentRoundId: 'x' }, { totalRounds: 9 }, { createdBy: 'ana' }, { status: 'registration' }, { deleting: true }, { inviteCode: 'aaaabbbb' }, { cualquiera: 1 }]) {
			await no(updateDoc(ref(juez()), { clock: nuevo(), ...otro }));
			await no(updateDoc(ref(juez()), { clock: deleteField(), ...otro }));
		}
		// Al finalizar se puede sacar, pero no poner ni cambiar.
		await no(updateDoc(ref(juez()), { status: 'completed', clock: nuevo() }));
		await updateDoc(ref(juez()), { clock: nuevo() });
		await no(updateDoc(ref(juez()), { status: 'completed', 'clock.left': 5 }));
		await si(updateDoc(ref(juez()), { status: 'completed', clock: deleteField() }));
	});
	it('solo con una ronda en curso', async () => {
		await no(updateDoc(ref(juez()), { clock: nuevo() }));
		await no(updateDoc(ref(juez()), { clock: nuevo({ roundId: '' }) }));
		await no(setDoc(doc(ana(), 'tournaments/n'), torneo({ id: 'n', createdBy: 'ana', date: serverTimestamp(), clock: nuevo() })));
		await enJuego();
		await poner('tournaments/t', { currentRoundId: '' });
		await no(updateDoc(ref(juez()), { clock: nuevo({ roundId: '' }) }));
		await poner('tournaments/t', { currentRoundId: deleteField() });
		await no(updateDoc(ref(juez()), { clock: nuevo({ roundId: '' }) }));
		await no(updateDoc(ref(juez()), { clock: nuevo() }));
		await poner('tournaments/t', { currentRoundId: 'r1', status: 'completed' });
		await no(updateDoc(ref(juez()), { clock: nuevo() }));
	});
	it('la app anterior, que no conoce el reloj, avanza y finaliza igual', async () => {
		await enJuego(0);
		await updateDoc(ref(juez()), { clock: nuevo() });
		const avanzar = (extra = {}) => {
			const b = writeBatch(juez());
			b.update(ref(juez()), { currentRound: 2, currentRoundId: 'r2', totalRounds: 2, ...extra });
			b.set(doc(juez(), 'tournaments/t/rounds/r2'), { id: 'r2', tournamentId: 't', roundNumber: 2, status: 'completed', createdAt: serverTimestamp(), pending: 0, version: 0 });
			return b.commit();
		};
		await no(avanzar({ clock: nuevo({ roundId: 'r2' }) }));
		await si(avanzar());
		await si(updateDoc(ref(juez()), { status: 'completed' }));
	});
});

describe('cerrar la ronda por tiempo', () => {
	const MIN = 60_000;
	const R1 = 'tournaments/t/rounds/r1';
	/** Ronda 1 con dos partidas sin jugar, una cargada y el reloj como se pida. */
	async function preparar(clock: object | null = {}) {
		await enJuego(2);
		await sinReglas(async (db) => {
			const b = writeBatch(db);
			b.set(doc(db, R1, 'matches/m3'), partida('m3', 'eva', 'teo'));
			b.set(doc(db, R1, 'matches/m4'), partida('m4', 'sol', 'gus', { status: 'completed', winnerId: 'sol', player1Score: 2 }));
			if (clock) b.update(doc(db, 'tournaments/t'), { clock: { roundId: 'r1', left: 50 * MIN, startedAt: new Date(Date.now() - 51 * MIN), pausedAt: null, ...clock } });
			await b.commit();
		});
	}
	const DOBLE = { player1Score: 0, player2Score: 0, winnerId: '', status: 'completed' };
	function cerrar(db: Firestore, { como = 'avanzar', ronda = {}, partidas = { m1: DOBLE, m3: DOBLE } as Record<string, object>, torneo = {} } = {}) {
		const b = writeBatch(db);
		if (como === 'avanzar') {
			b.update(doc(db, 'tournaments/t'), { currentRound: 2, currentRoundId: 'r2', totalRounds: 2, clock: deleteField(), ...torneo });
			b.set(doc(db, 'tournaments/t/rounds/r2'), { id: 'r2', tournamentId: 't', roundNumber: 2, status: 'completed', createdAt: serverTimestamp(), pending: 0, version: 0 });
		} else if (como === 'finalizar') b.update(doc(db, 'tournaments/t'), { status: 'completed', clock: deleteField(), ...torneo });
		for (const [id, datos] of Object.entries(partidas)) b.update(doc(db, R1, 'matches', id), datos);
		if (ronda) b.update(doc(db, R1), { pending: 0, version: 1, status: 'completed', ...ronda });
		return b.commit();
	}
	it('el juez lo hace al avanzar o finalizar, con el tiempo cumplido', async () => {
		await preparar();
		await si(cerrar(juez()));
		await env.clearFirestore();
		await sinReglas((db) => setDoc(doc(db, 'tournaments/t'), torneo()));
		await preparar();
		await si(cerrar(juez(), { como: 'finalizar' }));
	});
	it('nadie más puede', async () => {
		await preparar();
		for (const db of [ana(), base('ajeno'), nadie()]) for (const como of ['avanzar', 'finalizar', 'nada']) await no(cerrar(db, { como }));
	});
	it('no vale sin reloj, en pausa, antes de tiempo o con el de otra ronda', async () => {
		for (const clock of [null, { pausedAt: new Date() }, { left: 52 * MIN }, { roundId: 'r0' }]) {
			await env.clearFirestore();
			await sinReglas((db) => setDoc(doc(db, 'tournaments/t'), torneo()));
			await preparar(clock);
			for (const como of ['avanzar', 'finalizar']) await no(cerrar(juez(), { como }));
		}
	});
	it('no vale sin avanzar ni finalizar, ni cambiar el reloj en el mismo envío', async () => {
		await preparar();
		await no(cerrar(juez(), { como: 'nada' }));
		await no(cerrar(juez(), { torneo: { clock: { roundId: 'r2', left: 0, startedAt: serverTimestamp(), pausedAt: null } } }));
	});
	it('solo guarda dobles derrotas 0–0, y nunca pisa un resultado ni un BYE', async () => {
		await preparar();
		for (const malo of [{ winnerId: 'ana', player1Score: 2 }, { player1Score: 1 }, { player1Score: 1, player2Score: 1 }, { status: 'scheduled' }, { player1Id: 'x' }, { nota: 'x' }]) {
			await no(cerrar(juez(), { partidas: { m1: { ...DOBLE, ...malo }, m3: DOBLE } }));
		}
		await no(cerrar(juez(), { partidas: { m1: DOBLE, m3: DOBLE, m4: DOBLE } }));
		await no(cerrar(juez(), { partidas: { m1: DOBLE, m3: DOBLE, m2: DOBLE } }));
		for (const ronda of [null, { pending: 1, status: 'playing' }, { version: 2 }, { status: 'playing' }]) await no(cerrar(juez(), { ronda: ronda as object }));
		await si(cerrar(juez()));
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

describe('datos viejos de pedidos grupales', () => {
	// La función ya no existe, pero sus datos siguen guardados y tienen emails.
	const RUTAS = ['pedidos/p', 'pedidos/p/participantes/ana', 'pedidos/p/participantes/ana/cartas/c', 'pedido_codes/pedido22', 'notificaciones_pedido/ana/items/cobro_p'];
	const quienes = { 'sin sesión': nadie, 'quien participa': ana, 'quien organiza': () => base('org'), 'otra persona': leo };
	beforeEach(() => sinReglas(async (db) => {
		await setDoc(doc(db, RUTAS[0]), { id: 'p', nombre: 'P', organizadorId: 'org', estado: 'abierto', inviteCode: 'pedido22' });
		await setDoc(doc(db, RUTAS[1]), { uid: 'ana', nombre: 'Ana', email: email('ana'), abono: 0 });
		await setDoc(doc(db, RUTAS[2]), { id: 'c', nombre: 'Kuriboh', uid: 'ana' });
		await setDoc(doc(db, RUTAS[3]), { pedidoId: 'p', organizadorId: 'org' });
		await setDoc(doc(db, RUTAS[4]), { pedidoId: 'p', tipo: 'cobro', remitenteId: 'org', leida: false });
	}));
	for (const [nombre, quien] of Object.entries(quienes)) {
		it(`${nombre}: no lee ni escribe nada`, async () => {
			const db = quien();
			for (const ruta of RUTAS) {
				await no(getDoc(doc(db, ruta)));
				await no(updateDoc(doc(db, ruta), { nombre: 'X' }));
				await no(setDoc(doc(db, ruta), { nombre: 'X' }));
				await no(deleteDoc(doc(db, ruta)));
				await no(setDoc(doc(db, ruta + '-nuevo'), { uid: 'ana', organizadorId: 'org' }));
				await no(getDocs(collection(db, ruta.slice(0, ruta.lastIndexOf('/')))));
			}
		});
		it(`${nombre}: tampoco con filtros ni buscando en todos los pedidos a la vez`, async () => {
			const db = quien();
			await no(getDocs(query(collection(db, 'pedidos'), where('organizadorId', '==', 'org'))));
			for (const grupo of ['pedidos', 'participantes', 'cartas', 'items', 'pedido_codes']) await no(getDocs(collectionGroup(db, grupo)));
			for (const uid of ['ana', 'org']) await no(getDocs(query(collectionGroup(db, 'participantes'), where('uid', '==', uid))));
			await no(getDocs(query(collectionGroup(db, 'participantes'), where('email', '==', email('ana')))));
		});
	}
});

it('lo que no está previsto queda cerrado', async () => {
	await no(getDoc(doc(ana(), 'otra/x')));
	await no(setDoc(doc(ana(), 'otra/x'), { a: 1 }));
});

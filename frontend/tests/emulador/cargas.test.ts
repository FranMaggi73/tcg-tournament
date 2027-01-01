// Lo que los jugadores pueden escribir en las partidas, hablando directo con la base como lo haría un atacante.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails as no, assertSucceeds as si, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, sinReglas } from './entorno';

let env: RulesTestEnvironment;
beforeAll(async () => { env = await abrirEntorno('cargas'); });
afterAll(cerrarEntorno);

const MIN = 60_000;
const T = 'tournaments/t';
const R1 = `${T}/rounds/r1`;
const CEROS = { totalScore: 0, wins: 0, losses: 0, opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, status: 'active', hadBye: false };
const partida = (id: string, roundId: string, player1Id: string, player2Id: string, extra = {}) => ({ id, roundId, player1Id, player2Id, player1Score: 0, player2Score: 0, winnerId: '', status: 'scheduled', ...extra });

/** Ronda 2 en curso: ana–leo y eva–inv (sin cuenta) sin jugar, teo–gus cargada por el juez, mia con BYE. La 1 ya cerró. */
beforeEach(async () => {
	await env.clearFirestore();
	await sinReglas(async (db) => {
		const b = writeBatch(db);
		b.set(doc(db, T), { id: 't', name: 'T', createdBy: 'juez', date: new Date(), status: 'playing', currentRound: 2, currentRoundId: 'r1', totalRounds: 3, format: 'BO3' });
		for (const id of ['ana', 'leo', 'eva', 'teo', 'gus', 'mia', 'juez']) b.set(doc(db, T, 'players', id), { id, uid: id, name: id, ...CEROS });
		b.set(doc(db, T, 'players/inv'), { id: 'inv', uid: '', name: 'Invitado', ...CEROS });
		b.set(doc(db, T, 'rounds/r0'), { id: 'r0', tournamentId: 't', roundNumber: 1, status: 'playing', createdAt: new Date(), pending: 1, version: 3 });
		b.set(doc(db, T, 'rounds/r0/matches/v1'), partida('v1', 'r0', 'ana', 'eva'));
		b.set(doc(db, R1), { id: 'r1', tournamentId: 't', roundNumber: 2, status: 'playing', createdAt: new Date(), pending: 2, version: 1 });
		b.set(doc(db, R1, 'matches/m1'), partida('m1', 'r1', 'ana', 'leo'));
		b.set(doc(db, R1, 'matches/m2'), partida('m2', 'r1', 'eva', 'inv'));
		b.set(doc(db, R1, 'matches/m3'), partida('m3', 'r1', 'teo', 'gus', { player1Score: 2, winnerId: 'teo', status: 'completed', loadedBy: 'judge' }));
		b.set(doc(db, R1, 'matches/m4'), partida('m4', 'r1', 'mia', 'BYE', { winnerId: 'mia', status: 'completed' }));
		await b.commit();
	});
});

const poner = (ruta: string, datos: object) => sinReglas((db) => updateDoc(doc(db, ruta), datos));
const leer = async (ruta: string) => (await getDoc(doc(base('juez'), ruta))).data()!;
const DE: Record<string, [string, string]> = { m1: ['ana', 'leo'], m2: ['eva', 'inv'], m3: ['teo', 'gus'], m4: ['mia', 'BYE'], v1: ['ana', 'eva'] };

interface Cambios { m?: string; ronda?: string; lugar?: 'player1' | 'player2'; partida?: object; informe?: object; cuenta?: object | null; sinPartida?: boolean }
/** Un envío válido de un jugador, con lo que se quiera torcer. */
async function cargar(quien: string | null, a: number, b: number, { m = 'm1', ronda = 'r1', lugar, partida: pOtra = {}, informe = {}, cuenta = {}, sinPartida = false }: Cambios = {}) {
	const db = base(quien);
	const ruta = `${T}/rounds/${ronda}`;
	const antes = await leer(`${ruta}/matches/${m}`);
	const r = await leer(ruta);
	const mio = lugar ?? (DE[m][1] === quien ? 'player2' : 'player1');
	const campo = mio === 'player1' ? 'report1' : 'report2';
	const marcador = { player1Score: a, player2Score: b, winnerId: a > b ? DE[m][0] : b > a ? DE[m][1] : '' };
	const pending = r.pending - (antes.status === 'completed' ? 0 : 1);
	const lote = writeBatch(db);
	if (!sinPartida) lote.update(doc(db, ruta, 'matches', m), { ...marcador, status: 'completed', loadedBy: mio, [campo]: { ...marcador, times: (antes[campo]?.times ?? 0) + 1, ...informe }, ...pOtra });
	if (cuenta) lote.update(doc(db, ruta), { pending, version: r.version + 1, status: pending === 0 ? 'completed' : 'playing', lastMatch: m, ...cuenta });
	return lote.commit();
}
/** El juez, con la app nueva o con las anteriores, que no mandan `loadedBy`. */
async function juez(a: number, b: number, m = 'm1', app: 'nueva' | 'anterior' = 'nueva') {
	const db = base('juez');
	const [antes, r] = [await leer(`${R1}/matches/${m}`), await leer(R1)];
	const pending = r.pending - (antes.status === 'completed' ? 0 : 1);
	const lote = writeBatch(db);
	lote.update(doc(db, R1, 'matches', m), { player1Score: a, player2Score: b, winnerId: a > b ? DE[m][0] : b > a ? DE[m][1] : '', status: 'completed', ...(app === 'nueva' ? { loadedBy: 'judge' } : {}) });
	lote.update(doc(db, R1), { pending, version: r.version + 1, status: pending === 0 ? 'completed' : 'playing' });
	return lote.commit();
}
const reloj = (extra: object) => poner(T, { clock: { roundId: 'r1', left: 50 * MIN, startedAt: new Date(), pausedAt: null, ...extra } });
const CUMPLIDO = { startedAt: new Date(Date.now() - 51 * MIN) };

describe('cargar mi partida', () => {
	it('cualquiera de los dos, lo cambian los dos, y la cuenta baja una sola vez', async () => {
		await si(cargar('ana', 2, 0));
		expect(await leer(R1)).toMatchObject({ pending: 1, version: 2, status: 'playing', lastMatch: 'm1' });
		await si(cargar('leo', 1, 2));
		await si(cargar('ana', 1, 2));
		await si(cargar('ana', 1, 1, { partida: { winnerId: '' } }));
		expect(await leer(R1)).toMatchObject({ pending: 1, version: 5 });
		expect(await leer(`${R1}/matches/m1`)).toMatchObject({ winnerId: '', loadedBy: 'player1', report1: { times: 3 }, report2: { times: 1, winnerId: 'leo' } });
	});
	it('contra alguien sin cuenta carga el rival, y la última deja la ronda completa', async () => {
		await si(cargar('eva', 0, 2, { m: 'm2' }));
		await no(cargar('eva', 2, 0, { m: 'm2', lugar: 'player2' }));
		await si(cargar('leo', 0, 2));
		expect(await leer(R1)).toMatchObject({ pending: 0, status: 'completed' });
		await si(cargar('leo', 2, 0));
		expect(await leer(R1)).toMatchObject({ pending: 0, status: 'completed' });
	});
	it('quien se retiró carga la partida que le quedó de esta ronda', async () => {
		await poner(`${T}/players/ana`, { status: 'dropped' });
		await si(cargar('ana', 0, 2));
	});
	it('un jugador cuya ficha no lleva su UID de id (torneos migrados) también', async () => {
		await poner(`${T}/players/inv`, { uid: 'nora' });
		await si(cargar('nora', 2, 1, { m: 'm2', lugar: 'player2' }));
		await no(cargar('inv', 2, 1, { m: 'm2', lugar: 'player2' }));
	});
});

describe('ataques: partidas y rondas que no son mías', () => {
	it('ni ajenas, ni sin sesión, ni de quien no juega', async () => {
		for (const quien of ['leo', 'teo', 'mia', 'ajeno', null]) for (const lugar of ['player1', 'player2'] as const) await no(cargar(quien, 2, 0, { m: 'm2', lugar }));
		for (const quien of ['eva', 'ajeno', null]) await no(cargar(quien, 2, 0));
		// Con el lugar del rival, o a nombre del juez.
		await no(cargar('ana', 2, 0, { lugar: 'player2' }));
		await no(cargar('leo', 2, 0, { lugar: 'player1' }));
		for (const loadedBy of ['judge', 'player2', '', null, 5, 'ana', 'juez']) await no(cargar('ana', 2, 0, { partida: { loadedBy } }));
		await no(cargar('ana', 2, 0, { partida: { loadedBy: deleteField() } }));
	});
	it('ni un BYE', async () => {
		for (const [a, b] of [[2, 0], [0, 2], [0, 0]]) await no(cargar('mia', a, b, { m: 'm4' }));
	});
	it('ni de otra ronda, aunque haya quedado sin resultado', async () => {
		await no(cargar('ana', 2, 0, { m: 'v1', ronda: 'r0' }));
		await no(cargar('eva', 0, 2, { m: 'v1', ronda: 'r0' }));
		await poner(T, { currentRound: 3, currentRoundId: 'r9' });
		await no(cargar('ana', 2, 0));
	});
	it('ni con el torneo terminado, en inscripción o sin saber cuál es la ronda', async () => {
		for (const t of [{ status: 'completed' }, { status: 'registration' }, { status: 'playing', currentRoundId: '' }, { currentRoundId: deleteField() }]) {
			await poner(T, t);
			await no(cargar('ana', 2, 0));
		}
	});
	it('no cambian quién juega, ni crean, ni borran, ni guardan otra cosa', async () => {
		for (const extra of [{ player1Id: 'teo' }, { player2Id: 'ana' }, { player2Id: 'BYE' }, { id: 'x' }, { roundId: 'r0' }, { nota: 'hola' }, { email: 'a@a' }]) await no(cargar('ana', 2, 0, { partida: extra }));
		const db = base('ana');
		await no(setDoc(doc(db, R1, 'matches/m1'), partida('m1', 'r1', 'ana', 'leo')));
		await no(setDoc(doc(db, R1, 'matches/z'), partida('z', 'r1', 'ana', 'leo')));
		await no(deleteDoc(doc(db, R1, 'matches/m1')));
		await no(deleteDoc(doc(db, R1)));
		await no(setDoc(doc(db, T, 'rounds/r5'), { id: 'r5', tournamentId: 't', roundNumber: 3, status: 'playing', createdAt: serverTimestamp(), pending: 0, version: 0 }));
	});
});

describe('ataques: lo que se guarda', () => {
	it('solo resultados que valen para el formato', async () => {
		for (const [a, b] of [[3, 0], [2, 2], [-1, 2], [1.5, 1], [1, 0], [0, 1]]) await no(cargar('ana', a, b));
		await no(cargar('ana', 2, 0, { partida: { winnerId: 'leo' } }));
		await no(cargar('ana', 2, 0, { partida: { winnerId: 'teo' }, informe: { winnerId: 'teo' } }));
		await no(cargar('ana', 2, 1, { partida: { winnerId: '' }, informe: { winnerId: '' } }));
		await no(cargar('ana', 2, 0, { partida: { player1Score: '2' }, informe: { player1Score: '2' } }));
		for (const status of ['scheduled', 'otra', null]) await no(cargar('ana', 2, 0, { partida: { status } }));
		await poner(T, { format: 'BO1' });
		for (const [a, b] of [[2, 0], [1, 1], [0, 2]]) await no(cargar('ana', a, b));
		await si(cargar('ana', 1, 0));
		await si(cargar('leo', 0, 0));
	});
	it('mi versión es igual al resultado y no toco la del rival', async () => {
		await no(cargar('ana', 2, 0, { informe: { player1Score: 0, player2Score: 2, winnerId: 'leo' } }));
		await no(cargar('ana', 2, 0, { informe: { nota: 'x'.repeat(5000) } }));
		for (const report1 of [null, 'hola', 5, [], {}, deleteField()]) await no(cargar('ana', 2, 0, { partida: { report1 } }));
		await no(cargar('ana', 2, 0, { partida: { report2: { player1Score: 2, player2Score: 0, winnerId: 'ana', times: 1 } } }));
		await si(cargar('leo', 0, 2));
		await no(cargar('ana', 2, 0, { partida: { report2: deleteField() } }));
		// Solo el informe, sin que quede de resultado.
		const db = base('ana');
		const b = writeBatch(db);
		b.update(doc(db, R1, 'matches/m1'), { report1: { player1Score: 2, player2Score: 0, winnerId: 'ana', times: 1 } });
		b.update(doc(db, R1), { version: 3, lastMatch: 'm1' });
		await no(b.commit());
	});
	it('seis veces cada uno y nada más; el rival y el juez siguen pudiendo', async () => {
		for (const times of [0, 2, 6, 1.5, -1, '1', null]) await no(cargar('ana', 2, 0, { informe: { times } }));
		for (let i = 0; i < 6; i++) await si(cargar('ana', i % 2 ? 2 : 0, i % 2 ? 0 : 2));
		await no(cargar('ana', 2, 1));
		await no(cargar('ana', 2, 1, { informe: { times: 1 } }));
		await si(cargar('leo', 2, 1));
		await si(juez(0, 2));
	});
});

describe('ataques: la cuenta de pendientes', () => {
	it('nadie la mueve sin su partida', async () => {
		for (const quien of ['ana', 'mia', 'ajeno', null]) for (const cuenta of [{}, { pending: 0, status: 'completed' }, { pending: 2 }, { pending: 3 }, { lastMatch: 'm4' }, { lastMatch: 'no-existe' }, { lastMatch: '' }, { lastMatch: 5 }, { lastMatch: 'm1/x/y' }, { lastMatch: '../r0' }, { lastMatch: deleteField() }])
			await no(cargar(quien, 2, 0, { sinPartida: true, cuenta }));
	});
	it('ni la descuenta mal junto con su partida', async () => {
		await no(cargar('ana', 2, 0, { cuenta: null }));
		for (const cuenta of [{ pending: 0, status: 'completed' }, { pending: 2 }, { pending: 3 }, { pending: -1 }, { pending: 1.5 }, { pending: '1' }, { pending: deleteField() }, { version: 1 }, { version: 3 }, { version: 999 }, { status: 'completed' }, { status: 'pairing' }, { lastMatch: 'm2' }, { lastMatch: 'm3' }, { lastMatch: null }, { lastMatch: deleteField() }, { roundNumber: 1 }, { id: 'x' }, { createdAt: new Date() }, { tournamentId: 'x' }, { nota: 'x' }])
			await no(cargar('ana', 2, 0, { cuenta }));
		expect(await leer(R1)).toMatchObject({ pending: 2, version: 1 });
		await si(cargar('ana', 2, 0));
		// Al cambiar un resultado no baja de nuevo.
		for (const cuenta of [{ pending: 0, status: 'completed' }, { pending: 2 }]) await no(cargar('ana', 2, 1, { cuenta }));
	});
	it('ni aprovecha el nombre de una partida que otro cargó antes', async () => {
		await cargar('leo', 0, 2);
		for (const quien of ['ana', 'leo', 'eva']) for (const pending of [0, 1, 2]) await no(cargar(quien, 2, 0, { sinPartida: true, cuenta: { pending, lastMatch: 'm1', status: pending ? 'playing' : 'completed' } }));
	});
	it('ni en una ronda vieja sin cuenta: la carga el juez', async () => {
		await poner(R1, { pending: deleteField(), version: deleteField() });
		await no(cargar('ana', 2, 0, { cuenta: { pending: 1, version: 1 } }));
		await no(cargar('ana', 2, 0, { cuenta: { pending: 0, version: 1, status: 'completed' } }));
	});
	it('ni por debajo de cero, si la cuenta venía mal', async () => {
		await poner(R1, { pending: 0 });
		await no(cargar('ana', 2, 0));
		await no(cargar('ana', 2, 0, { cuenta: { pending: 0, status: 'completed' } }));
	});
});

describe('ataques: el torneo y la tabla', () => {
	it('junto con su partida tampoco tocan puntos, torneo, reloj ni ronda siguiente', async () => {
		const db = base('ana');
		const m = { player1Score: 2, player2Score: 0, winnerId: 'ana', status: 'completed', loadedBy: 'player1', report1: { player1Score: 2, player2Score: 0, winnerId: 'ana', times: 1 } };
		const colados: ((b: ReturnType<typeof writeBatch>) => void)[] = [
			(b) => b.update(doc(db, T, 'players/ana'), { totalScore: 3, wins: 1 }),
			(b) => b.update(doc(db, T, 'players/leo'), { losses: 1 }),
			(b) => b.update(doc(db, T, 'players/leo'), { uid: 'ana' }),
			(b) => b.update(doc(db, T), { status: 'completed' }),
			(b) => b.update(doc(db, T), { clock: { roundId: 'r1', left: 1, startedAt: serverTimestamp(), pausedAt: null } }),
			(b) => b.update(doc(db, T), { createdBy: 'ana' }),
			(b) => { b.update(doc(db, T), { currentRound: 3, currentRoundId: 'r2' }); b.set(doc(db, T, 'rounds/r2'), { id: 'r2', tournamentId: 't', roundNumber: 3, status: 'completed', createdAt: serverTimestamp(), pending: 0, version: 0 }); },
			(b) => b.update(doc(db, R1, 'matches/m2'), { player1Score: 2, winnerId: 'eva', status: 'completed' })
		];
		const armar = () => {
			const b = writeBatch(db);
			b.update(doc(db, R1, 'matches/m1'), m);
			b.update(doc(db, R1), { pending: 1, version: 2, status: 'playing', lastMatch: 'm1' });
			return b;
		};
		for (const colar of colados) {
			const b = armar();
			colar(b);
			await no(b.commit());
		}
		await si(armar().commit());
	});
	it('después de todo, el juez corrige y avanza', async () => {
		await cargar('ana', 2, 0);
		await cargar('eva', 2, 0, { m: 'm2' });
		const db = base('juez');
		const b = writeBatch(db);
		b.update(doc(db, T), { currentRound: 3, currentRoundId: 'r2', totalRounds: 3 });
		b.set(doc(db, T, 'rounds/r2'), { id: 'r2', tournamentId: 't', roundNumber: 3, status: 'completed', createdAt: serverTimestamp(), pending: 0, version: 0 });
		await si(b.commit());
		await no(cargar('ana', 0, 2));
	});
});

describe('la palabra del juez es final', () => {
	for (const app of ['nueva', 'anterior'] as const) {
		it(`app ${app}: lo que carga o corrige no lo pisan`, async () => {
			await si(juez(2, 0, 'm1', app));
			for (const [a, b] of [[2, 0], [0, 2], [1, 1]]) for (const quien of ['ana', 'leo']) await no(cargar(quien, a, b));
			await si(cargar('eva', 2, 0, { m: 'm2' }));
			await si(juez(0, 2, 'm2', app));
			await no(cargar('eva', 2, 0, { m: 'm2' }));
			await no(cargar('eva', 0, 2, { m: 'm2' }));
			// Tampoco devolviéndole a mano el nombre al jugador.
			await no(updateDoc(doc(base('eva'), R1, 'matches/m2'), { loadedBy: 'player1' }));
			await no(cargar('teo', 0, 2, { m: 'm3' }));
		});
	}
	it('al confirmar el mismo resultado también queda firme', async () => {
		await cargar('ana', 2, 0);
		await si(juez(2, 0));
		await no(cargar('leo', 0, 2));
	});
	it('el juez solo firma como juez y no escribe la versión de los jugadores', async () => {
		const db = base('juez');
		const mandar = (extra: object) => {
			const b = writeBatch(db);
			b.update(doc(db, R1, 'matches/m1'), { player1Score: 2, player2Score: 0, winnerId: 'ana', status: 'completed', ...extra });
			b.update(doc(db, R1), { pending: 1, version: 2, status: 'playing' });
			return b.commit();
		};
		for (const extra of [{ loadedBy: 'player1' }, { loadedBy: 'ana' }, { report1: { player1Score: 2, player2Score: 0, winnerId: 'ana', times: 1 } }]) await no(mandar(extra));
		await si(mandar({ loadedBy: 'judge' }));
	});
	it('si el juez juega, carga como juez y no como jugador', async () => {
		await poner(`${R1}/matches/m1`, { player1Id: 'juez' });
		await no(cargar('juez', 2, 0, { lugar: 'player1', partida: { winnerId: 'juez' }, informe: { winnerId: 'juez' } }));
		await si(cargar('leo', 0, 2));
	});
});

describe('el tiempo lo cuenta el servidor', () => {
	it('mientras corre y en pausa, sí; en cero, solo el juez', async () => {
		await reloj({});
		await si(cargar('ana', 2, 0));
		await reloj({ ...CUMPLIDO, pausedAt: new Date(Date.now() - 2 * MIN) });
		await si(cargar('leo', 0, 2));
		await reloj(CUMPLIDO);
		await no(cargar('ana', 2, 1));
		await no(cargar('eva', 2, 0, { m: 'm2' }));
		await no(cargar('eva', 0, 0, { m: 'm2' }));
		await si(juez(2, 1));
		// Si el juez suma minutos, se puede otra vez.
		await reloj({ ...CUMPLIDO, left: 60 * MIN });
		await si(cargar('eva', 2, 0, { m: 'm2' }));
	});
	it('justo en el borde: vale hasta el milisegundo en que llega a cero', async () => {
		await reloj({ left: 2000 });
		await si(cargar('ana', 2, 0));
		await new Promise((r) => setTimeout(r, 2100));
		await no(cargar('ana', 0, 2));
	});
	it('un reloj de otra ronda no cuenta, y nadie lo mueve para ganar tiempo', async () => {
		await reloj({ ...CUMPLIDO, roundId: 'r0' });
		await si(cargar('ana', 2, 0));
		await reloj(CUMPLIDO);
		for (const clock of [deleteField(), { roundId: 'r1', left: 50 * MIN, startedAt: serverTimestamp(), pausedAt: null }]) await no(updateDoc(doc(base('ana'), T), { clock }));
	});
	it('un jugador no cierra por tiempo las que faltan', async () => {
		await reloj(CUMPLIDO);
		for (const quien of ['ana', 'eva']) {
			const db = base(quien);
			const b = writeBatch(db);
			for (const m of ['m1', 'm2']) b.update(doc(db, R1, 'matches', m), { player1Score: 0, player2Score: 0, winnerId: '', status: 'completed' });
			b.update(doc(db, R1), { pending: 0, version: 2, status: 'completed', lastMatch: 'm1' });
			await no(b.commit());
		}
	});
});

describe('volver atrás a una ronda cerrada', () => {
	/** r2 en curso y r1 cerrada, con m1 cargada por ana. El juez vuelve a r1, con la app nueva o con una anterior. */
	async function volver(extra: object, quien = 'juez', torneo: object = {}) {
		const db = base(quien);
		const b = writeBatch(db);
		b.update(doc(db, T), { currentRound: 2, currentRoundId: 'r1', status: 'playing', ...extra, ...torneo });
		b.delete(doc(db, T, 'rounds/r2'));
		return b.commit();
	}
	beforeEach(async () => {
		await cargar('ana', 2, 0);
		await cargar('eva', 2, 0, { m: 'm2' });
		await sinReglas(async (db) => {
			await setDoc(doc(db, T, 'rounds/r2'), { id: 'r2', tournamentId: 't', roundNumber: 3, status: 'playing', createdAt: new Date(), pending: 0, version: 0 });
			await updateDoc(doc(db, T), { currentRound: 3, currentRoundId: 'r2' });
		});
	});
	const nadiePuede = async () => {
		for (const [quien, m] of [['ana', 'm1'], ['leo', 'm1'], ['eva', 'm2']]) for (const [a, b] of [[0, 2], [2, 1], [1, 1], [2, 0]]) await no(cargar(quien, a, b, { m }));
	};
	it('carga solo el juez, y ningún jugador la abre', async () => {
		await si(volver({ reopened: 'r1' }));
		await nadiePuede();
		for (const quien of ['ana', 'leo', 'ajeno', null]) for (const reopened of [deleteField(), '', 'r0', null]) {
			await no(updateDoc(doc(base(quien), T), { reopened }));
			const db = base(quien);
			const b = writeBatch(db);
			const marcador = { player1Score: 0, player2Score: 2, winnerId: 'leo' };
			b.update(doc(db, T), { reopened });
			b.update(doc(db, R1, 'matches/m1'), { ...marcador, status: 'completed', loadedBy: 'player2', report2: { ...marcador, times: 1 } });
			b.update(doc(db, R1), { version: 4, lastMatch: 'm1' });
			await no(b.commit());
		}
		for (const quien of ['ana', 'leo']) await no(updateDoc(doc(base(quien), T), { clock: { roundId: 'r1', left: 50 * MIN, startedAt: serverTimestamp(), pausedAt: null } }));
		await si(juez(0, 2));
	});
	it('con el reloj de nuevo se puede hasta el cero, y al sacarlo ya no', async () => {
		await volver({ reopened: 'r1' });
		await si(updateDoc(doc(base('juez'), T), { clock: { roundId: 'r1', left: 10 * MIN, startedAt: serverTimestamp(), pausedAt: null } }));
		await si(cargar('leo', 0, 2));
		await reloj({ pausedAt: new Date() });
		await si(cargar('ana', 2, 1));
		await reloj(CUMPLIDO);
		await nadiePuede();
		await reloj({ roundId: 'r2' });
		await nadiePuede();
		await si(updateDoc(doc(base('juez'), T), { clock: deleteField() }));
		await nadiePuede();
	});
	it('la marca es solo la ronda a la que se vuelve, y solo al volver', async () => {
		for (const reopened of ['r2', 'r0', '', null, 5, 'x', { a: 1 }]) await no(volver({ reopened }));
		for (const quien of ['ana', 'ajeno']) await no(volver({ reopened: 'r1' }, quien));
		await no(updateDoc(doc(base('juez'), T), { reopened: 'r2' }));
		await no(updateDoc(doc(base('juez'), T), { reopened: 'r2', clock: { roundId: 'r2', left: MIN, startedAt: serverTimestamp(), pausedAt: null } }));
		await no(updateDoc(doc(base('juez'), T), { status: 'completed', reopened: 'r2' }));
		await si(volver({ reopened: 'r1' }));
		for (const reopened of [deleteField(), 'r0']) await no(updateDoc(doc(base('juez'), T), { reopened }));
	});
	it('la marca de una ronda anterior no traba la siguiente', async () => {
		await volver({ reopened: 'r1' });
		const db = base('juez');
		const b = writeBatch(db);
		b.update(doc(db, T), { currentRound: 3, currentRoundId: 'r3', totalRounds: 3 });
		b.set(doc(db, T, 'rounds/r3'), { id: 'r3', tournamentId: 't', roundNumber: 3, status: 'playing', createdAt: serverTimestamp(), pending: 1, version: 0 });
		b.set(doc(db, T, 'rounds/r3/matches/m1'), partida('m1', 'r3', 'ana', 'leo'));
		await si(b.commit());
		await si(cargar('ana', 2, 0, { ronda: 'r3' }));
	});
	it('una app anterior vuelve atrás igual, sin dejar la marca', async () => {
		await si(volver({}));
		await si(cargar('leo', 0, 2));
	});
});

it('lo que se guarda no agrega datos que antes no se veían', async () => {
	await cargar('ana', 2, 0);
	expect(Object.keys(await leer(`${R1}/matches/m1`)).sort()).toEqual(['id', 'loadedBy', 'player1Id', 'player1Score', 'player2Id', 'player2Score', 'report1', 'roundId', 'status', 'winnerId']);
	await no(getDoc(doc(base(null), `${R1}/matches/m1`)));
});

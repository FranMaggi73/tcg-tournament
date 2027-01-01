// @ts-nocheck
// Pasa los datos viejos a la forma que usa la app sin servidor. Por defecto SOLO SIMULA: no escribe nada.
//
//   node scripts/migrar.mjs --proyecto ID                                simula y muestra qué cambiaría
//   node scripts/migrar.mjs --proyecto ID --aplicar                      guarda los cambios
//   node scripts/migrar.mjs --proyecto ID --aplicar --borrar-huerfanos   además borra restos de torneos ya eliminados
//
// Necesita GOOGLE_APPLICATION_CREDENTIALS con la clave de una cuenta de servicio (Consola de Firebase → Configuración
// → Cuentas de servicio). Se puede repetir: lo que ya está migrado no se toca. La explicación completa está en README.md.
import { pathToFileURL } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { calculateTotalRounds, computeStandings, outcomeOf } from '../frontend/src/lib/torneo/suizo.ts';

const CODIGO = /^[a-z0-9]{8}$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const sinEmails = (texto) => String(texto).replace(new RegExp(EMAIL, 'g'), '[email]');
class ErrorDeMigracion extends Error {}
/** El error de un documento, con su ruta y el campo si se sabe. Nunca muestra emails ni arrastra el error original. */
function errorEn(ruta, e) {
	const mensaje = String(e?.message ?? e);
	const campo = mensaje.match(/found in field ["`']?([^"`')]+)/)?.[1];
	return new ErrorDeMigracion(sinEmails(campo ? `En el documento ${ruta}, el campo «${campo}» falta o tiene un valor que no se puede guardar.` : `En el documento ${ruta}: ${mensaje}`));
}

/** Un nombre que se puede mostrar: si tenía un email queda solo lo de antes de la arroba. Nunca queda vacío. */
const nombreLimpio = (nombre, otro) => {
	const texto = typeof nombre === 'string' && nombre.trim() ? nombre : (otro ?? '');
	return texto.replace(new RegExp(EMAIL, 'g'), (e) => e.split('@')[0]).trim() || 'Jugador';
};

/** Cuentas de la app, para encontrar el UID de un email y el nombre de un perfil incompleto. */
async function leerCuentas(auth) {
	const uids = new Map();
	const nombres = new Map();
	let pagina;
	do {
		const { users, pageToken } = await auth.listUsers(1000, pagina);
		for (const u of users) {
			if (u.email) uids.set(u.email.toLowerCase(), u.uid);
			if (u.displayName) nombres.set(u.uid, u.displayName);
		}
		pagina = pageToken;
	} while (pagina);
	return { uids, nombres };
}

/** Documentos que todavía muestran un email donde lo puede leer otra persona. También mira restos de lo ya borrado. */
export async function emailsPublicos(db) {
	const visto = (...campos) => (d) => campos.some((c) => (c === 'email' ? !!d.get(c) : EMAIL.test(d.get(c) ?? '')));
	const [perfiles, jugadores, participantes] = await Promise.all([
		db.collection('users').get(), db.collectionGroup('players').get(), db.collectionGroup('participantes').get()
	]);
	return [
		...perfiles.docs.filter(visto('email', 'displayName')),
		...jugadores.docs.filter(visto('email', 'name')),
		...participantes.docs.filter(visto('email', 'nombre'))
	].map((d) => d.ref.path);
}

export async function migrar({ db, auth, aplicar = false, borrarHuerfanos = false, log: mostrar = console.log }) {
	const log = (texto) => mostrar(sinEmails(texto));
	const cuenta = {};
	/** Hace algo con un documento. Si falla por un dato raro, el error dice cuál era. */
	const en = async (ruta, hacer) => {
		try {
			return await hacer();
		} catch (e) {
			throw e instanceof ErrorDeMigracion ? e : errorEn(ruta, e);
		}
	};
	const sumar = (que) => (cuenta[que] = (cuenta[que] ?? 0) + 1);
	/** Junta cambios y los guarda de a grupos. Simulando, solo los cuenta. */
	async function guardar(cambios) {
		for (const c of cambios) sumar(c.que);
		// Lo que se borra va último: si se corta a la mitad no se pierde nada y se puede repetir.
		cambios = [...cambios.filter((c) => c.tipo !== 'borrar'), ...cambios.filter((c) => c.tipo === 'borrar')];
		for (let i = 0; i < cambios.length; i += 400) {
			const batch = db.batch();
			const grupo = cambios.slice(i, i + 400);
			for (const c of grupo) {
				try {
					if (c.tipo === 'borrar') batch.delete(c.ref);
					else if (c.tipo === 'crear') batch.set(c.ref, c.datos);
					else batch.update(c.ref, c.datos);
				} catch (e) {
					throw errorEn(c.origen ?? c.ref.path, e);
				}
			}
			// El envío se arma también al simular: así un dato que Firestore no acepta se ve antes de escribir nada.
			if (aplicar) await batch.commit().catch((e) => { throw errorEn(grupo.length === 1 ? grupo[0].ref.path : `${grupo[0].ref.path} o alguno de los ${grupo.length - 1} siguientes`, e); });
		}
	}

	const { uids, nombres } = await leerCuentas(auth);

	/** De lo que quedó de un torneo o pedido ya borrado, saca los emails sin borrar nada más. */
	const limpiarRestos = async (coleccion, campo) =>
		guardar((await coleccion.get()).docs
			.filter((d) => 'email' in d.data() || EMAIL.test(d.get(campo) ?? ''))
			.map((d) => ({
				tipo: 'editar', ref: d.ref, datos: { email: FieldValue.delete(), [campo]: nombreLimpio(d.get(campo)) },
				que: 'restos de torneos o pedidos ya eliminados: sacar emails públicos'
			})));

	// Perfiles: el email quedaba a la vista de cualquiera con sesión. De paso se completa lo que las reglas piden.
	const perfiles = [];
	for (const d of (await db.collection('users').get()).docs) await en(d.ref.path, () => {
		const u = d.data();
		const datos = {};
		if ('email' in u) datos.email = FieldValue.delete();
		const nombre = nombreLimpio(u.displayName, nombres.get(d.id)).slice(0, 100);
		if (nombre !== u.displayName) datos.displayName = nombre;
		if (u.photoURL && !(typeof u.photoURL === 'string' && u.photoURL.length <= 2000 && u.photoURL.startsWith('https://'))) datos.photoURL = null;
		if (Object.keys(datos).length > 0) perfiles.push({ tipo: 'editar', ref: d.ref, datos, que: 'perfiles: sacar el email y arreglar nombre o foto' });
	});
	await guardar(perfiles);

	// `listDocuments` también devuelve los torneos borrados que dejaron jugadores o rondas colgando.
	const torneos = await db.collection('tournaments').listDocuments();
	for (const ref of torneos) await en(ref.path, async () => {
		const snap = await ref.get();
		if (!snap.exists) {
			sumar(borrarHuerfanos ? 'torneos ya eliminados: borrar restos' : 'torneos ya eliminados con restos (se borran con --borrar-huerfanos)');
			if (!borrarHuerfanos) await limpiarRestos(ref.collection('players'), 'name');
			else if (aplicar) await db.recursiveDelete(ref);
			return;
		}
		const t = snap.data();
		const cambios = [];
		const delTorneo = {};

		let codigo = null;
		const codigos = await db.collection('tournament_codes').where('tournamentId', '==', ref.id).get();
		if (!codigos.empty) codigo = codigos.docs[0].id;
		if ('inviteCode' in t) {
			delTorneo.inviteCode = FieldValue.delete();
			if (!codigo && CODIGO.test(t.inviteCode)) {
				codigo = t.inviteCode;
				cambios.push({ tipo: 'crear', origen: ref.path, ref: db.doc(`tournament_codes/${codigo}`), datos: { tournamentId: ref.id, createdBy: t.createdBy }, que: 'torneos: pasar el código a un lugar privado' });
			}
		}

		const jugadores = (await ref.collection('players').get()).docs.map((d) => ({ ref: d.ref, id: d.id, datos: d.data() }));
		const ocupados = new Set(jugadores.map((j) => j.id));
		const vigentes = [];
		for (const j of jugadores) await en(j.ref.path, () => {
			// Los desempates viejos ya no se usan: la tabla nueva se calcula más abajo.
			const { email, draws, omw, gw, ogw, ...resto } = j.datos;
			if (email === undefined && 'uid' in resto && !('draws' in j.datos) && nombreLimpio(resto.name) === resto.name) {
				vigentes.push(j);
				return;
			}
			const limpio = typeof email === 'string' ? email.trim().toLowerCase() : '';
			const uid = resto.uid || uids.get(limpio) || '';
			if (limpio && !uid) sumar('aviso: jugadores sin cuenta conocida (quedan en el torneo, sin perfil)');
			let id = j.id;
			// En la inscripción todavía no hay partidas: el jugador pasa a tener su UID como id, igual que los nuevos.
			if (t.status === 'registration' && uid && uid !== j.id) {
				cambios.push({ tipo: 'borrar', ref: j.ref, que: 'jugadores: cambiar id por UID (torneos en inscripción)' });
				if (ocupados.has(uid)) {
					sumar('aviso: inscripciones repetidas que se unen en una');
					return;
				}
				ocupados.add(uid);
				id = uid;
			}
			const datos = { opponentWinPct: 0, opponentOpponentWinPct: 0, lostRoundsSquared: 0, rank: 0, ...resto, id, uid, name: nombreLimpio(resto.name) };
			const destino = ref.collection('players').doc(id);
			cambios.push({ tipo: 'crear', ref: destino, datos, que: 'jugadores: sacar el email y guardar el UID' });
			vigentes.push({ ref: destino, id, datos });
			if (limpio) {
				cambios.push({
					tipo: 'crear', ref: ref.collection('registrations').doc(id),
					datos: { uid, email: email.trim(), code: codigo ?? '', createdAt: Timestamp.now() },
					que: 'jugadores: guardar el email donde solo lo ve el juez'
				});
			}
		});

		const rondas = await Promise.all((await ref.collection('rounds').get()).docs.map(async (d) => ({
			ref: d.ref, id: d.id, datos: d.data(),
			partidas: (await d.ref.collection('matches').get()).docs.map((m) => m.data())
		})));
		for (const r of rondas) {
			if ('pending' in r.datos) continue;
			const pending = r.partidas.filter((m) => m.status !== 'completed').length;
			cambios.push({ tipo: 'editar', ref: r.ref, datos: { pending, version: 0, status: pending === 0 ? 'completed' : 'playing' }, que: 'rondas: contar resultados pendientes' });
		}
		const numeros = rondas.map((r) => r.datos.roundNumber);
		if (new Set(numeros).size !== numeros.length) log(`  aviso: el torneo «${t.name}» (${ref.id}) tiene rondas repetidas. Revisalo a mano.`);
		if (t.currentRoundId === undefined) {
			delTorneo.currentRoundId = t.currentRound > 0 ? (rondas.find((r) => r.datos.roundNumber === t.currentRound)?.id ?? '') : '';
		}
		if (t.currentRound > 0 && !t.totalRounds) {
			delTorneo.totalRounds = Math.max(calculateTotalRounds(vigentes.length), t.currentRound);
		}

		// La tabla se rehace desde las partidas: los números viejos podían estar sumados dos veces o en cero.
		if (t.currentRound > 0) {
			// Un empate viejo no tiene ganador: la tabla ya lo lee como doble derrota, sin tocar la partida.
			const cuentan = rondas
				.filter((r) => t.status === 'completed' || r.partidas.every((m) => m.status === 'completed'))
				.map((r) => ({ roundNumber: r.datos.roundNumber, matches: r.partidas }));
			const empates = cuentan.flatMap((r) => r.matches).filter((m) => outcomeOf(m) === 'double_loss').length;
			if (empates > 0) log(`  ${t.name}: ${empates} partidas sin ganador cuentan como doble derrota (0 puntos para los dos)`);
			const tabla = computeStandings(vigentes.map((j) => j.id), cuentan);
			for (const j of vigentes) {
				const nuevo = tabla[j.id];
				if (Object.keys(nuevo).every((k) => nuevo[k] === j.datos[k])) continue;
				log(`  ${t.name}: ${j.datos.name} ${j.datos.totalScore ?? 0} → ${nuevo.totalScore} puntos`);
				cambios.push({ tipo: 'editar', ref: j.ref, datos: nuevo, que: 'jugadores: recalcular la tabla' });
			}
		}
		if (Object.keys(delTorneo).length > 0) cambios.push({ tipo: 'editar', ref, datos: delTorneo, que: 'torneos: actualizar' });
		await guardar(cambios);
	});

	for (const ref of await db.collection('pedidos').listDocuments()) await en(ref.path, async () => {
		const p = await ref.get();
		if (!p.exists) {
			sumar(borrarHuerfanos ? 'pedidos ya eliminados: borrar restos' : 'pedidos ya eliminados con restos (se borran con --borrar-huerfanos)');
			if (!borrarHuerfanos) await limpiarRestos(ref.collection('participantes'), 'nombre');
			else if (aplicar) await db.recursiveDelete(ref);
			return;
		}
		const d = p.data();
		const cambios = [];
		if (!CODIGO.test(d.inviteCode ?? '')) log(`  aviso: el pedido «${d.nombre}» (${p.id}) no tiene un código válido.`);
		else if (!(await db.doc(`pedido_codes/${d.inviteCode}`).get()).exists) {
			cambios.push({
				tipo: 'crear', origen: p.ref.path, ref: db.doc(`pedido_codes/${d.inviteCode}`),
				datos: { pedidoId: p.id, organizadorId: d.organizadorId, nombre: d.nombre, vendedor: d.vendedor, estado: d.estado },
				que: 'pedidos: crear la ficha del link'
			});
		}
		for (const q of (await p.ref.collection('participantes').get()).docs) await en(q.ref.path, async () => {
			const { email, fcmToken, nombre, totalCartas } = q.data();
			if (email === undefined && fcmToken === undefined && nombreLimpio(nombre) === nombre && totalCartas !== undefined) return;
			// Con esta cuenta, las reglas saben a quién puede sacar el organizador al cerrar.
			const cartas = totalCartas ?? (await q.ref.collection('cartas').count().get()).data().count;
			cambios.push({
				tipo: 'editar', ref: q.ref,
				datos: { email: FieldValue.delete(), fcmToken: FieldValue.delete(), nombre: nombreLimpio(nombre), totalCartas: cartas },
				que: 'pedidos: sacar emails y contar las cartas de cada participante'
			});
		});
		await guardar(cambios);
	});
	return cuenta;
}

async function principal() {
	const args = process.argv.slice(2);
	const proyecto = args[args.indexOf('--proyecto') + 1];
	const conocidos = ['--proyecto', '--aplicar', '--borrar-huerfanos', proyecto];
	const raro = args.find((a) => !conocidos.includes(a));
	if (!args.includes('--proyecto') || !proyecto || proyecto.startsWith('--') || raro) {
		console.error(raro ? `No conozco la opción «${raro}».` : 'Falta indicar el proyecto: --proyecto ID');
		process.exit(1);
	}
	const aplicar = args.includes('--aplicar');
	initializeApp({ projectId: proyecto });
	console.log(`Proyecto: ${proyecto}. ${aplicar ? 'APLICANDO los cambios.' : 'Simulación: no se escribe nada.'}\n`);
	const db = getFirestore();
	const cuenta = await migrar({ db, auth: getAuth(), aplicar, borrarHuerfanos: args.includes('--borrar-huerfanos') });
	console.log('\nResumen:');
	for (const [que, n] of Object.entries(cuenta)) console.log(`  ${n} × ${que}`);
	if (Object.keys(cuenta).length === 0) console.log('  Nada para cambiar.');
	const quedan = await emailsPublicos(db);
	if (!aplicar) {
		console.log(`\nHoy hay ${quedan.length} documentos con un email a la vista de otras personas.`);
		if (Object.keys(cuenta).length > 0) console.log('Si está bien, repetí el comando con --aplicar.');
	} else if (quedan.length > 0) {
		console.error(`\nERROR: todavía hay ${quedan.length} documentos con un email a la vista:\n  ${quedan.join('\n  ')}\nNo sigas con la publicación.`);
		process.exitCode = 1;
	} else console.log('\nNo quedan emails a la vista de otras personas.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	await principal().catch((e) => {
		console.error(`\nERROR: ${sinEmails(e?.message ?? e)}\nLa migración se cortó. Corregí ese dato en la consola de Firebase y volvé a correrla: lo que ya se guardó no se repite.`);
		process.exitCode = 1;
	});
}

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
import { calculateTotalRounds, computeStandings } from '../frontend/src/lib/torneo/suizo.ts';

const CODIGO = /^[a-z0-9]{8}$/;
const sinEmail = (nombre) => (typeof nombre === 'string' && nombre.includes('@') ? nombre.split('@')[0] || 'Jugador' : nombre);

/** UID de cada email, según las cuentas de la app. */
async function uidPorEmail(auth) {
	const mapa = new Map();
	let pagina;
	do {
		const { users, pageToken } = await auth.listUsers(1000, pagina);
		for (const u of users) if (u.email) mapa.set(u.email.toLowerCase(), u.uid);
		pagina = pageToken;
	} while (pagina);
	return mapa;
}

export async function migrar({ db, auth, aplicar = false, borrarHuerfanos = false, log = console.log }) {
	const cuenta = {};
	const sumar = (que) => (cuenta[que] = (cuenta[que] ?? 0) + 1);
	/** Junta cambios y los guarda de a grupos. Simulando, solo los cuenta. */
	async function guardar(cambios) {
		for (const c of cambios) sumar(c.que);
		if (!aplicar) return;
		// Lo que se borra va último: si se corta a la mitad no se pierde nada y se puede repetir.
		cambios = [...cambios.filter((c) => c.tipo !== 'borrar'), ...cambios.filter((c) => c.tipo === 'borrar')];
		for (let i = 0; i < cambios.length; i += 400) {
			const batch = db.batch();
			for (const c of cambios.slice(i, i + 400)) {
				if (c.tipo === 'borrar') batch.delete(c.ref);
				else if (c.tipo === 'crear') batch.set(c.ref, c.datos);
				else batch.update(c.ref, c.datos);
			}
			await batch.commit();
		}
	}

	const uids = await uidPorEmail(auth);

	// Perfiles: el email quedaba a la vista de cualquiera con sesión.
	await guardar((await db.collection('users').get()).docs
		.filter((d) => 'email' in d.data())
		.map((d) => ({ tipo: 'editar', ref: d.ref, datos: { email: FieldValue.delete() }, que: 'perfiles: borrar email público' })));

	// `listDocuments` también devuelve los torneos borrados que dejaron jugadores o rondas colgando.
	const torneos = await db.collection('tournaments').listDocuments();
	for (const ref of torneos) {
		const snap = await ref.get();
		if (!snap.exists) {
			sumar(borrarHuerfanos ? 'torneos ya eliminados: borrar restos' : 'torneos ya eliminados con restos (se borran con --borrar-huerfanos)');
			if (aplicar && borrarHuerfanos) await db.recursiveDelete(ref);
			continue;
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
				cambios.push({ tipo: 'crear', ref: db.doc(`tournament_codes/${codigo}`), datos: { tournamentId: ref.id, createdBy: t.createdBy }, que: 'torneos: pasar el código a un lugar privado' });
			}
		}

		const jugadores = (await ref.collection('players').get()).docs.map((d) => ({ ref: d.ref, id: d.id, datos: d.data() }));
		const ocupados = new Set(jugadores.map((j) => j.id));
		const vigentes = [];
		for (const j of jugadores) {
			const { email, ...resto } = j.datos;
			if (email === undefined && 'uid' in resto) {
				vigentes.push(j);
				continue;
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
					continue;
				}
				ocupados.add(uid);
				id = uid;
			}
			const datos = { ...resto, id, uid, name: sinEmail(resto.name) };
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
		}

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
			const cuentan = rondas.filter((r) => t.status === 'completed' || r.partidas.every((m) => m.status === 'completed')).flatMap((r) => r.partidas);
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
	}

	for (const p of (await db.collection('pedidos').get()).docs) {
		const d = p.data();
		const cambios = [];
		if (!CODIGO.test(d.inviteCode ?? '')) log(`  aviso: el pedido «${d.nombre}» (${p.id}) no tiene un código válido.`);
		else if (!(await db.doc(`pedido_codes/${d.inviteCode}`).get()).exists) {
			cambios.push({
				tipo: 'crear', ref: db.doc(`pedido_codes/${d.inviteCode}`),
				datos: { pedidoId: p.id, organizadorId: d.organizadorId, nombre: d.nombre, vendedor: d.vendedor, estado: d.estado },
				que: 'pedidos: crear la ficha del link'
			});
		}
		for (const q of (await p.ref.collection('participantes').get()).docs) {
			const { email, fcmToken, nombre } = q.data();
			if (email === undefined && fcmToken === undefined && sinEmail(nombre) === nombre) continue;
			cambios.push({
				tipo: 'editar', ref: q.ref,
				datos: { email: FieldValue.delete(), fcmToken: FieldValue.delete(), nombre: sinEmail(nombre) || 'Jugador' },
				que: 'pedidos: sacar emails de participantes'
			});
		}
		await guardar(cambios);
	}
	return cuenta;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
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
	const cuenta = await migrar({ db: getFirestore(), auth: getAuth(), aplicar, borrarHuerfanos: args.includes('--borrar-huerfanos') });
	console.log('\nResumen:');
	for (const [que, n] of Object.entries(cuenta)) console.log(`  ${n} × ${que}`);
	if (Object.keys(cuenta).length === 0) console.log('  Nada para cambiar.');
	else if (!aplicar) console.log('\nSi está bien, repetí el comando con --aplicar.');
}

import { db } from '$lib/services/firebase';
import {
	collection,
	collectionGroup,
	doc,
	getDoc,
	getDocs,
	getDocsFromServer,
	increment,
	query,
	serverTimestamp,
	setDoc,
	deleteDoc,
	updateDoc,
	where,
	writeBatch,
	type DocumentReference,
	type WriteBatch
} from 'firebase/firestore';
import { AvisoError, accion, codigoDeError, enGrupos, nuevoCodigo, transaccion, usuarioActual } from '$lib/services/acciones';
import { cartaValida, montoValido, resumir } from '$lib/pedidos/calculos';
import { getUserProfile } from '$lib/services/user';
import type { Carta, MontosCobro, Participante, Pedido } from '$lib/types/pedidos';

type DatosCarta = Pick<Carta, 'nombre' | 'imagen' | 'cardId' | 'cantidad' | 'precioUnitario'> & { rareza?: string };

/** Hay gente con plata adelantada y sin cartas: se cierra solo si el organizador lo confirma. */
export class AbonosSinCartas extends AvisoError {
	constructor(readonly personas: Pick<Participante, 'uid' | 'nombre' | 'abono'>[]) {
		super('Hay abonos de gente que no tiene cartas. Confirmá si querés cerrar igual.');
	}
}

export interface PedidoPublico {
	pedidoId: string;
	nombre: string;
	vendedor: string;
	estado: Pedido['estado'];
}

const pedidoRef = (id: string) => doc(db, 'pedidos', id);
const participantesRef = (id: string) => collection(db, 'pedidos', id, 'participantes');
const cobroRef = (id: string, uid: string) => doc(db, 'notificaciones_pedido', uid, 'items', `cobro_${id}`);
const cartasRef = (id: string, uid: string) => collection(db, 'pedidos', id, 'participantes', uid, 'cartas');
const codigoRef = (codigo: string) => doc(db, 'pedido_codes', codigo);

// Cada aviso le hace comprobar a las reglas un participante distinto, y por envío admiten 20 documentos.
const AVISOS_POR_ENVIO = 12;

function aPedido(id: string, data: Record<string, any>): Pedido {
	return { ...data, id, creadoEn: data.creadoEn?.toDate?.() ?? new Date() } as Pedido;
}

async function miNombre(): Promise<string> {
	const user = usuarioActual();
	const perfil = await getUserProfile(user.uid).catch(() => null);
	return (perfil?.displayName || user.displayName || 'Jugador').slice(0, 100);
}

function participanteNuevo(uid: string, nombre: string, codigo: string) {
	return { uid, nombre, abono: 0, listo: false, codigo, totalCartas: 0 };
}

function datosDelCodigo(p: Pedido, estado: Pedido['estado'] = p.estado) {
	return { pedidoId: p.id, organizadorId: p.organizadorId, nombre: p.nombre, vendedor: p.vendedor, estado };
}

function cartaCompleta(id: string, carta: DatosCarta): Carta {
	if (!cartaValida(carta)) throw new AvisoError('La cantidad tiene que ser un número entero desde 1, y el precio no puede ser negativo.');
	return {
		id,
		nombre: carta.nombre,
		imagen: carta.imagen,
		cardId: carta.cardId,
		cantidad: carta.cantidad,
		precioUnitario: carta.precioUnitario,
		subtotal: carta.cantidad * carta.precioUnitario,
		rareza: carta.rareza || 'Sin especificar'
	};
}

async function leerMio(id: string): Promise<Pedido> {
	const snap = await getDoc(pedidoRef(id));
	if (!snap.exists()) throw new AvisoError('El pedido ya no existe.');
	const p = aPedido(id, snap.data());
	if (p.organizadorId !== usuarioActual().uid) throw new AvisoError('Solo el organizador puede hacer esto.');
	return p;
}

/** Lee todo desde el servidor. Si falla una sola lectura, falla entera: nunca se cobra con datos a medias. */
async function leerParticipantesYCartas(id: string) {
	const participantes = (await getDocsFromServer(participantesRef(id))).docs.map(
		(d) => ({ ...d.data(), uid: d.id, abono: d.data().abono ?? 0 }) as Participante
	);
	const listas = await Promise.all(
		participantes.map(async (p) =>
			(await getDocsFromServer(cartasRef(id, p.uid))).docs.map((d) => ({ ...d.data(), id: d.id }) as Carta)
		)
	);
	return { participantes, cartas: Object.fromEntries(participantes.map((p, i) => [p.uid, listas[i]])) };
}

/** Cambia el estado del pedido y lo que muestra su link, juntos. */
async function cambiarEstado(id: string, desde: Pedido['estado'][], estado: Pedido['estado'], extra: Partial<Pedido> = {}) {
	return transaccion(async (tx) => {
		const snap = await tx.get(pedidoRef(id));
		if (!snap.exists()) throw new AvisoError('El pedido ya no existe.');
		const p = aPedido(id, snap.data());
		if (p.organizadorId !== usuarioActual().uid) throw new AvisoError('Solo el organizador puede hacer esto.');
		if (!desde.includes(p.estado)) throw new AvisoError('El pedido ya había cambiado de estado. Recargá la página.');
		tx.update(pedidoRef(id), { estado, ...extra });
		// `set` también lo crea si el pedido es viejo y todavía no tenía.
		tx.set(codigoRef(p.inviteCode), datosDelCodigo(p, estado));
		return p;
	});
}

/** Agrega o borra una carta propia y actualiza la cuenta de su ficha en el mismo envío, como piden las reglas. */
async function cambiarCarta(id: string, cartaId: string, cuanto: 1 | -1, cambio: (batch: WriteBatch) => void) {
	const ficha = doc(participantesRef(id), usuarioActual().uid);
	const batch = writeBatch(db);
	cambio(batch);
	batch.update(ficha, { totalCartas: increment(cuanto), ultimaCarta: cartaId });
	try {
		await batch.commit();
	} catch (e) {
		if (codigoDeError(e) !== 'permission-denied') throw e;
		// Las fichas viejas sin migrar no llevan la cuenta, y no se puede empezar a contar por la mitad.
		const datos = (await getDoc(ficha)).data();
		if (!datos || 'totalCartas' in datos) throw e;
		const simple = writeBatch(db);
		cambio(simple);
		await simple.commit();
	}
}

const MONTOS: (keyof MontosCobro)[] = ['subtotalCartas', 'costoEnvioPropio', 'total', 'abono', 'restante'];

/** Manda avisos de a grupos, uno por persona, pedido y tipo. Devuelve cuántos no salieron. */
async function avisar(avisos: { uid: string; datos: ReturnType<typeof avisoBase>; cobro?: MontosCobro }[]): Promise<number> {
	let fallaron = 0;
	for (const grupo of enGrupos(avisos, AVISOS_POR_ENVIO)) {
		const batch = writeBatch(db);
		for (const { uid, datos, cobro } of grupo) {
			batch.set(doc(db, 'notificaciones_pedido', uid, 'items', `${datos.tipo}_${datos.pedidoId}`), { ...datos, ...cobro });
			if (cobro) batch.update(doc(participantesRef(datos.pedidoId), uid), { ultimoCobro: { ...cobro, en: serverTimestamp() } });
		}
		await batch.commit().catch((e) => {
			console.error('No se pudieron mandar avisos:', e);
			fallaron += grupo.length;
		});
	}
	return fallaron;
}

const avisoBase = (p: Pedido, tipo: 'cobro' | 'llegada') => ({
	pedidoId: p.id,
	pedidoNombre: p.nombre,
	remitenteId: usuarioActual().uid,
	tipo,
	leida: false,
	creadaEn: serverTimestamp()
});

async function borrarTodo(refs: DocumentReference[]) {
	for (const grupo of enGrupos(refs, 400)) {
		const batch = writeBatch(db);
		grupo.forEach((ref) => batch.delete(ref));
		await batch.commit();
	}
}

export const pedidosApi = {
	crearPedido: (nombre: string, vendedor: string) =>
		accion(async () => {
			const { uid } = usuarioActual();
			const ref = doc(collection(db, 'pedidos'));
			const pedido = {
				id: ref.id,
				nombre: nombre.trim().slice(0, 100),
				vendedor: vendedor.trim().slice(0, 100),
				organizadorId: uid,
				estado: 'abierto' as const,
				costoEnvio: 0,
				tracking: '',
				courier: '',
				inviteCode: nuevoCodigo()
			};
			const miembro = participanteNuevo(uid, await miNombre(), pedido.inviteCode);
			const batch = writeBatch(db);
			batch.set(ref, { ...pedido, creadoEn: serverTimestamp() });
			batch.set(doc(participantesRef(ref.id), uid), miembro);
			batch.set(codigoRef(pedido.inviteCode), datosDelCodigo({ ...pedido, creadoEn: new Date() }));
			await batch.commit();
			return { id: ref.id, inviteCode: pedido.inviteCode };
		}),

	/** Los pedidos viejos no tenían ficha para el link: la crea el organizador al abrirlos. */
	asegurarCodigo: (p: Pedido) =>
		accion(async () => {
			if (!(await getDoc(codigoRef(p.inviteCode))).exists()) await setDoc(codigoRef(p.inviteCode), datosDelCodigo(p));
		}),

	obtenerPorInviteCode: (codigo: string) =>
		accion(async () => {
			const limpio = codigo.trim().toLowerCase();
			const snap = /^[a-z0-9]{8}$/.test(limpio) ? await getDoc(codigoRef(limpio)) : null;
			if (!snap?.exists()) throw new AvisoError('No encontramos ese pedido.');
			return snap.data() as PedidoPublico;
		}),

	listarPedidos: () =>
		accion(async () => {
			const { uid } = usuarioActual();
			const [propios, participaciones] = await Promise.all([
				getDocs(query(collection(db, 'pedidos'), where('organizadorId', '==', uid))),
				getDocs(query(collectionGroup(db, 'participantes'), where('uid', '==', uid)))
			]);
			const lista = new Map(propios.docs.map((d) => [d.id, aPedido(d.id, d.data())]));
			const faltan = participaciones.docs.map((d) => d.ref.parent.parent!.id).filter((id) => !lista.has(id));
			const otros = await Promise.all(faltan.map((id) => getDoc(pedidoRef(id)).catch(() => null)));
			for (const d of otros) if (d?.exists()) lista.set(d.id, aPedido(d.id, d.data()));
			return [...lista.values()].sort((a, b) => b.creadoEn.getTime() - a.creadoEn.getTime());
		}),

	unirseAPedido: (id: string, codigo: string) =>
		accion(async () => {
			const { uid } = usuarioActual();
			const limpio = codigo.trim().toLowerCase();
			try {
				await setDoc(doc(participantesRef(id), uid), participanteNuevo(uid, await miNombre(), limpio));
			} catch (e) {
				if (codigoDeError(e) !== 'permission-denied') throw e;
				// Quien ya participa puede leer su ficha; el resto, no.
				const yo = await getDoc(doc(participantesRef(id), uid)).catch(() => null);
				throw new AvisoError(
					yo?.exists() ? 'Ya participás en este pedido.' : 'No se pudo entrar: el pedido ya no está abierto o el código cambió.'
				);
			}
		}),

	agregarCarta: (id: string, carta: DatosCarta) =>
		accion(async () => {
			const ref = doc(cartasRef(id, usuarioActual().uid));
			const datos = cartaCompleta(ref.id, carta);
			await cambiarCarta(id, ref.id, 1, (batch) => batch.set(ref, datos));
		}),

	editarCarta: (id: string, cartaId: string, carta: DatosCarta) =>
		accion(async () => {
			await setDoc(doc(cartasRef(id, usuarioActual().uid), cartaId), cartaCompleta(cartaId, carta));
		}),

	eliminarCarta: (id: string, cartaId: string) =>
		accion(() => cambiarCarta(id, cartaId, -1, (batch) => batch.delete(doc(cartasRef(id, usuarioActual().uid), cartaId)))),

	/**
	 * Cierra el pedido. Primero lo congela para que nadie cambie cartas a mitad de la cuenta; si algo falla, lo descongela
	 * y queda abierto. Devuelve cuántos avisos de cobro no salieron.
	 * Si alguien sin cartas tiene un abono, tira `AbonosSinCartas` salvo que su uid venga en `abonosVistos`.
	 */
	cerrarPedido: (id: string, costoEnvio: number, abonosVistos: string[] = []) =>
		accion(async () => {
			if (!montoValido(costoEnvio)) throw new AvisoError('El costo de envío no puede ser negativo.');
			const p = await leerMio(id);
			if (p.estado !== 'abierto') throw new AvisoError('El pedido ya no está abierto.');
			await updateDoc(pedidoRef(id), { congelado: true });
			try {
				const { participantes, cartas } = await leerParticipantesYCartas(id);
				for (const q of participantes) {
					if (!cartas[q.uid].every(cartaValida)) {
						throw new AvisoError(`${q.nombre} tiene una carta con cantidad o precio inválido. Tiene que corregirla antes de cerrar.`);
					}
				}
				// Quien no cargó cartas sale del pedido, salvo que tenga un abono: no se pierde el registro del pago.
				// Las reglas lo comprueban con `totalCartas`; una ficha vieja sin esa cuenta se queda, y no paga nada.
				const sinCartas = participantes.filter((q) => cartas[q.uid].length === 0 && !q.abono && q.totalCartas === 0 && q.uid !== p.organizadorId);
				const quedan = participantes.filter((q) => !sinCartas.includes(q));
				if (!quedan.some((q) => cartas[q.uid].length > 0)) throw new AvisoError('Ningún participante tiene cartas cargadas.');
				const conAbono = quedan.filter((q) => cartas[q.uid].length === 0 && q.abono > 0 && q.uid !== p.organizadorId);
				if (conAbono.some((q) => !abonosVistos.includes(q.uid))) throw new AbonosSinCartas(conAbono);

				const batch = writeBatch(db);
				batch.update(pedidoRef(id), { estado: 'cerrado', costoEnvio, congelado: false, cerradoEn: serverTimestamp() });
				batch.set(codigoRef(p.inviteCode), datosDelCodigo(p, 'cerrado'));
				for (const q of sinCartas) batch.delete(doc(participantesRef(id), q.uid));
				await batch.commit();

				// Si ya se había cerrado antes, también se le avisa a quien quedó en cero: reemplaza el cobro viejo.
				const cobros = resumir({ estado: 'cerrado', costoEnvio }, quedan, cartas)
					.filter((r) => r.uid !== p.organizadorId && (r.restante > 0 || !!p.cerradoEn))
					// Si los montos no cambiaron desde el último cobro, ya los sabe: no se repite aunque lo haya borrado.
					.filter((r) => {
						const ultimo = quedan.find((q) => q.uid === r.uid)?.ultimoCobro;
						return !ultimo || MONTOS.some((m) => ultimo[m] !== r[m]);
					})
					.map(({ uid, subtotalCartas, costoEnvioPropio, total, abono, restante }) => ({
						uid,
						datos: avisoBase(p, 'cobro'),
						cobro: { subtotalCartas, costoEnvioPropio, total, abono, restante }
					}));
				const avisosFallidos = await avisar(cobros);
				// A quien salió en este cierre se le retira el cobro del cierre anterior: ya no debe nada.
				for (const grupo of enGrupos(sinCartas.filter((q) => q.ultimoCobro), AVISOS_POR_ENVIO)) {
					await borrarTodo(grupo.map((q) => cobroRef(id, q.uid))).catch((e) => console.error('No se pudieron retirar cobros viejos:', e));
				}
				return { avisosFallidos };
			} catch (e) {
				// Si el cierre llegó a guardarse, esto se rechaza y no cambia nada.
				await updateDoc(pedidoRef(id), { congelado: false }).catch(() => {});
				throw e;
			}
		}),

	/** Si un cierre quedó por la mitad, el pedido sigue congelado: lo destraba el organizador al entrar. Un borrado no se destraba. */
	descongelar: (id: string) => accion(() => updateDoc(pedidoRef(id), { congelado: false })),

	reabrirPedido: (id: string) =>
		accion(async () => {
			await cambiarEstado(id, ['cerrado'], 'abierto', { costoEnvio: 0 });
		}),

	actualizarTracking: (id: string, tracking: string, courier: string) =>
		accion(async () => {
			if (!tracking.trim() || !courier) throw new AvisoError('Completá el número de tracking y el courier.');
			await cambiarEstado(id, ['cerrado', 'en_camino'], 'en_camino', { tracking: tracking.trim().slice(0, 100), courier });
		}),

	/** Devuelve cuántos avisos de llegada no salieron. */
	marcarEntregado: (id: string) =>
		accion(async () => {
			const p = await cambiarEstado(id, ['cerrado', 'en_camino'], 'entregado');
			const participantes = await getDocsFromServer(participantesRef(id));
			const avisos = participantes.docs
				.filter((d) => d.id !== p.organizadorId)
				.map((d) => ({ uid: d.id, datos: avisoBase(p, 'llegada') }));
			return { avisosFallidos: await avisar(avisos) };
		}),

	/** Borra un pedido abierto con todo lo que tiene adentro. Si se corta, se puede repetir. */
	eliminarPedido: (id: string) =>
		accion(async () => {
			const p = await leerMio(id);
			if (p.estado !== 'abierto') throw new AvisoError('Solo se pueden eliminar pedidos abiertos.');
			if (!p.borrando) await updateDoc(pedidoRef(id), { congelado: true, borrando: true });
			const { participantes, cartas } = await leerParticipantesYCartas(id);
			for (const q of participantes) {
				const cobro = q.ultimoCobro ? [cobroRef(id, q.uid)] : [];
				await borrarTodo([doc(participantesRef(id), q.uid), ...cobro, ...cartas[q.uid].map((c) => doc(cartasRef(id, q.uid), c.id))]);
			}
			await borrarTodo([codigoRef(p.inviteCode)]).catch(() => {});
			await deleteDoc(pedidoRef(id));
		}),

	salirDePedido: (id: string) =>
		accion(async () => {
			const { uid } = usuarioActual();
			const abono = (await getDoc(doc(participantesRef(id), uid))).data()?.abono ?? 0;
			if (abono > 0) throw new AvisoError('Tenés un abono cargado. Arreglalo con el organizador: cuando lo deje en 0 vas a poder salir.');
			// También se van los cobros de un cierre anterior: al salir ya no se debe nada.
			const [cartas, avisos] = await Promise.all([
				getDocsFromServer(cartasRef(id, uid)),
				getDocsFromServer(query(collection(db, 'notificaciones_pedido', uid, 'items'), where('pedidoId', '==', id)))
			]);
			const cobros = avisos.docs.filter((d) => d.data().tipo === 'cobro');
			// La ficha va en el primer envío: las reglas dejan borrar varias cartas juntas solo si se va con ellas.
			await borrarTodo([doc(participantesRef(id), uid), ...[...cobros, ...cartas.docs].map((d) => d.ref)]);
		}),

	actualizarAbono: (id: string, uid: string, abono: number) =>
		accion(async () => {
			if (!montoValido(abono)) throw new AvisoError('El abono no puede ser negativo.');
			await updateDoc(doc(participantesRef(id), uid), { abono });
		}),

	actualizarListo: (id: string, listo: boolean) =>
		accion(() => updateDoc(doc(participantesRef(id), usuarioActual().uid), { listo }))
};

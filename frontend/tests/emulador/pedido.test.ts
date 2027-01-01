import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, como, sesion, sinReglas } from './entorno';

const servidor = vi.hoisted(() => ({ falla: '' }));
vi.mock('$lib/services/firebase', () => ({ get db() { return sesion.db; }, get auth() { return sesion.auth; } }));
// Permite simular que falla la lectura de las cartas de una persona.
vi.mock('firebase/firestore', async (original) => {
	const real = await original<typeof import('firebase/firestore')>();
	return {
		...real,
		getDocsFromServer: (q: Parameters<typeof real.getDocsFromServer>[0]) =>
			servidor.falla && (q as { path?: string }).path?.endsWith(servidor.falla)
				? Promise.reject(Object.assign(new Error('sin red'), { code: 'unavailable' }))
				: real.getDocsFromServer(q)
	};
});
const { AbonosSinCartas, pedidosApi } = await import('$lib/services/pedidos_api');
const { friendshipApi } = await import('$lib/services/friends');
const { invitarAPedido } = await import('$lib/services/notifications');
type Pedido = import('$lib/types/pedidos').Pedido;

beforeAll(async () => {
	await abrirEntorno('pedido');
	await sinReglas(async (db) => {
		for (const uid of ['org', 'ana', 'leo', 'mia']) await setDoc(doc(db, 'users', uid), { uid, displayName: `Nombre ${uid}`, photoURL: null, updatedAt: new Date() });
	});
});
afterAll(cerrarEntorno);

const carta = (cantidad: number, precioUnitario: number) => ({ nombre: 'Dark Magician', imagen: 'https://images.ygoprodeck.com/x.jpg', cardId: 46986414, cantidad, precioUnitario });
const leer = async (id: string) => (await getDoc(doc(base('org'), 'pedidos', id))).data() as Pedido;
const avisos = async (uid: string) => (await getDocs(collection(base(uid), 'notificaciones_pedido', uid, 'items'))).docs.map((d) => d.data());

describe('recorrido completo de un pedido', () => {
	it('crear, invitar, cargar, cerrar, reabrir, despachar y entregar', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido(' Pedido Agosto ', 'Tienda');
		await friendshipApi.addFriend('ana');
		await expect(friendshipApi.addFriend('ana')).rejects.toThrow('Ya le mandaste');
		await expect(friendshipApi.addFriend('nadie')).rejects.toThrow('No existe nadie');
		como('ana');
		await expect(friendshipApi.addFriend('org')).rejects.toThrow('ya te mandó');
		const [solicitud] = await friendshipApi.getPendingRequests();
		await friendshipApi.updateStatus(solicitud.id, 'accepted');
		como('org');
		const [amistad] = await friendshipApi.getFriends();
		await invitarAPedido('ana', amistad.id, await leer(id), 'Org');
		await expect(invitarAPedido('ana', amistad.id, await leer(id), 'Org')).rejects.toThrow('invitación pendiente');

		como('ana');
		const [invitacion] = await avisos('ana');
		await pedidosApi.unirseAPedido(invitacion.pedidoId, invitacion.inviteCode);
		await expect(pedidosApi.unirseAPedido(id, inviteCode)).rejects.toThrow('Ya participás');
		expect((await pedidosApi.listarPedidos()).map((p) => p.nombre)).toEqual(['Pedido Agosto']);
		for (const uid of ['leo', 'mia']) {
			como(uid);
			await expect(pedidosApi.unirseAPedido(id, 'aaaaaaaa')).rejects.toThrow('No se pudo entrar');
			const publico = await pedidosApi.obtenerPorInviteCode(inviteCode);
			expect(publico).toMatchObject({ nombre: 'Pedido Agosto', vendedor: 'Tienda', estado: 'abierto' });
			await pedidosApi.unirseAPedido(publico.pedidoId, inviteCode);
		}

		como('ana');
		await pedidosApi.agregarCarta(id, carta(3, 10.1));
		await pedidosApi.agregarCarta(id, carta(1, 0.1));
		await expect(pedidosApi.agregarCarta(id, carta(-1, 5))).rejects.toThrow('cantidad');
		const [primera] = (await getDocs(collection(base('ana'), 'pedidos', id, 'participantes', 'ana', 'cartas'))).docs;
		await pedidosApi.editarCarta(id, primera.id, carta(2, 50));
		await pedidosApi.actualizarListo(id, true);
		como('leo');
		await pedidosApi.agregarCarta(id, carta(1, 20));
		como('org');
		await pedidosApi.actualizarAbono(id, 'leo', 5);

		// Si falla la lectura de alguien, no se cierra, no se avisa y el pedido sigue abierto y editable.
		servidor.falla = 'participantes/leo/cartas';
		await expect(pedidosApi.cerrarPedido(id, 100)).rejects.toThrow('No hay conexión');
		servidor.falla = '';
		expect(await leer(id)).toMatchObject({ estado: 'abierto', congelado: false });
		expect(await avisos('leo')).toEqual([]);

		expect(await pedidosApi.cerrarPedido(id, 100)).toEqual({ avisosFallidos: 0 });
		expect(await leer(id)).toMatchObject({ estado: 'cerrado', costoEnvio: 100, congelado: false });
		// Mia no cargó cartas: sale del pedido y no paga envío.
		expect((await getDocs(collection(base('org'), 'pedidos', id, 'participantes'))).docs.map((d) => d.id).sort()).toEqual(['ana', 'leo', 'org']);
		expect((await avisos('leo'))[0]).toMatchObject({ tipo: 'cobro', subtotalCartas: 20, costoEnvioPropio: 50, total: 70, abono: 5, restante: 65 });
		como('leo');
		await expect(pedidosApi.agregarCarta(id, carta(1, 1))).rejects.toThrow('permiso');
		await expect(pedidosApi.salirDePedido(id)).rejects.toThrow('abono cargado');
		expect((await pedidosApi.obtenerPorInviteCode(inviteCode)).estado).toBe('cerrado');

		como('org');
		await pedidosApi.reabrirPedido(id);
		// Volver a cerrar reemplaza el cobro, no lo repite.
		await pedidosApi.cerrarPedido(id, 40);
		expect(await avisos('leo')).toHaveLength(1);
		expect((await avisos('leo'))[0]).toMatchObject({ total: 40, abono: 5, restante: 35 });
		await pedidosApi.reabrirPedido(id);
		await pedidosApi.actualizarAbono(id, 'leo', 20);
		await pedidosApi.cerrarPedido(id, 0);
		expect((await avisos('leo'))[0]).toMatchObject({ total: 20, abono: 20, restante: 0 });
		await pedidosApi.reabrirPedido(id);
		como('leo');
		// Con plata adelantada no se puede salir: se perdería el registro.
		await expect(pedidosApi.salirDePedido(id)).rejects.toThrow('abono cargado');
		como('org');
		await pedidosApi.actualizarAbono(id, 'leo', 0);
		como('leo');
		await pedidosApi.salirDePedido(id);
		expect(await pedidosApi.listarPedidos()).toEqual([]);
		como('org');
		await pedidosApi.cerrarPedido(id, 0);
		await expect(pedidosApi.cerrarPedido(id, 0)).rejects.toThrow('ya no está abierto');
		await expect(pedidosApi.actualizarTracking(id, ' ', 'OCA')).rejects.toThrow('Completá');
		await pedidosApi.actualizarTracking(id, 'AR123', 'OCA');
		expect(await leer(id)).toMatchObject({ estado: 'en_camino', tracking: 'AR123', courier: 'OCA' });
		expect(await pedidosApi.marcarEntregado(id)).toEqual({ avisosFallidos: 0 });
		expect((await avisos('ana')).map((a) => a.tipo)).toContain('llegada');
		await expect(pedidosApi.reabrirPedido(id)).rejects.toThrow('ya había cambiado');
	});

	it('40 participantes: cerrar y entregar avisa a todos', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido('Grande', 'Tienda');
		for (let i = 0; i < 40; i++) {
			como(`u${i}`);
			await pedidosApi.unirseAPedido(id, inviteCode);
			if (i < 30) await pedidosApi.agregarCarta(id, carta(1, 10));
		}
		como('org');
		expect(await pedidosApi.cerrarPedido(id, 30)).toEqual({ avisosFallidos: 0 });
		await pedidosApi.reabrirPedido(id);
		expect(await pedidosApi.cerrarPedido(id, 60)).toEqual({ avisosFallidos: 0 });
		expect(await pedidosApi.marcarEntregado(id)).toEqual({ avisosFallidos: 0 });
		expect((await avisos('u29')).map((a) => a.tipo).sort()).toEqual(['cobro', 'llegada']);
		expect(await avisos('u35')).toEqual([]);
	}, 60_000);

	it('un cobro borrado no vuelve si el monto es el mismo, y sí si cambia', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido('Cobros', 'X');
		como('ana');
		await pedidosApi.unirseAPedido(id, inviteCode);
		await pedidosApi.agregarCarta(id, carta(1, 10));
		const cobros = async () => (await avisos('ana')).filter((a) => a.pedidoId === id);
		como('org');
		await pedidosApi.cerrarPedido(id, 5);
		expect(await cobros()).toMatchObject([{ total: 15 }]);
		await deleteDoc(doc(base('ana'), 'notificaciones_pedido/ana/items', `cobro_${id}`));
		await pedidosApi.reabrirPedido(id);
		expect(await pedidosApi.cerrarPedido(id, 5)).toEqual({ avisosFallidos: 0 });
		expect(await cobros()).toEqual([]);
		await pedidosApi.reabrirPedido(id);
		expect(await pedidosApi.cerrarPedido(id, 8)).toEqual({ avisosFallidos: 0 });
		expect(await cobros()).toMatchObject([{ total: 18, restante: 18 }]);
	});

	it('quien deja el pedido después de reabrirlo no sigue viendo el cobro viejo', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido('Salidas', 'X');
		await pedidosApi.agregarCarta(id, carta(1, 10));
		for (const uid of ['ana', 'leo', 'mia']) {
			como(uid);
			await pedidosApi.unirseAPedido(id, inviteCode);
			for (let i = 0; i < 3; i++) await pedidosApi.agregarCarta(id, carta(1, 10));
		}
		const cobros = async (uid: string) => (await avisos(uid)).filter((a) => a.pedidoId === id && a.tipo === 'cobro');
		como('org');
		await pedidosApi.cerrarPedido(id, 40);
		for (const uid of ['ana', 'leo', 'mia']) expect(await cobros(uid)).toMatchObject([{ restante: 40 }]);
		await pedidosApi.reabrirPedido(id);

		// Ana sale por su cuenta. También se va un cobro de los de antes, con id al azar.
		await sinReglas((db) => setDoc(doc(db, 'notificaciones_pedido/ana/items/azar'), { pedidoId: id, tipo: 'cobro', restante: 40, leida: false }));
		como('ana');
		await pedidosApi.salirDePedido(id);
		expect(await cobros('ana')).toEqual([]);
		// Leo borra sus cartas y sale al cerrar.
		como('leo');
		for (const c of (await getDocs(collection(base('leo'), 'pedidos', id, 'participantes/leo/cartas'))).docs) await pedidosApi.eliminarCarta(id, c.id);
		como('org');
		expect(await pedidosApi.cerrarPedido(id, 40)).toEqual({ avisosFallidos: 0 });
		expect((await getDocs(collection(base('org'), 'pedidos', id, 'participantes'))).docs.map((d) => d.id).sort()).toEqual(['mia', 'org']);
		expect(await cobros('leo')).toEqual([]);
		expect(await cobros('mia')).toMatchObject([{ restante: 50 }]);
		// Y a Mia, si el pedido se reabre y se borra.
		await pedidosApi.reabrirPedido(id);
		await pedidosApi.eliminarPedido(id);
		expect(await cobros('mia')).toEqual([]);
	});

	it('si alguien sin cartas tiene un abono, cerrar pide confirmación y no lo saca', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido('Con abono', 'X');
		await pedidosApi.agregarCarta(id, carta(1, 10));
		como('mia');
		await pedidosApi.unirseAPedido(id, inviteCode);
		como('org');
		await pedidosApi.actualizarAbono(id, 'mia', 7);
		const ficha = async () => (await getDoc(doc(base('org'), 'pedidos', id, 'participantes', 'mia'))).data();
		const aviso = await pedidosApi.cerrarPedido(id, 30).catch((e) => e);
		expect(aviso).toBeInstanceOf(AbonosSinCartas);
		expect(aviso.personas).toMatchObject([{ uid: 'mia', nombre: 'Nombre mia', abono: 7 }]);
		// Haber confirmado por otra persona no alcanza.
		await expect(pedidosApi.cerrarPedido(id, 30, ['ana'])).rejects.toBeInstanceOf(AbonosSinCartas);
		expect(await leer(id)).toMatchObject({ estado: 'abierto', congelado: false });

		await pedidosApi.cerrarPedido(id, 30, ['mia']);
		expect(await leer(id)).toMatchObject({ estado: 'cerrado' });
		expect(await ficha()).toMatchObject({ abono: 7 });
		expect((await avisos('mia')).filter((a) => a.pedidoId === id)).toEqual([]);

		// Con el abono devuelto, el cierre siguiente ya no pregunta y la persona sale.
		await pedidosApi.reabrirPedido(id);
		await pedidosApi.actualizarAbono(id, 'mia', 0);
		await pedidosApi.cerrarPedido(id, 30);
		expect(await ficha()).toBeUndefined();
	});

	it('un rechazo de amistad se respeta', async () => {
		como('leo');
		await friendshipApi.addFriend('mia');
		como('mia');
		const [solicitud] = await friendshipApi.getPendingRequests();
		await friendshipApi.updateStatus(solicitud.id, 'declined');
		como('leo');
		await expect(friendshipApi.addFriend('mia')).rejects.toThrow('rechazó');
		como('mia');
		await friendshipApi.addFriend('leo');
		como('leo');
		expect(await friendshipApi.getPendingRequests()).toHaveLength(1);
	});

	it('eliminar un pedido borra todo lo de adentro', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido('Para borrar', 'X');
		como('ana');
		await pedidosApi.unirseAPedido(id, inviteCode);
		await pedidosApi.agregarCarta(id, carta(1, 1));
		await expect(pedidosApi.eliminarPedido(id)).rejects.toThrow('Solo el organizador');
		como('org');
		await pedidosApi.eliminarPedido(id);
		const quedan = await sinReglas(async (db) => (await Promise.all(['participantes', 'cartas'].map((c) => getDocs(collectionGroup(db, c))))).flatMap((s) => s.docs).filter((d) => d.ref.path.includes(id)));
		expect(quedan).toEqual([]);
		await expect(pedidosApi.obtenerPorInviteCode(inviteCode)).rejects.toThrow('No encontramos');
	});

	it('un borrado que se corta deja el pedido marcado e inutilizable, y se puede terminar', async () => {
		como('org');
		const { id, inviteCode } = await pedidosApi.crearPedido('Se corta', 'X');
		await pedidosApi.agregarCarta(id, carta(1, 1));
		for (const uid of ['ana', 'leo']) {
			como(uid);
			await pedidosApi.unirseAPedido(id, inviteCode);
			await pedidosApi.agregarCarta(id, carta(1, 1));
		}
		como('org');
		servidor.falla = 'participantes/leo/cartas';
		await expect(pedidosApi.eliminarPedido(id)).rejects.toThrow('No hay conexión');
		servidor.falla = '';
		expect((await pedidosApi.listarPedidos()).find((p) => p.id === id)).toMatchObject({ borrando: true });
		// Además, una de las fichas ya se había borrado con sus cartas.
		await sinReglas(async (db) => {
			const cartas = await getDocs(collection(db, 'pedidos', id, 'participantes', 'ana', 'cartas'));
			for (const ref of [...cartas.docs.map((d) => d.ref), doc(db, 'pedidos', id, 'participantes', 'ana')]) await deleteDoc(ref);
		});
		for (const intento of [() => pedidosApi.descongelar(id), () => pedidosApi.cerrarPedido(id, 0), () => pedidosApi.agregarCarta(id, carta(1, 1))]) await expect(intento()).rejects.toThrow('permiso');
		como('mia');
		await expect(pedidosApi.unirseAPedido(id, inviteCode)).rejects.toThrow('No se pudo entrar');
		como('org');
		await pedidosApi.eliminarPedido(id);
		const quedan = await sinReglas(async (db) => (await Promise.all(['participantes', 'cartas'].map((c) => getDocs(collectionGroup(db, c))))).flatMap((s) => s.docs).filter((d) => d.ref.path.includes(id)));
		expect(quedan).toEqual([]);
		expect((await pedidosApi.listarPedidos()).some((p) => p.id === id)).toBe(false);
	});

	it('un pedido viejo sin ficha del link la recupera, y sirve para entrar', async () => {
		await sinReglas(async (db) => {
			await setDoc(doc(db, 'pedidos', 'viejo'), { id: 'viejo', nombre: 'Viejo', vendedor: 'V', organizadorId: 'org', estado: 'abierto', costoEnvio: 0, tracking: '', courier: '', inviteCode: 'c1b2c3d4', creadoEn: new Date() });
			await setDoc(doc(db, 'pedidos', 'viejo', 'participantes', 'org'), { uid: 'org', nombre: 'Org', email: '', fcmToken: null, abono: 0, listo: false });
		});
		como('org');
		await pedidosApi.asegurarCodigo(await leer('viejo'));
		await pedidosApi.actualizarListo('viejo', true);
		// La ficha vieja no lleva la cuenta de cartas: se puede agregar, borrar y cerrar igual.
		for (let i = 0; i < 2; i++) await pedidosApi.agregarCarta('viejo', carta(1, 1));
		const [una] = (await getDocs(collection(base('org'), 'pedidos/viejo/participantes/org/cartas'))).docs;
		await pedidosApi.eliminarCarta('viejo', una.id);
		expect((await getDocs(collection(base('org'), 'pedidos/viejo/participantes/org/cartas'))).size).toBe(1);
		como('leo');
		await pedidosApi.unirseAPedido((await pedidosApi.obtenerPorInviteCode('c1b2c3d4')).pedidoId, 'c1b2c3d4');
		expect((await pedidosApi.listarPedidos()).map((p) => p.id)).toEqual(['viejo']);
	});
});

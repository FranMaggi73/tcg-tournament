import { onSnapshot, collection, doc, query, where, orderBy, limit } from "firebase/firestore";
import { db } from "./firebase";
import type { NotificacionPedido } from "./pedidos";

export class PedidosFirestore {

	static subscribeToPedidosNotifications(uid: string, callback: (notificaciones: NotificacionPedido[]) => void): () => void {
		const query = collection(db, "notificaciones_pedido", uid, "items").orderBy("creadaEn", "desc").limit(50);
		const unsubscribe = onSnapshot(query, (snapshot) => {
			const notificaciones: NotificacionPedido[] = [];
			snapshot.docs.forEach((doc) => {
				const data = doc.data();
				notificaciones.push({
					id: doc.id,
					pedidoId: data.pedidoId,
					pedidoNombre: data.pedidoNombre,
					tipo: data.tipo,
					inviteCode: data.inviteCode,
					organizadorNombre: data.organizadorNombre,
					subtotalCartas: data.subtotalCartas,
					costoEnvioPropio: data.costoEnvioPropio,
					total: data.total,
					leida: data.leida,
					creadaEn: data.creadaEn.toDate(),
				});
			});
			callback(notificaciones);
		});
		return unsubscribe;
	}

	static async markNotificationAsRead(uid: string, notificationId: string): Promise<void> {
		const docRef = doc(db, "notificaciones_pedido", uid, "items", notificationId);
		await docRef.update({ leida: true });
	}

	static async getUnreadPedidosNotificationsCount(uid: string): Promise<number> {
		const q = query(
			collection(db, "notificaciones_pedido", uid, "items"),
			where("leida", "==", false)
		);
		const snapshot = await q.get();
		return snapshot.size;
	}
}
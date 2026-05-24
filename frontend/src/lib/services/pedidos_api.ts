import { json } from "$app/http";
import type { Pedido, PedidoDetalle, Participante, Carta, NotificacionPedido } from "./pedidos";

const API_BASE_URL = "/api";

export class PedidosAPI {

	// Pedido services

	static async crearPedido(nombre: string, vendedor: string): Promise<Pedido> {
		const response = await fetch("/api/pedidos", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ nombre, vendedor }),
		});
		return response.json();
	}

	static async getPedido(pedidoID: string): Promise<PedidoDetalle> {
		const response = await fetch(`/api/pedidos/${pedidoID}`, {
			method: "GET",
		});
		return response.json();
	}

	static async getPedidoByInviteCode(inviteCode: string): Promise<PedidoDetalle> {
		const response = await fetch(`/api/pedidos/join/${inviteCode}`, {
			method: "GET",
		});
		return response.json();
	}

	static async joinPedido(pedidoID: string): Promise<void> {
		const response = await fetch(`/api/pedidos/${pedidoID}/join`, {
			method: "POST",
		});
		if (!response.ok) {
			throw new Error("Error al unirse al pedido");
		}
	}

	static async getPedidosUsuario(): Promise<{ como_organizador: Pedido[]; como_participante: Pedido[] }> {
		const response = await fetch(`/api/pedidos`, {
			method: "GET",
		});
		return response.json();
	}

	static async agregarCarta(pedidoID: string, carta: { nombre: string; imagen: string; cardId: number; cantidad: number; precioUnitario: number }): Promise<Carta> {
		const response = await fetch(`/api/pedidos/${pedidoID}/cartas`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(carta),
		});
		return response.json();
	}

	static async actualizarCarta(pedidoID: string, cartaID: string, cantidad: number, precioUnitario: number): Promise<Carta> {
		const response = await fetch(`/api/pedidos/${pedidoID}/cartas/${cartaID}`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ cantidad, precioUnitario }),
		});
		return response.json();
	}

	static async eliminarCarta(pedidoID: string, cartaID: string): Promise<void> {
		const response = await fetch(`/api/pedidos/${pedidoID}/cartas/${cartaID}`, {
			method: "DELETE",
		});
		if (!response.ok) {
			throw new Error("Error al eliminar la carta");
		}
	}

	static async cerrarPedido(pedidoID: string, costoEnvio: number): Promise<void> {
		const response = await fetch(`/api/pedidos/${pedidoID}/cerrar`, {
			method: "PATCH",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ costoEnvio }),
		});
		if (!response.ok) {
			throw new Error("Error al cerrar el pedido");
		}
	}

	static async agregarTraking(pedidoID: string, traking: string, courier: string): Promise<void> {
		const response = await fetch(`/api/pedidos/${pedidoID}/tracking`, {
			method: "PATCH",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ traking, courier }),
		});
		if (!response.ok) {
			throw new Error("Error al actualizar el tracking");
		}
	}

	static async marcarComoEntregado(pedidoID: string): Promise<void> {
		const response = await fetch(`/api/pedidos/${pedidoID}/entregado`, {
			method: "PATCH",
		});
		if (!response.ok) {
			throw new Error("Error al marcar como entregado");
		}
	}

	static async getParticipantesConCartas(pedidoID: string): Promise<Participante[]> {
		const response = await fetch(`/api/pedidos/${pedidoID}/participantes`, {
			method: "GET",
		});
		return response.json();
	}

	// Notificaciones services (Firestore)

	static subscribeToPedidosNotifications(uid: string, callback: (notificaciones: NotificacionPedido[]) => void): () => void {
		const query = db.collection("notificaciones_pedido").doc(uid).collection("items").orderBy("creadaEn", "desc").limit(50);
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

	static async marcarNotificacionLeida(uid: string, notificacionId: string): Promise<void> {
		const docRef = db.collection("notificaciones_pedido").doc(uid).collection("items").doc(notificacionId);
		await docRef.update({ leida: true });
	}

	// Invitaciones services

	static async invitarAmigo(friendId: string, senderId: string, pedidoId: string, inviteCode: string, pedidoNombre: string): Promise<void> {
		const response = await fetch("/api/pedidos/invitar-amigo", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				friendId,
				senderId,
				pedidoId,
				inviteCode,
				pedidoNombre,
			}),
		});
		if (!response.ok) {
			throw new Error("Error al enviar invitación");
		}
	}
}
export interface Pedido {
	id: string;
	nombre: string;
	vendedor: string;
	organizadorId: string;
	estado: 'abierto' | 'cerrado' | 'en_camino' | 'entregado';
	costoEnvio: number;
	traking: string;
	courier: string | null;
	inviteCode: string;
	creadoEn: Date;
}

export interface Participante {
	uid: string;
	nombre: string;
	email: string;
	fcmToken: string | null;
	cartas: Carta[];
}

export interface Carta {
	id: string;
	nombre: string;
	imagen: string;
	cardId: number;
	cantidad: number;
	precioUnitario: number;
	subtotal: number;
}

export interface PedidoDetalle extends Pedido {
	participantes: Participante[];
}

export interface NotificacionPedido {
	id: string;
	pedidoId: string;
	pedidoNombre: string;
	tipo: 'invitacion_pedido' | 'cobro' | 'llegada';
	inviteCode?: string;
	organizadorNombre?: string;
	subtotalCartas?: number;
	costoEnvioPropio?: number;
	total?: number;
	leida: boolean;
	creadaEn: Date;
}
export interface Pedido {
  id: string
  nombre: string
  vendedor: string
  organizadorId: string
  estado: 'abierto' | 'cerrado' | 'en_camino' | 'entregado'
  costoEnvio: number | null
  tracking: string | null
  courier: string | null
  inviteCode: string
  creadoEn: Date
}

export interface Participante {
  uid: string
  nombre: string
  email: string
  fcmToken: string | null
}

export interface Carta {
  id: string
  nombre: string
  imagen: string
  cardId: number
  cantidad: number
  precioUnitario: number
  subtotal: number
  rareza: string
}

export interface NotificacionPedido {
  id: string
  pedidoId: string
  pedidoNombre: string
  tipo: 'invitacion_pedido' | 'cobro' | 'llegada'
  inviteCode?: string
  organizadorNombre?: string
  subtotalCartas?: number
  costoEnvioPropio?: number
  total?: number
  leida: boolean
  creadaEn: Date
}

export interface ResumenParticipante {
  uid: string
  nombre: string
  subtotalCartas: number
  costoEnvioPropio: number
  total: number
}

// Yu-Gi-Oh card rarities
export const YGO_RAREZAS = [
  'Sin especificar',
  'Common',
  'Rare',
  'Super Rare',
  'Ultra Rare',
  'Secret Rare',
  'Ultimate Rare',
  'Ghost Rare',
  'Starlight Rare',
  "Collector's Rare",
  'Prismatic Secret Rare',
  'Quarter Century Secret Rare',
  'Platinum Rare',
  'Gold Rare',
  'Gold Secret Rare',
  'Premium Gold Rare',
  'Short Print',
  'Super Short Print',
] as const

export type YgoRareza = typeof YGO_RAREZAS[number]
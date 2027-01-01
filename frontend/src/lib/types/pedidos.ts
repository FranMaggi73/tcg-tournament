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
  /** Encendido un instante mientras se cierra o se borra. */
  congelado?: boolean
  /** Encendido mientras se borra. No tiene vuelta atrás. */
  borrando?: boolean
  /** Último cierre. Sigue puesto si se reabre. */
  cerradoEn?: unknown
}

export interface Participante {
    uid: string
    nombre: string
    abono: number
    listo: boolean
    /** Cuántas cartas cargó. Lo mantienen las reglas; falta en las fichas viejas sin migrar. */
    totalCartas?: number
    /** Montos del último cobro que se le mandó. */
    ultimoCobro?: MontosCobro
}

export type MontosCobro = Pick<ResumenParticipante, 'subtotalCartas' | 'costoEnvioPropio' | 'total' | 'abono' | 'restante'>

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
  remitenteId?: string
  tipo: 'invitacion_pedido' | 'cobro' | 'llegada'
  inviteCode?: string
  organizadorNombre?: string
  subtotalCartas?: number
  costoEnvioPropio?: number
  total?: number
  /** Monto ya abonado al momento del cierre. */
  abono?: number
  /** Saldo restante a pagar (total - abono). */
  restante?: number
  leida: boolean
  creadaEn: Date
}

export interface ResumenParticipante {
  uid: string
  nombre: string
  subtotalCartas: number
  costoEnvioPropio: number
  total: number
  /** Cuánto ya abonó. */
  abono: number
  /** Saldo pendiente (total - abono, mínimo 0). */
  restante: number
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
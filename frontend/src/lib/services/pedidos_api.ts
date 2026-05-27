import { apiRequest } from './api'

export const pedidosApi = {
  crearPedido: (nombre: string, vendedor: string) =>
    apiRequest('/pedidos', { method: 'POST', body: JSON.stringify({ nombre, vendedor }) }),

  obtenerPorInviteCode: (inviteCode: string) =>
    apiRequest(`/pedidos/join/${inviteCode}`),

  listarPedidos: () =>
    apiRequest('/pedidos'),

  obtenerPedido: (id: string) =>
    apiRequest(`/pedidos/${id}`),

  unirseAPedido: (id: string, inviteCode: string) =>
    apiRequest(`/pedidos/${id}/join`, { method: 'POST', body: JSON.stringify({ inviteCode }) }),

  agregarCarta: (id: string, carta: {
    nombre: string
    imagen: string
    cardId: number
    cantidad: number
    precioUnitario: number
    rareza?: string
  }) =>
    apiRequest(`/pedidos/${id}/cartas`, { method: 'POST', body: JSON.stringify(carta) }),

  editarCarta: (id: string, cartaId: string, carta: {
    nombre?: string
    imagen?: string
    cardId?: number
    cantidad: number
    precioUnitario: number
    rareza?: string
  }) =>
    apiRequest(`/pedidos/${id}/cartas/${cartaId}`, { method: 'PUT', body: JSON.stringify(carta) }),

  eliminarCarta: (id: string, cartaId: string) =>
    apiRequest(`/pedidos/${id}/cartas/${cartaId}`, { method: 'DELETE' }),

  cerrarPedido: (id: string, costoEnvio: number) =>
    apiRequest(`/pedidos/${id}/cerrar`, { method: 'PATCH', body: JSON.stringify({ costoEnvio }) }),

  /** Reabre un pedido cerrado. Solo funciona desde estado "cerrado". */
  reabrirPedido: (id: string) =>
    apiRequest(`/pedidos/${id}/reabrir`, { method: 'PATCH' }),

  actualizarTracking: (id: string, tracking: string, courier: string) =>
    apiRequest(`/pedidos/${id}/tracking`, { method: 'PATCH', body: JSON.stringify({ tracking, courier }) }),

  marcarEntregado: (id: string) =>
    apiRequest(`/pedidos/${id}/entregado`, { method: 'PATCH' }),

  eliminarPedido: (id: string) =>
    apiRequest(`/pedidos/${id}`, { method: 'DELETE' }),

  salirDePedido: (id: string) =>
    apiRequest(`/pedidos/${id}/salir`, { method: 'DELETE' }),

  actualizarAbono: (id: string, uid: string, abono: number) =>
    apiRequest(`/pedidos/${id}/participantes/${uid}/abono`, {
      method: 'PATCH',
      body: JSON.stringify({ abono })
    }),
  actualizarListo: (id: string, listo: boolean) =>
    apiRequest(`/pedidos/${id}/participantes/listo`, {
        method: 'PATCH',
        body: JSON.stringify({ listo })
    }),
}
import { db } from './firebase'
import { collection, doc, onSnapshot, query, orderBy, type Unsubscribe } from 'firebase/firestore'
import type { NotificacionPedido, Participante, Carta, Pedido } from '../types/pedidos'

export function suscribirseAPedido(
  pedidoId: string,
  callback: (pedido: Pedido | null) => void,
  onError: () => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'pedidos', pedidoId),
    (snap) => {
      const data = snap.data()
      callback(data ? ({ ...data, id: snap.id, creadoEn: data.creadoEn?.toDate?.() ?? new Date() } as Pedido) : null)
    },
    onError
  )
}

export function suscribirseANotificacionesPedido(
  uid: string,
  callback: (notificaciones: NotificacionPedido[]) => void
): Unsubscribe {
  const notificacionesRef = collection(db, `notificaciones_pedido/${uid}/items`)
  const q = query(notificacionesRef, orderBy('creadaEn', 'desc'))

  return onSnapshot(q, (snapshot) => {
    const notificaciones: NotificacionPedido[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data()
      return {
        id: docSnap.id,
        pedidoId: data.pedidoId,
        pedidoNombre: data.pedidoNombre,
        tipo: data.tipo,
        inviteCode: data.inviteCode,
        organizadorNombre: data.organizadorNombre,
        subtotalCartas: data.subtotalCartas,
        costoEnvioPropio: data.costoEnvioPropio,
        total: data.total,
        abono: data.abono ?? 0,
        restante: data.restante ?? 0,
        leida: data.leida,
        creadaEn: data.creadaEn?.toDate?.() ?? new Date()
      }
    })
    callback(notificaciones)
  })
}

export function suscribirseAParticipantes(
  pedidoId: string,
  callback: (participantes: Participante[]) => void
): Unsubscribe {
  const participantesRef = collection(db, `pedidos/${pedidoId}/participantes`)

  return onSnapshot(participantesRef, (snapshot) => {
    const participantes: Participante[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data()
      return {
        uid: docSnap.id,
        nombre: data.nombre,
        abono: data.abono ?? 0,
        listo: data.listo ?? false
      }
    })
    callback(participantes)
  })
}

export function suscribirseACartasDeParticipante(
  pedidoId: string,
  uid: string,
  callback: (cartas: Carta[]) => void
): Unsubscribe {
  const cartasRef = collection(db, `pedidos/${pedidoId}/participantes/${uid}/cartas`)

  return onSnapshot(cartasRef, (snapshot) => {
    const cartas: Carta[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data()
      return {
        id: docSnap.id,
        nombre: data.nombre,
        imagen: data.imagen,
        cardId: data.cardId,
        cantidad: data.cantidad,
        precioUnitario: data.precioUnitario,
        subtotal: data.subtotal,
        rareza: data.rareza || 'Sin especificar'
      }
    })
    callback(cartas)
  })
}
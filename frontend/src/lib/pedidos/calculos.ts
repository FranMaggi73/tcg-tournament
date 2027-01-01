/** Cuentas de un pedido grupal. Son funciones puras, sin Firestore. */
import type { Carta, Participante, Pedido, ResumenParticipante } from '../types/pedidos.ts';

export const MAX_CANTIDAD = 999;
export const MAX_PRECIO = 100_000_000;
export const MAX_MONTO = 1_000_000_000;

const centavos = (n: number) => Math.round(n * 100) / 100;

export function cartaValida(c: Pick<Carta, 'cantidad' | 'precioUnitario'>): boolean {
	return (
		Number.isInteger(c.cantidad) && c.cantidad >= 1 && c.cantidad <= MAX_CANTIDAD &&
		Number.isFinite(c.precioUnitario) && c.precioUnitario >= 0 && c.precioUnitario <= MAX_PRECIO
	);
}

export function montoValido(n: unknown): n is number {
	return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_MONTO;
}

/** El abono que hay que guardar: lo escrito o, si no se tocó el campo, el que ya estaba. `null` si no es un monto. */
export function abonoEscrito(escrito: string | undefined, actual: number): number | null {
	if (escrito === undefined) return actual;
	const monto = escrito.trim() === '' ? NaN : Number(escrito);
	return montoValido(monto) ? monto : null;
}

export function subtotalCartas(cartas: Pick<Carta, 'cantidad' | 'precioUnitario'>[]): number {
	return cartas.reduce((suma, c) => suma + c.cantidad * c.precioUnitario, 0);
}

/**
 * Cuánto paga cada participante. El envío se divide en partes iguales solo entre quienes tienen cartas,
 * y recién cuenta cuando el pedido ya no está abierto.
 */
export function resumir(
	pedido: Pick<Pedido, 'estado' | 'costoEnvio'>,
	participantes: Pick<Participante, 'uid' | 'nombre' | 'abono'>[],
	cartas: Record<string, Pick<Carta, 'cantidad' | 'precioUnitario'>[]>
): ResumenParticipante[] {
	const conCartas = participantes.filter((p) => (cartas[p.uid] ?? []).length > 0).length;
	const envio = pedido.estado !== 'abierto' && conCartas > 0 ? (pedido.costoEnvio ?? 0) / conCartas : 0;
	return participantes.map((p) => {
		const propias = cartas[p.uid] ?? [];
		const subtotal = subtotalCartas(propias);
		const costoEnvioPropio = propias.length > 0 ? envio : 0;
		const total = subtotal + costoEnvioPropio;
		const abono = p.abono ?? 0;
		return {
			uid: p.uid,
			nombre: p.nombre,
			subtotalCartas: subtotal,
			costoEnvioPropio,
			total,
			abono,
			restante: centavos(Math.max(0, total - abono))
		};
	});
}

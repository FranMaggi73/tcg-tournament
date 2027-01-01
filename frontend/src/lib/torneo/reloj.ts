/**
 * Reloj de la ronda. Se guarda en el torneo y solo cuando el juez toca un botón: cada celular calcula cuánto falta.
 *
 * Duración sugerida: 50 minutos por ronda y, si se acaba el tiempo, la partida que no terminó es doble derrota. Sale del
 * reglamento oficial vigente, KDE-US Tournament Policy 2.5 (5/9/2025), «C. Time Limits» y «B. End of Match Procedures»:
 * https://img.yugioh-card.com/en/downloads/penalty_guide/YGOTCG_Tournament_Policy_v_2_5.pdf
 *
 * A un duelo no es un formato oficial: los 15 minutos son decisión nuestra.
 */
import type { Timestamp } from 'firebase/firestore';
import type { Clock, Tournament } from '../types/firebase.ts';

export const MINUTO = 60_000;
export const MAXIMO = 180 * MINUTO;
export const sugerido = (formato: Tournament['format']) => (formato === 'BO1' ? 15 : 50) * MINUTO;

/** El reloj de la ronda en curso, o `null` si no se usa. Uno de otra ronda no cuenta. */
export function relojDe(t: Pick<Tournament, 'status' | 'currentRoundId' | 'clock'> | null): Clock | null {
	return t?.clock && t.status === 'playing' && t.currentRoundId && t.clock.roundId === t.currentRoundId ? t.clock : null;
}

/** Milisegundos que faltan. `ahora` es la hora del servidor y en pausa no se usa. */
export function restante(c: Clock, ahora: number): number {
	const hasta = c.pausedAt?.toMillis() ?? ahora;
	// Nunca más de lo que había: la hora puede venir un instante atrasada.
	return Math.max(0, Math.min(c.left, c.left - (hasta - c.startedAt.toMillis())));
}

/** El tiempo se cumplió: las partidas de la ronda sin resultado pasan a ser doble derrota. En pausa, nunca. */
export const cumplido = (c: Clock, ahora: number) => !c.pausedAt && restante(c, ahora) === 0;

/** Dos relojes guardados son el mismo, sin que el juez haya tocado nada entre uno y otro. */
export const mismoReloj = (a: Clock | null, b: Clock | null) =>
	!!a && !!b && a.roundId === b.roundId && a.left === b.left && a.startedAt.toMillis() === b.startedAt.toMillis() && a.pausedAt?.toMillis() === b.pausedAt?.toMillis();

export function mostrar(ms: number): string {
	const s = Math.ceil(ms / 1000);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type OrdenReloj = { que: 'arrancar'; ms: number } | { que: 'pausar' | 'seguir' | 'reiniciar' } | { que: 'sumar'; ms: number };
/** `T` es la marca de «ahora, según el servidor» que se guarda en Firestore. */
type Guardado<T> = { roundId: string; left: number; startedAt: Timestamp | T; pausedAt: Timestamp | T | null };

/** Cómo queda el reloj después de una orden. `null` lo saca y `undefined` es que no hay nada que cambiar. */
export function ordenar<T>(orden: OrdenReloj, c: Clock | null, roundId: string, ahora: number, sello: T): Guardado<T> | null | undefined {
	if (orden.que === 'arrancar') return c ? undefined : { roundId, left: Math.min(MAXIMO, orden.ms), startedAt: sello, pausedAt: null };
	if (!c) return undefined;
	const falta = restante(c, ahora);
	switch (orden.que) {
		case 'reiniciar':
			return null;
		case 'pausar':
			return c.pausedAt || falta === 0 ? undefined : { ...c, pausedAt: sello };
		case 'seguir':
			return c.pausedAt ? { roundId, left: Math.round(falta), startedAt: sello, pausedAt: null } : undefined;
		case 'sumar':
			// Con el tiempo ya terminado, los minutos cuentan desde ahora.
			if (falta === 0 && orden.ms > 0) return { roundId, left: orden.ms, startedAt: sello, pausedAt: c.pausedAt ? sello : null };
			// El tope es de lo que falta. Si el total guardado se pasa, se vuelve a contar desde ahora.
			if (c.left + orden.ms > MAXIMO) return { roundId, left: Math.min(MAXIMO, Math.round(falta) + orden.ms), startedAt: sello, pausedAt: c.pausedAt ? sello : null };
			return { ...c, left: Math.max(0, c.left + orden.ms) };
	}
}

/**
 * Quién cargó cada resultado. Lo cargan el juez y los dos jugadores de la partida; lo del juez queda firme. Estas funciones
 * leen lo guardado igual que `esDelJuez` en `firestore.rules`.
 */
import type { Match, Report, Tournament } from '../types/firebase.ts';
import { relojDe } from './reloj.ts';

type Resultado = Pick<Match, 'status' | 'player1Score' | 'player2Score' | 'winnerId'>;
type Marcador = Omit<Resultado, 'status'>;
export type Lugar = 'player1' | 'player2';

/** Cuántas veces puede cargar cada jugador la misma partida. Es el mismo tope de las reglas. */
export const MAX_CARGAS = 6;

const mismoMarcador = (a: Marcador, b: Marcador) => a.player1Score === b.player1Score && a.player2Score === b.player2Score && (a.winnerId ?? '') === (b.winnerId ?? '');
export const mismoResultado = (a: Resultado, b: Resultado) => a.status === b.status && mismoMarcador(a, b);

/** Lo que cargó ese jugador, aunque después haya cambiado el resultado. */
export const reporteDe = (m: Match, lugar: Lugar): Report | undefined => (lugar === 'player1' ? m.report1 : m.report2);

/**
 * `null` si no hay resultado o no se sabe: los de antes, los que cerró el tiempo y los de la app anterior, que son del juez
 * pero no lo dicen. Si no es lo que había cargado el jugador, lo corrigió el juez con esa app.
 */
export function quienCargo(m: Match): Lugar | 'judge' | 'both' | null {
	if (m.status !== 'completed' || !m.loadedBy) return null;
	if (m.loadedBy === 'judge') return 'judge';
	const suyo = reporteDe(m, m.loadedBy);
	if (!suyo || !mismoMarcador(m, suyo)) return 'judge';
	const otro = reporteDe(m, m.loadedBy === 'player1' ? 'player2' : 'player1');
	return otro && mismoMarcador(otro, suyo) ? 'both' : m.loadedBy;
}

/**
 * El juez volvió atrás a esta ronda, que ya estaba cerrada: carga solo el juez, salvo que arranque de nuevo el reloj. Con el
 * reloj puesto valen las reglas de siempre: se puede mientras no llegue a cero.
 */
export const reabierta = (t: Pick<Tournament, 'status' | 'currentRoundId' | 'clock' | 'reopened'>) => !!t.currentRoundId && t.reopened === t.currentRoundId && !relojDe(t);

/** Los jugadores ya no lo pueden cambiar. */
export const esDelJuez = (m: Match) => m.status === 'completed' && [null, 'judge'].includes(quienCargo(m));

/** Los dos jugadores cargaron cosas distintas y el juez todavía no decidió. Vale lo último que se cargó. */
export const noCoinciden = (m: Match): m is Match & { report1: Report; report2: Report } => !!m.report1 && !!m.report2 && !esDelJuez(m) && quienCargo(m) !== 'both';

/** Explica en palabras simples por qué alguien quedó arriba de otro. No calcula la tabla: eso es `suizo.ts`. */
import type { Player } from '../types/firebase.ts';

type Fila = Pick<Player, 'totalScore' | 'opponentWinPct' | 'opponentOpponentWinPct' | 'lostRoundsSquared' | 'rank'>;

/** Qué los separó: los desempates oficiales en orden, el partido entre ellos, o nada (comparten el puesto). */
export type Criterio = 'opponentWinPct' | 'opponentOpponentWinPct' | 'lostRoundsSquared' | 'entre-ellos' | 'iguales';

/** Con qué se desempató entre dos puestos seguidos, o `null` si los puntos ya los separan. */
export function desempate(arriba: Fila, abajo: Fila): Criterio | null {
	if (arriba.totalScore !== abajo.totalScore) return null;
	for (const c of ['opponentWinPct', 'opponentOpponentWinPct', 'lostRoundsSquared'] as const) {
		if ((arriba[c] ?? 0) !== (abajo[c] ?? 0)) return c;
	}
	return arriba.rank && arriba.rank === abajo.rank ? 'iguales' : 'entre-ellos';
}

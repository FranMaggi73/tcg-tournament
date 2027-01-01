import type { Match, Player, Tournament } from '../types/firebase';

/**
 * Cómo le fue a alguien en cada ronda, en orden: `true` si la ganó. No lee nada: sale de la ficha, porque la suma de los
 * cuadrados de las rondas perdidas dice cuáles fueron. Solo contesta si es seguro. Con `null` hay que mostrar ganadas y
 * perdidas: pasa con quien se salteó alguna ronda o se retiró (no se guarda cuáles jugó), en torneos sin migrar, en
 * algunos de 7 rondas o más y mientras no se sabe cuántas rondas cuentan.
 */
export function recorrido(p: Player, cerradas: number | null): boolean[] | null {
	if (cerradas === null || p.wins + p.losses !== cerradas) return null;
	const posibles: number[][] = [];
	const buscar = (desde: number, perdidas: number[], resto: number) => {
		if (posibles.length > 1) return;
		if (perdidas.length === p.losses) {
			if (resto === 0) posibles.push(perdidas);
			return;
		}
		for (let r = desde; r <= cerradas && r * r <= resto; r++) buscar(r + 1, [...perdidas, r], resto - r * r);
	};
	buscar(1, [], p.lostRoundsSquared ?? 0);
	return posibles.length === 1 ? Array.from({ length: cerradas }, (_, i) => !posibles[0].includes(i + 1)) : null;
}

/**
 * Cuántas rondas cuentan en la tabla, con lo que la página ya tiene; `null` si todavía no se sabe. La ronda en curso
 * suma recién cuando están todos sus resultados. En un torneo finalizado antes de tiempo, los que haya también suman.
 */
export function rondasCerradas(t: Pick<Tournament, 'status' | 'currentRound'>, jugadores: Player[], partidas: Match[] | null): number | null {
	if (t.currentRound === 0) return 0;
	// Alguien ya la tiene sumada: la tabla la incluye.
	if (jugadores.some((p) => p.wins + p.losses === t.currentRound)) return t.currentRound;
	if (!partidas || partidas.length === 0) return null;
	const cuenta = t.status === 'completed' ? partidas.some((m) => m.status === 'completed') : partidas.every((m) => m.status === 'completed');
	return cuenta ? t.currentRound : t.currentRound - 1;
}

/** «ganó la ronda 1, perdió la 2 y la 3». */
export function enPalabras(rondas: boolean[], gano = 'ganó', perdio = 'perdió'): string {
	const cuales = (r: boolean) => rondas.flatMap((x, i) => (x === r ? [`la ${i + 1}`] : []));
	const lista = new Intl.ListFormat('es');
	const partes = [[gano, cuales(true)] as const, [perdio, cuales(false)] as const].filter(([, c]) => c.length > 0);
	return partes.map(([verbo, c]) => `${verbo} ${lista.format(c)}`).join(', ').replace(' la ', ' la ronda ');
}

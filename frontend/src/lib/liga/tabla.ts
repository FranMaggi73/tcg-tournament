/**
 * La tabla de una liga. Son funciones puras, sin Firestore.
 *
 * - Cada torneo terminado da puntos según el puesto final, el mismo que muestra su tabla. Un puesto compartido da los
 *   puntos de ese puesto a todos los que lo comparten.
 * - Desempate: puntos, torneos ganados (también un primer puesto compartido), mejor puesto. Si siguen iguales, comparten
 *   la posición.
 * - Quien abandonó suma por su puesto. Quien no llegó a jugar ninguna ronda no participó: no suma ni cuenta el torneo.
 * - Una persona es su cuenta. Quien jugó sin cuenta es alguien distinto en cada torneo, aunque el nombre sea igual, hasta
 *   que el organizador diga quién es. Dos personas del mismo torneo nunca se juntan.
 *
 * Todo sale siempre de los puestos guardados: nunca se suma de a poco.
 */
import type { League, LeaguePlayer, Player } from '../types/firebase.ts';
import { AvisoError } from '../limite.ts';
import { conPuesto, sinTabla } from '../torneo/suizo.ts';

export const PUNTOS = [10, 7, 5, 3];
export const RESTO = 1;
/** Las reglas de Firestore piden los mismos topes. */
export const MAX_PUNTOS = 1000;
export const MAX_PUESTOS = 16;
export const MAX_TORNEOS = 50;

export interface ResultadoLiga {
	torneoId: string;
	torneo: string;
	puesto: number;
	puntos: number;
	/** Su id en ese torneo. */
	jugadorId: string;
	/** Jugó sin cuenta y el organizador lo sumó a esta fila. */
	unido: boolean;
}

export interface FilaLiga {
	id: string;
	nombre: string;
	/** Solo jugó sin cuenta. */
	sinCuenta: boolean;
	posicion: number;
	puntos: number;
	ganados: number;
	mejor: number;
	/** Del torneo más viejo al más nuevo. */
	resultados: ResultadoLiga[];
}

/** Revisa los puntos que se escribieron a mano, o explica qué está mal. */
export function puntosValidos(points: (number | null)[], rest: number | null): Pick<League, 'points' | 'rest'> {
	const mal = [...points, rest].some((p) => p === null || !Number.isInteger(p) || p < 0 || p > MAX_PUNTOS);
	if (mal || points.length < 1 || points.length > MAX_PUESTOS) throw new AvisoError(`Poné en cada puesto un número entero de 0 a ${MAX_PUNTOS}.`);
	return { points: points as number[], rest: rest as number };
}

type Reglas = Pick<League, 'points' | 'rest'>;
type Datos = Reglas & Pick<League, 'tournaments' | 'links'>;

export const puntosPor = (puesto: number, { points, rest }: Reglas) => (puesto < 1 ? 0 : (points[puesto - 1] ?? rest));

const milis = (d: unknown) => (d instanceof Date ? d.getTime() : ((d as { toMillis?: () => number } | null)?.toMillis?.() ?? Infinity));

/** Los torneos de la liga, del más viejo al más nuevo. */
export const enOrden = (torneos: League['tournaments']) =>
	Object.entries(torneos)
		.map(([id, t]) => ({ id, ...t }))
		.sort((a, b) => milis(a.date) - milis(b.date) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

const ficha = (p: Pick<Player, 'id' | 'uid' | 'name'>, rank: number): LeaguePlayer =>
	p.uid ? { id: p.uid, name: p.name || 'Jugador', rank } : { id: p.id, name: p.name || 'Jugador', rank, guest: true };

/** Quiénes están en un torneo que se está jugando. */
export const anotados = (jugadores: Player[]): LeaguePlayer[] => jugadores.map((p) => ficha(p, 0));

/** Los puestos finales de un torneo, de quienes jugaron alguna ronda. */
export function puestosFinales(jugadores: Player[]): LeaguePlayer[] {
	if (sinTabla(jugadores)) return [];
	return conPuesto(jugadores)
		.filter((p) => p.wins + p.losses > 0 || p.totalScore > 0)
		.map((p) => ficha(p, p.rank));
}

/** Con qué cuentas se puede ver la liga. */
export const miembros = (torneos: League['tournaments']) =>
	[...new Set(Object.values(torneos).flatMap((t) => t.players.filter((p) => !p.guest).map((p) => p.id)))].sort();

export function tablaLiga(liga: Datos): FilaLiga[] {
	const filas = new Map<string, FilaLiga>();
	for (const t of enOrden(liga.tournaments)) {
		if (!t.done) continue;
		const usados = new Set(t.players.filter((p) => !p.guest || !liga.links[p.id]).map((p) => p.id));
		for (const p of t.players) {
			const destino = p.guest ? liga.links[p.id] : undefined;
			// Aunque estuviera mal guardado, a dos personas del mismo torneo no se las junta.
			const unido = !!destino && !usados.has(destino);
			const id = unido ? destino : p.id;
			usados.add(id);
			const fila = filas.get(id) ?? { id, nombre: p.name, sinCuenta: true, posicion: 0, puntos: 0, ganados: 0, mejor: Infinity, resultados: [] };
			const puntos = puntosPor(p.rank, liga);
			// El nombre más nuevo, y el de la cuenta antes que el que escribió el juez.
			if (!p.guest || fila.sinCuenta) fila.nombre = p.name;
			if (!p.guest) fila.sinCuenta = false;
			fila.puntos += puntos;
			fila.ganados += p.rank === 1 ? 1 : 0;
			fila.mejor = Math.min(fila.mejor, p.rank);
			fila.resultados.push({ torneoId: t.id, torneo: t.name, puesto: p.rank, puntos, jugadorId: p.id, unido });
			filas.set(id, fila);
		}
	}
	const comparar = (a: FilaLiga, b: FilaLiga) => b.puntos - a.puntos || b.ganados - a.ganados || a.mejor - b.mejor;
	const lista = [...filas.values()].sort((a, b) => comparar(a, b) || a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
	lista.forEach((f, i) => (f.posicion = i > 0 && comparar(lista[i - 1], f) === 0 ? lista[i - 1].posicion : i + 1));
	return lista;
}

const torneosDe = (f: FilaLiga) => new Set(f.resultados.map((r) => r.torneoId));

/** Con qué filas puede ser la misma persona alguien sin cuenta: las que no jugaron en ninguno de sus torneos. */
export function puedeSer(fila: FilaLiga, filas: FilaLiga[]): FilaLiga[] {
	const suyos = torneosDe(fila);
	return fila.sinCuenta ? filas.filter((f) => f.id !== fila.id && f.resultados.every((r) => !suyos.has(r.torneoId))) : [];
}

/** Cómo quedan las uniones al decir que `fila` es la misma persona que `destino`. Todo lo que sumaba a `fila` pasa. */
export function unir(links: League['links'], fila: FilaLiga, destino: string): League['links'] {
	const nuevos = { ...links };
	for (const [id, a] of Object.entries(links)) if (a === fila.id) nuevos[id] = destino;
	for (const r of fila.resultados) nuevos[r.jugadorId] = destino;
	delete nuevos[destino];
	return nuevos;
}

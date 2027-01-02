/**
 * La tabla de una liga. Son funciones puras, sin Firestore.
 *
 * - Cada torneo terminado da puntos según el puesto final, el mismo que muestra su tabla. Un puesto compartido da los
 *   puntos de ese puesto a todos los que lo comparten.
 * - Desempate: puntos, torneos ganados (también un primer puesto compartido), mejor puesto. Si siguen iguales, comparten
 *   la posición.
 * - Quien abandonó suma por su puesto. Participó quien tuvo partida en alguna ronda, aunque haya quedado sin resultado.
 *   Quien nunca tuvo partida no suma ni cuenta el torneo.
 * - Una persona es su cuenta. Quien jugó sin cuenta es alguien distinto en cada torneo, aunque el nombre sea igual, hasta
 *   que el organizador diga quién es. Dos personas del mismo torneo nunca se juntan.
 *
 * Todo sale siempre de los puestos guardados: nunca se suma de a poco.
 */
import type { League, LeaguePlayer, LeagueTournament, Player } from '../types/firebase.ts';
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

/** Ya tiene algún resultado o un BYE: seguro que tuvo partida. */
export const conResultado = (p: Player) => p.wins + p.losses > 0 || p.totalScore > 0;

/**
 * Los puestos finales de un torneo. `conPartida` son los ids de quienes tuvieron partida aunque no tengan resultado. Si nadie
 * tiene resultados no hay puestos: participan con 0.
 */
export function puestosFinales(jugadores: Player[], conPartida: Set<string> = new Set()): LeaguePlayer[] {
	const sin = sinTabla(jugadores);
	return conPuesto(jugadores)
		.filter((p) => conResultado(p) || conPartida.has(p.id))
		.map((p) => ficha(p, sin ? 0 : p.rank));
}

const objeto = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const lista = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const cadena = (v: unknown, largo: number, si = '') => (typeof v === 'string' && v ? v.slice(0, largo) : si);
const entero = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const fecha = (v: unknown) => (v instanceof Date || typeof objeto(v).toMillis === 'function' ? (v as Date) : null);

/**
 * Una liga tal como se usa, venga como venga. Su organizador la puede escribir mal a propósito, y eso no tiene que romperle
 * la pantalla a nadie. Un torneo que no se entiende queda como sin terminar, y se corrige solo al abrirla el organizador.
 */
export function leerLiga(id: string, datos: unknown): League {
	const d = objeto(datos);
	const torneos = Object.entries(objeto(d.tournaments)).map(([t, v]): [string, LeagueTournament] => {
		const o = objeto(v);
		const vistos = new Set<string>();
		const players = lista(o.players).flatMap((x): LeaguePlayer[] => {
			const p = objeto(x);
			const suyo = cadena(p.id, 128);
			if (!suyo || vistos.has(suyo)) return [];
			vistos.add(suyo);
			return [{ id: suyo, name: cadena(p.name, 60, 'Jugador'), rank: entero(p.rank, 1000) ? p.rank : 0, ...(p.guest === true ? { guest: true } : {}) }];
		});
		return [t, { name: cadena(o.name, 100, 'Torneo'), date: fecha(o.date), done: o.done === true && Array.isArray(o.players), players }];
	});
	const points = lista(d.points).filter((p) => entero(p, MAX_PUNTOS)).slice(0, MAX_PUESTOS);
	return {
		id,
		name: cadena(d.name, 60, 'Liga'),
		createdBy: cadena(d.createdBy, 128),
		createdAt: fecha(d.createdAt) as Date,
		status: d.status === 'closed' ? 'closed' : 'open',
		points: points.length ? points : [...PUNTOS],
		rest: entero(d.rest, MAX_PUNTOS) ? d.rest : 0,
		tournaments: Object.fromEntries(torneos),
		members: lista(d.members).filter((m) => typeof m === 'string'),
		links: Object.fromEntries(Object.entries(objeto(d.links)).filter((l): l is [string, string] => typeof l[1] === 'string' && !!l[1]))
	};
}

/** Lo que pesa un dato en Firestore, en bytes: https://firebase.google.com/docs/firestore/storage-size */
function peso(v: unknown): number {
	if (typeof v === 'string') return new TextEncoder().encode(v).length + 1;
	if (typeof v === 'number' || fecha(v)) return 8;
	if (Array.isArray(v)) return v.reduce((n: number, x) => n + peso(x), 0);
	if (v && typeof v === 'object') return Object.entries(v).reduce((n, [k, x]) => n + peso(k) + peso(x), 0);
	return 1;
}
/**
 * Un documento llega hasta 1 MiB, pero antes se quedan sin memoria las reglas, que lo comparan con el anterior. Cuentan los
 * jugadores de todos los torneos, las cuentas que la ven y las uniones: en el emulador fallan desde unos 14.600 entre los tres,
 * o 12.250 jugadores solos. Se deja un margen: 50 torneos de 128 entran siempre, también con todos unidos.
 */
const MAX_PESO = 850_000;
const MAX_JUGADORES = 10_000;
const MAX_DATOS = 13_000;
export function entra(liga: League): boolean {
	const jugadores = Object.values(liga.tournaments).reduce((n, t) => n + t.players.length, 0);
	return jugadores <= MAX_JUGADORES && jugadores + liga.members.length + Object.keys(liga.links).length <= MAX_DATOS && peso(liga) <= MAX_PESO;
}

/** Con qué cuentas se puede ver la liga. */
export const miembros = (torneos: League['tournaments']) =>
	[...new Set(Object.values(torneos).flatMap((t) => t.players.filter((p) => !p.guest).map((p) => p.id)))].sort();

export function tablaLiga(liga: Datos): FilaLiga[] {
	const unidoA = (p: LeaguePlayer) => (Object.hasOwn(liga.links, p.id) ? liga.links[p.id] : undefined);
	const filas = new Map<string, FilaLiga>();
	for (const t of enOrden(liga.tournaments)) {
		if (!t.done) continue;
		const usados = new Set(t.players.filter((p) => !p.guest || !unidoA(p)).map((p) => p.id));
		for (const p of t.players) {
			const destino = p.guest ? unidoA(p) : undefined;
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
			fila.mejor = Math.min(fila.mejor, p.rank || Infinity);
			fila.resultados.push({ torneoId: t.id, torneo: t.name, puesto: p.rank, puntos, jugadorId: p.id, unido });
			filas.set(id, fila);
		}
	}
	const comparar = (a: FilaLiga, b: FilaLiga) => b.puntos - a.puntos || b.ganados - a.ganados || (a.mejor === b.mejor ? 0 : a.mejor - b.mejor);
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

/** A qué fila llega alguien siguiendo las uniones. Si dan la vuelta, se queda donde está. */
function llegaA(links: League['links'], id: string): string {
	const vistos = new Set([id]);
	let fin = id;
	while (links[fin]) {
		fin = links[fin];
		if (vistos.has(fin)) return id;
		vistos.add(fin);
	}
	return fin;
}

/** Cuántas veces dos personas del mismo torneo irían a la misma fila. */
const choques = (torneos: League['tournaments'], links: League['links']) =>
	Object.values(torneos).reduce((n, t) => n + t.players.length - new Set(t.players.map((p) => (p.guest && links[p.id]) || p.id)).size, 0);

/**
 * Deshace un cambio en las uniones, el que las llevó de `antes` a `despues`. Si nadie cambió nada más, quedan exactamente como
 * antes. Si otra pestaña cambió algo, eso queda y se repone solo lo propio. Da `null`, sin tocar nada, si ya no se puede.
 */
export function deshacer(ahora: Pick<League, 'links' | 'tournaments'>, antes: League['links'], despues: League['links']): League['links'] | null {
	const ids = [...new Set([...Object.keys(antes), ...Object.keys(despues), ...Object.keys(ahora.links)])];
	const mios = ids.filter((id) => antes[id] !== despues[id] && ahora.links[id] === despues[id]);
	if (mios.length === 0) return null;
	// Primero se repone todo lo propio: a quién suma cada uno puede depender de otro que también se está reponiendo.
	const nuevos = { ...ahora.links };
	for (const id of mios) {
		if (antes[id]) nuevos[id] = antes[id];
		else delete nuevos[id];
	}
	if (ids.every((id) => nuevos[id] === antes[id])) return nuevos;
	// Otra pestaña cambió algo. Si dos quedan sumando uno al otro, ya son la misma fila y vale lo de la otra.
	for (const id of mios) if (nuevos[id] && llegaA(nuevos, id) === id) delete nuevos[id];
	// Si la fila a la que suma alguien ahora suma a otra, la sigue.
	const seguidos = Object.fromEntries(Object.keys(nuevos).map((id) => [id, llegaA(nuevos, id)]));
	// La otra pudo sumar a esa fila a alguien del mismo torneo: reponer le quitaría el lugar.
	return choques(ahora.tournaments, seguidos) > choques(ahora.tournaments, ahora.links) ? null : seguidos;
}

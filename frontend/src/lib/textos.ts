/** Cómo se dicen las cosas del torneo en toda la app. */
import type { Match, Tournament } from '$lib/types/firebase';

export const puesto = (n: number) => `${n}.º`;
/** El espacio invisible evita que se parta en dos renglones. */
export const marcador = (a: number, b: number) => `${a}\u2060–\u2060${b}`;
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const porcentaje = (n: number | undefined) => `${(n ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0%`;
export const formato = (f: Tournament['format']) => (f === 'BO1' ? 'A un duelo' : 'Al mejor de 3');
export const inicial = (nombre: string | undefined) => nombre?.trim().charAt(0).toUpperCase() || '?';

export function estado(t: Pick<Tournament, 'status' | 'currentRound' | 'totalRounds'>): string {
	if (t.status === 'registration') return 'Inscripción abierta';
	if (t.status === 'completed') return 'Terminado';
	// Recién empezado, mientras se arma la primera ronda.
	if (t.currentRound === 0) return 'Por empezar';
	return t.totalRounds ? `Ronda ${t.currentRound} de ${Math.max(t.totalRounds, t.currentRound)}` : `Ronda ${t.currentRound}`;
}

/**
 * Qué pasa con la tabla al finalizar sin el tiempo cumplido. La ronda en curso se suma recién cuando están todos sus
 * resultados: si falta alguno, al finalizar entran los que ya se cargaron y el BYE. `null` es que todavía no se leyó.
 * `alDia` es `vivo.tablaAlDia`: lo que cargaron los jugadores puede no estar sumado todavía, o no saberse.
 */
export function textoFinalizar(partidas: Pick<Match, 'status' | 'player2Id'>[] | null, alDia: boolean | null = true): string {
	if (!partidas || alDia === null) return 'Después no se puede cambiar nada más.';
	if (!alDia) return 'Se suman los últimos resultados que cargaron los jugadores, así que la tabla puede cambiar. Después no se puede corregir nada más.';
	const faltan = partidas.filter((m) => m.status !== 'completed').length;
	const igual = 'La tabla queda como está y no se puede cambiar nada más.';
	if (faltan === 0) return igual;
	const aviso = faltan === 1 ? 'Hay 1 partida sin resultado, que no suma.' : `Hay ${faltan} partidas sin resultado, que no suman.`;
	const bye = partidas.some((m) => m.player2Id === 'BYE');
	const cargados = partidas.length - faltan - (bye ? 1 : 0);
	if (cargados === 0 && !bye) return `${aviso} ${igual}`;
	const suman = [cargados === 1 ? 'el resultado ya cargado' : cargados > 1 ? 'los resultados ya cargados' : '', bye ? 'el BYE' : ''].filter(Boolean);
	return `${aviso} Sí ${cargados > 1 || suman.length > 1 ? 'suman' : 'suma'} ${suman.join(' y ')}, así que la tabla puede cambiar. Después no se puede corregir nada más.`;
}

export const faltaSumar = (n: number) => `Falta sumar ${plural(n, 'torneo terminado', 'torneos terminados')}`;

/** Link para anotarse con un toque. */
export const linkInvitacion = (codigo: string) => `${location.origin}/unirse/${codigo}`;

const PARECIDOS: Record<string, string> = { '*': '∗', '~': '∼', '`': 'ˋ', _: '＿' };
/**
 * Un texto que escribió una persona, tal como se tiene que ver en WhatsApp. Los símbolos que ahí dan formato desaparecen y
 * cambian la letra: van otros iguales a la vista. El guion bajo adentro de una palabra no da formato y queda.
 */
const paraWhatsApp = (s: string) =>
	s
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[*~`_]/g, (c, i: number, todo: string) => (c === '_' && /^[a-z0-9]_[a-z0-9]$/i.test(todo.slice(Math.max(0, i - 1), i + 2)) ? c : PARECIDOS[c]));

/** La ronda para pegar en el grupo de WhatsApp, con los nombres completos. */
export function textoRonda(t: Pick<Tournament, 'id' | 'name' | 'status' | 'currentRound' | 'totalRounds'>, mesas: { uno: string; otro: string | null; mesa: number | null }[]): string {
	const cruces = mesas.map(({ uno, otro, mesa }) => (otro === null ? `Ronda libre (BYE): ${paraWhatsApp(uno)}` : `Mesa ${mesa}: ${paraWhatsApp(uno)} vs. ${paraWhatsApp(otro)}`));
	// Al empezar el renglón también dan formato la cita y la lista.
	const torneo = paraWhatsApp(t.name).replace(/^>/, '›').replace(/^- /, '– ');
	return [torneo, estado(t), '', ...cruces, '', `Mirala acá: ${location.origin}/tournaments/${t.id}`].join('\n');
}

/** Saca el código de lo que la persona haya pegado: el código solo, el link o el mensaje entero. */
export function leerCodigo(texto: string): string {
	const enLink = texto.match(/\/unirse\/([a-z0-9]{8})(?![a-z0-9])/i);
	return (enLink ? enLink[1] : texto.trim()).toLowerCase();
}

/** Solo se vuelve a una página propia después de ingresar. Sin espacios: el navegador saca tabulaciones y saltos de línea, y «/⇥/sitio» pasa a ser «//sitio». */
export const destinoSeguro = (ruta: string | null) => (ruta && /^\/(?![/\\])\S*$/.test(ruta) ? ruta : '/');

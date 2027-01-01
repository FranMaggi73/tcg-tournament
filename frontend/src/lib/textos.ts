/** Cómo se dicen las cosas del torneo en toda la app. */
import type { Tournament } from '$lib/types/firebase';

export const puesto = (n: number) => `${n}.º`;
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

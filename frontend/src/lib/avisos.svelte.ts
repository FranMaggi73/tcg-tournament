/** Avisos cortos y pedidos de confirmación de toda la app. Los dibuja el layout. */
export interface Aviso {
	id: number;
	texto: string;
	tipo: 'ok' | 'error';
	/** Botón opcional, por ejemplo «Deshacer». */
	accion?: { texto: string; hacer: () => void };
}

export interface Pregunta {
	titulo: string;
	texto: string;
	/** Renglones aparte, debajo del texto. */
	lista?: string[];
	/** Lo que dice el botón que confirma: la acción, no «Sí». */
	boton: string;
	/** No se puede deshacer. */
	peligro?: boolean;
}

export const avisos = $state<{ lista: Aviso[]; pregunta: (Pregunta & { responder: (si: boolean) => void }) | null }>({
	lista: [],
	pregunta: null
});

let siguiente = 1;

export function cerrarAviso(id: number) {
	avisos.lista = avisos.lista.filter((a) => a.id !== id);
}

export function avisar(texto: string, accion?: Aviso['accion'], tipo: Aviso['tipo'] = 'ok') {
	const id = siguiente++;
	// Como mucho tres a la vez, para no tapar la pantalla.
	avisos.lista = [...avisos.lista.slice(-2), { id, texto, tipo, accion }];
	setTimeout(() => cerrarAviso(id), tipo === 'error' || accion ? 8000 : 3500);
}

export const mensajeDe = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Algo salió mal. Probá de nuevo.');

export const avisarError = (e: unknown) => avisar(mensajeDe(e), undefined, 'error');

/** Pregunta antes de algo importante. Da `false` si la persona cierra sin elegir. */
export function confirmar(pregunta: Pregunta): Promise<boolean> {
	avisos.pregunta?.responder(false);
	return new Promise((resolver) => {
		avisos.pregunta = {
			...pregunta,
			responder: (si) => {
				avisos.pregunta = null;
				resolver(si);
			}
		};
	});
}

/** En el celular se abre el menú para compartir; en la computadora se copia. */
export const comparteDirecto = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;

export async function compartir(texto: string, listo: string) {
	if (!comparteDirecto()) return copiar(texto, listo);
	try {
		await navigator.share({ text: texto });
	} catch (e) {
		// Cerró el menú sin elegir.
		if ((e as Error)?.name !== 'AbortError') await copiar(texto, listo);
	}
}

/** Copia un texto y avisa cómo salió. */
export async function copiar(texto: string, listo: string) {
	try {
		await navigator.clipboard.writeText(texto);
		avisar(listo);
	} catch {
		avisar(`No se pudo copiar. El texto es: ${texto}`, undefined, 'error');
	}
}

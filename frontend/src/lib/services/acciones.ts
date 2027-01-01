import { auth, db } from '$lib/services/firebase';
import { getDocs, runTransaction, type Query, type Transaction } from 'firebase/firestore';

/** Error con un texto pensado para mostrarle a la persona. */
export class AvisoError extends Error {}

const TEXTOS: Record<string, string> = {
	'permission-denied': 'No se guardó: alguien hizo otro cambio al mismo tiempo, o no tenés permiso. Probá de nuevo; si sigue, recargá la página.',
	unavailable: 'No hay conexión. Revisá internet y probá de nuevo.',
	'resource-exhausted': 'Se alcanzó el uso gratuito de hoy. Vuelve a funcionar mañana.',
	unauthenticated: 'Tu sesión venció. Volvé a ingresar.',
	aborted: 'Alguien hizo otro cambio al mismo tiempo. Probá de nuevo.',
	'failed-precondition': 'Alguien hizo otro cambio al mismo tiempo. Probá de nuevo.'
};

export function codigoDeError(e: unknown): string {
	return String((e as { code?: unknown })?.code ?? '').replace(/^firestore\//, '');
}

/** Ejecuta una acción y traduce los errores de Firebase. */
export async function accion<T>(hacer: () => Promise<T>): Promise<T> {
	try {
		return await hacer();
	} catch (e) {
		if (e instanceof AvisoError) throw e;
		console.error(e);
		throw new AvisoError(TEXTOS[codigoDeError(e)] ?? 'Algo salió mal. Probá de nuevo.');
	}
}

/**
 * `getDocs` que no confunde «no hay nada» con «no hay señal»: sin conexión, Firestore responde con lo que tenga
 * guardado el celular, y si nunca se leyó es una lista vacía.
 */
export async function leerLista(consulta: Query) {
	const snap = await getDocs(consulta);
	if (snap.empty && snap.metadata.fromCache) throw sinConexion();
	return snap;
}

export const sinConexion = () => Object.assign(new Error('Sin conexión'), { code: 'unavailable' });

export function usuarioActual() {
	const user = auth.currentUser;
	if (!user) throw new AvisoError('Tenés que iniciar sesión.');
	return user;
}

const CHOQUES = ['permission-denied', 'aborted', 'failed-precondition'];
const INTENTOS = 7;

/**
 * Transacción que vuelve a leer si choca con otra: cuando se guardan varias cosas a la vez, las que llegan tarde
 * reciben «sin permiso» de las reglas y Firestore no lo reintenta. Al releer, o entra, o sale el motivo verdadero.
 */
export async function transaccion<T>(hacer: (tx: Transaction) => Promise<T>): Promise<T> {
	for (let intento = 1; ; intento++) {
		try {
			return await runTransaction(db, hacer);
		} catch (e) {
			if (intento >= INTENTOS || !CHOQUES.includes(codigoDeError(e))) throw e;
			await new Promise((listo) => setTimeout(listo, intento * 150 * (0.5 + Math.random())));
		}
	}
}

/** Código de 8 caracteres fácil de dictar: sin 0/o ni 1/i/l. */
export function nuevoCodigo(): string {
	const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
	let codigo = '';
	while (codigo.length < 8) {
		for (const n of crypto.getRandomValues(new Uint8Array(16))) {
			// Se descartan los valores que harían más probables a las primeras letras.
			if (n < letras.length * 8 && codigo.length < 8) codigo += letras[n % letras.length];
		}
	}
	return codigo;
}

export function enGrupos<T>(lista: T[], tamano: number): T[][] {
	const grupos: T[][] = [];
	for (let i = 0; i < lista.length; i += tamano) grupos.push(lista.slice(i, i + tamano));
	return grupos;
}

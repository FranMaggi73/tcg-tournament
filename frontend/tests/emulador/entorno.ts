import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';

/** Lo que ven los servicios en lugar de `$lib/services/firebase`: la sesión de quien se elija con `como`. */
export const sesion: { db: Firestore; auth: { currentUser: { uid: string; email: string; displayName: string } | null } } = {
	db: null as unknown as Firestore,
	auth: { currentUser: null }
};

let env: RulesTestEnvironment;
const abiertas = new Map<string, Firestore>();

export async function abrirEntorno(projectId: string) {
	const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8399').split(':');
	env = await initializeTestEnvironment({
		projectId: `demo-${projectId}`,
		firestore: { host, port: Number(port), rules: readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8') }
	});
	await env.clearFirestore();
	return env;
}

export const email = (uid: string) => `${uid}@example.com`;

/** Firestore de una persona, con las reglas puestas. `null` es alguien sin sesión. */
export function base(uid: string | null): Firestore {
	const clave = uid ?? '';
	if (!abiertas.has(clave)) {
		const contexto = uid ? env.authenticatedContext(uid, { email: email(uid) }) : env.unauthenticatedContext();
		abiertas.set(clave, contexto.firestore() as unknown as Firestore);
	}
	return abiertas.get(clave)!;
}

/** Los servicios pasan a actuar como esta persona. */
export function como(uid: string) {
	sesion.db = base(uid);
	sesion.auth.currentUser = { uid, email: email(uid), displayName: `Nombre ${uid}` };
}

/** La misma persona en un celular que no tiene nada guardado. */
export function comoNuevo(uid: string): Firestore {
	abiertas.delete(uid);
	como(uid);
	return base(uid);
}

/** Prepara o lee datos sin pasar por las reglas. */
export async function sinReglas<T>(hacer: (db: Firestore) => Promise<T>): Promise<T> {
	let resultado!: T;
	await env.withSecurityRulesDisabled(async (c) => {
		resultado = await hacer(c.firestore() as unknown as Firestore);
	});
	return resultado;
}

export async function cerrarEntorno() {
	abiertas.clear();
	await env.cleanup();
}

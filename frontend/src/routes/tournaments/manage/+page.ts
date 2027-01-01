import { redirect } from '@sveltejs/kit';

/** La lista de torneos ahora es el inicio. Esta dirección queda para los links guardados. */
export function load() {
	redirect(302, '/');
}

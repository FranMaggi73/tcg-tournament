import { authStore } from '$lib/stores/auth.svelte';
import { getUserProfile } from '$lib/services/user';

/** Nombre con el que me anoto: el del perfil, que ya está en memoria, o el de la cuenta. */
export async function miNombre(): Promise<string> {
	const user = authStore.user;
	const perfil = user ? await getUserProfile(user.uid).catch(() => null) : null;
	return perfil?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Duelista';
}

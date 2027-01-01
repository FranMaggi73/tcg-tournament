import { authStore } from './auth.svelte';
import { friendshipApi } from '$lib/services/friends';
import { notificationService } from '$lib/services/notifications';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '$lib/services/firebase';
import type { Notification } from '$lib/types/firebase';

interface InvitationCount {
	count: number;
	isLoading: boolean;
}

export const invitationCountStore = $state<InvitationCount>({
	count: 0,
	isLoading: false
});

let unsubscribe: (() => void) | null = null;

// FIX F3: timestamp para throttle — evita llamadas en ráfaga desde distintos
// componentes (Sidebar + profile/+page.svelte se llaman al mismo tiempo).
let lastRefreshed = 0;

// FIX F2: interfaz para pasar datos ya cargados y evitar re-fetches.
// profile/+page.svelte ya tiene notifications y pendingRequests cargados; pasarlos acá evita duplicar todas esas lecturas de Firestore.
interface RefreshOptions {
	notifications?: Notification[];
	pendingRequestsCount?: number;
}

/** Empieza de cero. Se llama al abrir cada sesión, para no mostrar el número de la cuenta anterior. */
export function resetInvitationCount() {
	invitationCountStore.count = 0;
	lastRefreshed = 0;
}

export async function refreshInvitationCount(opts?: RefreshOptions) {
	if (!authStore.user) {
		invitationCountStore.count = 0;
		return;
	}

	// FIX F3: si no hay datos externos y se llamó hace menos de 30s, salir.
	// Esto evita que Sidebar y otros componentes disparen lecturas redundantes
	// cuando se montan cerca en el tiempo.
	const now = Date.now();
	if (!opts && now - lastRefreshed < 30_000) return;

	const uid = authStore.user.uid;
	invitationCountStore.isLoading = true;
	try {
		const [notifications, pendingRequests] = await Promise.all([
			// FIX F2: usar datos ya cargados si se pasan, evitando el re-fetch
			opts?.notifications !== undefined
				? Promise.resolve(opts.notifications)
				: notificationService.getNotifications(uid),
			opts?.pendingRequestsCount !== undefined
				? Promise.resolve(new Array(opts.pendingRequestsCount))
				: friendshipApi.getPendingRequests().catch(() => [])
		]);

		// Cambió la cuenta mientras se leía: este número ya no es de quien está mirando.
		if (authStore.user?.uid !== uid) return;

		const unreadTournamentInvites = notifications.filter(n => !n.read).length;
		const unreadFriendRequests = pendingRequests.length;

		invitationCountStore.count = unreadTournamentInvites + unreadFriendRequests;

		// Actualizar timestamp solo después de un fetch real (no con datos externos)
		if (!opts) {
			lastRefreshed = Date.now();
		}
	} catch (e) {
		console.error('Error loading invitation count:', e);
		invitationCountStore.count = 0;
	} finally {
		invitationCountStore.isLoading = false;
	}
}

export function startInvitationCountObserver() {
	if (unsubscribe) return;

	unsubscribe = onAuthStateChanged(auth, (user) => {
		if (user) {
			refreshInvitationCount();
		} else {
			invitationCountStore.count = 0;
		}
	});
}

export function stopInvitationCountObserver() {
	if (unsubscribe) {
		unsubscribe();
		unsubscribe = null;
	}
}
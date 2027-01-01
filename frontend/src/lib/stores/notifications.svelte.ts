import { authStore } from './auth.svelte';
import { friendshipApi } from '$lib/services/friends';
import { notificationService } from '$lib/services/notifications';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '$lib/services/firebase';
import { db } from '$lib/services/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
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
// profile/+page.svelte ya tiene notifications, pendingRequests y pedidoNotifications
// cargados; pasarlos acá evita duplicar todas esas lecturas de Firestore.
interface RefreshOptions {
	notifications?: Notification[];
	pendingRequestsCount?: number;
	pedidoNotifsCount?: number;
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

	invitationCountStore.isLoading = true;
	try {
		const uid = authStore.user.uid;

		const [notifications, pendingRequests, pedidoNotifs] = await Promise.all([
			// FIX F2: usar datos ya cargados si se pasan, evitando el re-fetch
			opts?.notifications !== undefined
				? Promise.resolve(opts.notifications)
				: notificationService.getNotifications(uid),
			opts?.pendingRequestsCount !== undefined
				? Promise.resolve(new Array(opts.pendingRequestsCount))
				: friendshipApi.getPendingRequests().catch(() => []),
			opts?.pedidoNotifsCount !== undefined
				? Promise.resolve({ docs: new Array(opts.pedidoNotifsCount) })
				: getDocs(query(
						collection(db, `notificaciones_pedido/${uid}/items`),
						where('leida', '==', false)
					)).catch(() => ({ docs: [] }))
		]);

		const unreadTournamentInvites = notifications.filter(n => !n.read).length;
		const unreadFriendRequests = pendingRequests.length;
		const unreadPedidoNotifs = pedidoNotifs.docs.length;

		invitationCountStore.count = unreadTournamentInvites + unreadFriendRequests + unreadPedidoNotifs;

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
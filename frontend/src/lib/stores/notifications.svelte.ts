import { authStore } from './auth.svelte';
import { friendshipApi } from '$lib/services/friends';
import { notificationService } from '$lib/services/notifications';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '$lib/services/firebase';
import type { Friendship, Notification } from '$lib/types/firebase';

interface InvitationCount {
	count: number;
	/** Invitaciones a torneos ya leídas para el contador: el inicio las muestra sin volver a leer. */
	invites: Notification[];
	requests: number;
	/** Las solicitudes leídas para el contador, o `null` si todavía no se leyeron. */
	pending: Friendship[] | null;
	isLoading: boolean;
}

export const invitationCountStore = $state<InvitationCount>({
	count: 0,
	invites: [],
	requests: 0,
	pending: null,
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
	invitationCountStore.invites = [];
	invitationCountStore.requests = 0;
	invitationCountStore.pending = null;
	lastRefreshed = 0;
}

/** Lo que se acaba de leer para el contador, para que el perfil no lo lea otra vez. `null` si ya es viejo. */
export function recentInvitations(): { notifications: Notification[]; pendingRequests: Friendship[] } | null {
	const { invites, pending } = invitationCountStore;
	return pending && Date.now() - lastRefreshed < 30_000 ? { notifications: invites, pendingRequests: pending } : null;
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
		invitationCountStore.invites = notifications;
		invitationCountStore.requests = unreadFriendRequests;

		// Con la cantidad sola no se sabe cuáles quedan.
		invitationCountStore.pending = opts?.pendingRequestsCount === undefined ? pendingRequests : null;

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

/** Al anotarse con el link o el código, la invitación a ese torneo ya no hace falta. Usa lo ya leído. */
export async function descartarInvitacion(tournamentId: string) {
	const invitacion = invitationCountStore.invites.find((n) => n.tournamentId === tournamentId);
	if (!invitacion) return;
	invitationCountStore.invites = invitationCountStore.invites.filter((n) => n !== invitacion);
	if (!invitacion.read) invitationCountStore.count--;
	await notificationService.discardInvite(invitacion);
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
import { auth, db } from './firebase';
import { collection, query as firestoreQuery, where, getDoc, getDocs, updateDoc, deleteDoc, doc, limit, serverTimestamp, setDoc } from 'firebase/firestore';
import { AvisoError, accion, codigoDeError, usuarioActual } from './acciones';
import { InscripcionCerrada, tournamentApi } from './tournament_api';
import type { Notification, Tournament } from '../types/firebase';

/** Con la inscripción cerrada, `findByCode` no se fija. */
const estoyAnotado = (tournamentId: string) =>
	accion(async () => (await getDoc(doc(db, 'tournaments', tournamentId, 'players', usuarioActual().uid))).exists());

export const notificationService = {
	/**
	 * Invita a un amigo a un torneo propio. Hay una sola invitación por persona y torneo: el id es fijo,
	 * y las reglas no dejan pisarla mientras esté vigente.
	 */
	sendInvite: (recipientId: string, friendshipId: string, tournament: Tournament, inviteCode: string) =>
		accion(async () => {
			try {
				await setDoc(doc(db, 'notifications', `${tournament.id}_${recipientId}`), {
					type: 'tournament_invite',
					recipientId,
					senderId: auth.currentUser?.uid,
					friendshipId,
					tournamentId: tournament.id,
					inviteCode,
					tournamentName: tournament.name,
					message: `Has sido invitado al torneo ${tournament.name}`,
					read: false,
					createdAt: serverTimestamp(),
					expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
				});
			} catch (e) {
				if (codigoDeError(e) !== 'permission-denied') throw e;
				throw new AvisoError('ya tiene una invitación pendiente, o dejaron de ser amigos.');
			}
		}),

	/**
	 * Fetches notifications for a specific user, sorted by newest first.
	 * Expired notifications are automatically deleted on read.
	 */
	async getNotifications(userId: string, maxItems = 20): Promise<Notification[]> {
		try {
			const notificationsRef = collection(db, 'notifications');
			const q = firestoreQuery(
				notificationsRef,
				where('recipientId', '==', userId),
				limit(maxItems)
			);

			const querySnapshot = await getDocs(q);
			const now = new Date();
			const results: Notification[] = [];
			const toDelete: string[] = [];

			for (const docSnap of querySnapshot.docs) {
				const raw = docSnap.data();
				const data = raw as Record<string, unknown>;
				const rawExpiresAt = data.expiresAt;
				let expiresAt: Date;
				if (rawExpiresAt instanceof Date) {
					expiresAt = rawExpiresAt;
				} else if (rawExpiresAt && typeof rawExpiresAt === 'object' && 'toDate' in rawExpiresAt) {
					expiresAt = (rawExpiresAt as { toDate: () => Date }).toDate();
				} else {
					expiresAt = new Date(0);
				}

				// Delete expired notifications
				if (expiresAt <= now) {
					toDelete.push(docSnap.id);
					continue;
				}

				results.push({
					id: docSnap.id,
					type: (data.type as 'tournament_invite') ?? 'tournament_invite',
					recipientId: data.recipientId as string,
					senderId: data.senderId as string,
					tournamentId: data.tournamentId as string,
					inviteCode: data.inviteCode as string,
					tournamentName: data.tournamentName as string,
					message: data.message as string,
					read: data.read as boolean,
					createdAt: (data.createdAt as { toDate?: () => Date })?.toDate?.() ?? new Date(),
					expiresAt
				});
			}

			// Delete expired docs in background (don't await)
			if (toDelete.length > 0) {
				toDelete.forEach(id => {
					deleteDoc(doc(db, 'notifications', id)).catch(() => {});
				});
			}

			// Sort by createdAt descending in memory (avoids composite index requirement)
			results.sort((a, b) => {
				const aTime = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
				const bTime = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
				return bTime - aTime;
			});

			return results;
		} catch (e) {
			console.error('[notifications] Error fetching notifications from Firestore:', e);
			return [];
		}
	},

	/**
	 * Anota a la persona en el torneo y borra la invitación. Si ya estaba anotada, porque entró con el link, solo la
	 * borra. Si no se pudo anotar, la invitación queda.
	 */
	async acceptInvite(invite: Notification, playerName: string) {
		const found = await tournamentApi.findByCode(invite.inviteCode);
		if (found.open && !found.alreadyIn) await tournamentApi.enroll(found, playerName);
		else if (!found.open && !(await estoyAnotado(found.tournamentId))) throw new InscripcionCerrada(found);
		await this.discardInvite(invite);
	},

	/** Borra la invitación de quien ya quedó anotado. Si falla no es un error de ingreso: la invitación vence sola. */
	async discardInvite(invite: Notification) {
		await deleteDoc(doc(db, 'notifications', invite.id)).catch((e) => console.error('[notifications] Error deleting notification:', e));
	},

	rejectInvite: (notificationId: string) => accion(() => deleteDoc(doc(db, 'notifications', notificationId))),

	/**
	 * Marks a notification as read.
	 */
	async markAsRead(notificationId: string) {
		const notificationRef = doc(db, 'notifications', notificationId);
		return await updateDoc(notificationRef, { read: true });
	}
};

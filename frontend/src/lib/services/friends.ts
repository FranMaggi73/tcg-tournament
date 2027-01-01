import { db } from '$lib/services/firebase';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, type QuerySnapshot } from 'firebase/firestore';
import { AvisoError, accion, sinConexion, usuarioActual } from '$lib/services/acciones';
import type { Friendship } from '$lib/types/firebase';

const DIA = 24 * 60 * 60 * 1000;
const friendships = () => collection(db, 'friendships');

const search = (...filters: [keyof Friendship, string][]) => getDocs(query(friendships(), ...filters.map(([field, value]) => where(field, '==', value))));

async function find(...filters: [keyof Friendship, string][]): Promise<Friendship[]> {
	return asFriendships(await search(...filters));
}

function asFriendships(snap: QuerySnapshot): Friendship[] {
	return snap.docs.map((d) => {
		const data = d.data();
		return {
			...data,
			id: d.id,
			createdAt: data.createdAt?.toDate?.() ?? new Date(),
			expiresAt: data.expiresAt?.toDate?.() ?? null
		} as Friendship;
	});
}

const isExpired = (f: Friendship) => f.status === 'pending' && !!f.expiresAt && f.expiresAt < new Date();

/** Separa las solicitudes vigentes y borra las vencidas. */
function dropExpired(list: Friendship[]): Friendship[] {
	for (const f of list.filter(isExpired)) deleteDoc(doc(friendships(), f.id)).catch(() => {});
	return list.filter((f) => !isExpired(f));
}

export const friendshipApi = {
	addFriend: (rawId: string) =>
		accion(async () => {
			const { uid } = usuarioActual();
			const friendId = rawId.trim();
			if (friendId === uid) throw new AvisoError('No podés agregarte a vos mismo.');
			if (!friendId || friendId.includes('/') || !(await getDoc(doc(db, 'users', friendId))).exists()) {
				throw new AvisoError('No existe nadie con ese ID. Revisalo y probá de nuevo.');
			}
			const [sent, received] = await Promise.all([
				find(['user1Id', uid], ['user2Id', friendId]),
				find(['user1Id', friendId], ['user2Id', uid])
			]);
			const current = [...sent, ...received].filter((f) => !isExpired(f));
			if (current.some((f) => f.status === 'accepted')) throw new AvisoError('Ya son amigos.');
			if (sent.some((f) => f.status === 'pending' && !isExpired(f))) throw new AvisoError('Ya le mandaste una solicitud.');
			if (received.some((f) => f.status === 'pending' && !isExpired(f))) {
				throw new AvisoError('Esta persona ya te mandó una solicitud: aceptala desde Invitaciones.');
			}
			if (sent.some((f) => f.status === 'declined')) {
				throw new AvisoError('Esta persona rechazó tu solicitud. Si quiere, te puede agregar con tu ID.');
			}
			// Solo quedan las que rechacé yo o las vencidas: se reemplazan.
			await Promise.all([...sent, ...received].map((f) => deleteDoc(doc(friendships(), f.id))));
			const id = [uid, friendId].sort().join('_');
			await setDoc(doc(friendships(), id), {
				id,
				user1Id: uid,
				user2Id: friendId,
				status: 'pending',
				createdAt: serverTimestamp(),
				expiresAt: new Date(Date.now() + DIA)
			});
		}),

	getFriends: () =>
		accion(async () => {
			const { uid } = usuarioActual();
			const lists = await Promise.all([
				search(['user1Id', uid], ['status', 'accepted']),
				search(['user2Id', uid], ['status', 'accepted'])
			]);
			// Sin señal y sin nada guardado no se sabe si tiene amigos.
			if (lists.every((l) => l.empty) && lists.some((l) => l.metadata.fromCache)) throw sinConexion();
			return lists.flatMap(asFriendships);
		}),

	getPendingRequests: () =>
		accion(async () => dropExpired(await find(['user2Id', usuarioActual().uid], ['status', 'pending']))),

	getOutgoingRequests: () =>
		accion(async () => dropExpired(await find(['user1Id', usuarioActual().uid], ['status', 'pending']))),

	cancelRequest: (friendshipId: string) => accion(() => deleteDoc(doc(friendships(), friendshipId))),

	updateStatus: (friendshipId: string, status: 'accepted' | 'declined') =>
		accion(() => updateDoc(doc(friendships(), friendshipId), { status }))
};

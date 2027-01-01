import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { abrirEntorno, base, cerrarEntorno, como, sesion, sinReglas } from './entorno';

vi.mock('$lib/services/firebase', () => ({ get db() { return sesion.db; }, get auth() { return sesion.auth; } }));
vi.mock('$lib/stores/auth.svelte', () => ({ authStore: { get user() { return sesion.auth.currentUser; } } }));
const { friendshipApi } = await import('$lib/services/friends');
const { notificationService } = await import('$lib/services/notifications');
const { tournamentApi } = await import('$lib/services/tournament_api');
const { descartarInvitacion, invitationCountStore, refreshInvitationCount, resetInvitationCount } = await import('$lib/stores/notifications.svelte');
type Tournament = import('$lib/types/firebase').Tournament;

beforeAll(async () => {
	await abrirEntorno('amigos');
	await sinReglas(async (db) => {
		for (const uid of ['juez', 'ana', 'leo', 'mia']) await setDoc(doc(db, 'users', uid), { uid, displayName: `Nombre ${uid}`, photoURL: null, updatedAt: new Date() });
	});
});
afterAll(cerrarEntorno);

it('agregar un amigo, invitarlo a un torneo y que se anote', async () => {
	como('juez');
	await friendshipApi.addFriend('ana');
	await expect(friendshipApi.addFriend('ana')).rejects.toThrow('Ya le mandaste');
	await expect(friendshipApi.addFriend('nadie')).rejects.toThrow('No existe nadie');
	como('ana');
	await expect(friendshipApi.addFriend('juez')).rejects.toThrow('ya te mandó');
	const [solicitud] = await friendshipApi.getPendingRequests();
	await friendshipApi.updateStatus(solicitud.id, 'accepted');

	como('juez');
	const { id, inviteCode } = await tournamentApi.createTournament('Copa', 'BO3');
	const torneo = { ...(await getDoc(doc(base('juez'), 'tournaments', id))).data(), id } as Tournament;
	const [amistad] = await friendshipApi.getFriends();
	await notificationService.sendInvite('ana', amistad.id, torneo, inviteCode);
	await expect(notificationService.sendInvite('ana', amistad.id, torneo, inviteCode)).rejects.toThrow('invitación pendiente');
	await expect(notificationService.sendInvite('leo', amistad.id, torneo, inviteCode)).rejects.toThrow('dejaron de ser amigos');

	como('ana');
	const [invitacion] = await notificationService.getNotifications('ana');
	expect(invitacion).toMatchObject({ tournamentId: id, tournamentName: 'Copa', read: false });
	await tournamentApi.joinByCode(invitacion.inviteCode, 'Ana');
	expect((await getDoc(doc(base('ana'), 'tournaments', id, 'players', 'ana'))).data()).toMatchObject({ name: 'Ana', uid: 'ana' });
});

it('responder una invitación la saca en el momento y baja el contador; si falla el ingreso, queda', async () => {
	como('juez');
	const [amistad] = await friendshipApi.getFriends();
	const invitar = async (nombre: string) => {
		const { id, inviteCode } = await tournamentApi.createTournament(nombre, 'BO3');
		const torneo = { ...(await getDoc(doc(base('juez'), 'tournaments', id))).data(), id } as Tournament;
		await notificationService.sendInvite('ana', amistad.id, torneo, inviteCode);
		return id;
	};
	const ids = { acepta: await invitar('Acepta'), rechaza: await invitar('Rechaza'), cerrado: await invitar('Cerrado') };
	await sinReglas((db) => setDoc(doc(db, 'tournaments', ids.cerrado), { status: 'playing' }, { merge: true }));

	como('ana');
	// La de «Copa», de la prueba anterior, no se borró porque se anotó con el código.
	const todas = await notificationService.getNotifications('ana');
	const de = (id: string) => todas.find((n) => n.tournamentId === id)!;
	const quedan = async () => (await notificationService.getNotifications('ana')).map((n) => n.tournamentName).sort();
	await refreshInvitationCount();
	expect(invitationCountStore.count).toBe(4);

	await expect(notificationService.acceptInvite(de(ids.cerrado), 'Ana')).rejects.toThrow('ya cerró');
	expect(await quedan()).toEqual(['Acepta', 'Cerrado', 'Copa', 'Rechaza']);

	await notificationService.acceptInvite(de(ids.acepta), 'Ana');
	expect((await getDoc(doc(base('ana'), 'tournaments', ids.acepta, 'players', 'ana'))).exists()).toBe(true);
	expect(await quedan()).toEqual(['Cerrado', 'Copa', 'Rechaza']);

	// Quien ya se había anotado con el código no ve un error: la invitación se va, aunque el torneo haya empezado.
	await sinReglas((db) => setDoc(doc(db, 'tournaments', de(ids.acepta).tournamentId), { status: 'playing' }, { merge: true }));
	const copa = todas.find((n) => n.tournamentName === 'Copa')!;
	await notificationService.acceptInvite(copa, 'Ana');
	await notificationService.acceptInvite(de(ids.acepta), 'Ana');
	expect(await quedan()).toEqual(['Cerrado', 'Rechaza']);

	await notificationService.rejectInvite(de(ids.rechaza).id);
	expect((await getDoc(doc(base('juez'), 'tournaments', ids.rechaza, 'players', 'ana'))).exists()).toBe(false);
	expect(await quedan()).toEqual(['Cerrado']);

	// Aunque se haya leído hace un instante, con la lista de la página el contador baja.
	await refreshInvitationCount({ notifications: await notificationService.getNotifications('ana'), pendingRequestsCount: 0 });
	expect(invitationCountStore.count).toBe(1);
});

it('un rechazo de amistad se respeta', async () => {
	como('leo');
	await friendshipApi.addFriend('mia');
	como('mia');
	const [solicitud] = await friendshipApi.getPendingRequests();
	await friendshipApi.updateStatus(solicitud.id, 'declined');
	como('leo');
	await expect(friendshipApi.addFriend('mia')).rejects.toThrow('rechazó');
	como('mia');
	await friendshipApi.addFriend('leo');
	como('leo');
	expect(await friendshipApi.getPendingRequests()).toHaveLength(1);
});

it('responder una solicitud de amistad baja el contador sin leer de nuevo; si falla, sigue pendiente', async () => {
	como('juez');
	await friendshipApi.addFriend('leo');
	como('leo');
	const pendientes = await friendshipApi.getPendingRequests();
	expect(pendientes.map((s) => s.user1Id).sort()).toEqual(['juez', 'mia']);
	const de = (uid: string) => pendientes.find((s) => s.user1Id === uid)!;
	await refreshInvitationCount({ notifications: [], pendingRequestsCount: pendientes.length });
	expect(invitationCountStore.count).toBe(2);

	// Quien la mandó no puede aceptarla por la otra persona: la respuesta falla y no cambia nada.
	como('mia');
	await expect(friendshipApi.updateStatus(de('mia').id, 'accepted')).rejects.toThrow('No se guardó');
	como('leo');
	expect(await friendshipApi.getPendingRequests()).toHaveLength(2);

	await friendshipApi.updateStatus(de('mia').id, 'accepted');
	const leer = [vi.spyOn(friendshipApi, 'getPendingRequests'), vi.spyOn(notificationService, 'getNotifications')];
	await refreshInvitationCount({ notifications: [], pendingRequestsCount: 1 });
	expect(invitationCountStore.count).toBe(1);
	for (const lectura of leer) {
		expect(lectura).not.toHaveBeenCalled();
		lectura.mockRestore();
	}

	await friendshipApi.updateStatus(de('juez').id, 'declined');
	expect(await friendshipApi.getPendingRequests()).toEqual([]);
	expect((await friendshipApi.getFriends()).map((f) => f.user1Id)).toEqual(['mia']);
});

it('al cambiar de cuenta no queda el contador de la anterior', async () => {
	como('ana');
	resetInvitationCount();
	await refreshInvitationCount();
	expect(invitationCountStore.count).toBe(1);

	como('mia');
	resetInvitationCount();
	expect(invitationCountStore.count).toBe(0);
	await refreshInvitationCount();
	expect(invitationCountStore.count).toBe(0);

	// Si la cuenta cambia mientras se lee, el número de la anterior se descarta.
	como('ana');
	resetInvitationCount();
	const lectura = refreshInvitationCount();
	como('mia');
	await lectura;
	expect(invitationCountStore.count).toBe(0);

	// Al anotarse con el link o el código, la invitación se descarta con lo ya leído.
	como('ana');
	resetInvitationCount();
	await refreshInvitationCount();
	await descartarInvitacion('otro-torneo');
	expect(invitationCountStore.count).toBe(1);
	await descartarInvitacion(invitationCountStore.invites[0].tournamentId);
	expect(invitationCountStore).toMatchObject({ count: 0, invites: [] });
	expect(await notificationService.getNotifications('ana')).toEqual([]);
});

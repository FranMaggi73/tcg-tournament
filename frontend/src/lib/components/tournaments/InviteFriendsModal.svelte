<script lang="ts">
	import { onMount } from 'svelte';
	import { avisar, mensajeDe } from '$lib/avisos.svelte';
	import { friendshipApi } from '$lib/services/friends';
	import { notificationService } from '$lib/services/notifications';
	import { resolveUserProfiles } from '$lib/services/user';
	import { authStore } from '$lib/stores/auth.svelte';
	import type { Friendship, Tournament } from '$lib/types/firebase';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Dialogo from '$lib/components/ui/Dialogo.svelte';

	let { tournament, inviteCode, onClose } = $props<{ tournament: Tournament; inviteCode: string; onClose: () => void }>();

	let friends = $state<{ uid: string; friendshipId: string; nombre: string; foto: string | null }[] | null>(null);
	let elegidos = $state<string[]>([]);
	let isSending = $state(false);
	let errorMessage = $state('');

	const otro = (f: Friendship) => (f.user1Id === authStore.user?.uid ? f.user2Id : f.user1Id);

	async function loadFriends() {
		errorMessage = '';
		try {
			const lista = await friendshipApi.getFriends();
			const perfiles = await resolveUserProfiles(lista.map(otro));
			friends = lista
				.map((f) => ({ uid: otro(f), friendshipId: f.id, nombre: perfiles[otro(f)]?.displayName || 'Jugador', foto: perfiles[otro(f)]?.photoURL ?? null }))
				.sort((a, b) => a.nombre.localeCompare(b.nombre));
		} catch (e) {
			errorMessage = mensajeDe(e);
		}
	}
	onMount(loadFriends);

	async function handleSend() {
		if (!friends || elegidos.length === 0 || isSending) return;
		isSending = true;
		errorMessage = '';
		const chosen = friends.filter((f) => elegidos.includes(f.uid));
		const results = await Promise.allSettled(chosen.map((f) => notificationService.sendInvite(f.uid, f.friendshipId, tournament, inviteCode)));
		isSending = false;
		const failed = chosen.filter((_, i) => results[i].status === 'rejected');
		if (failed.length === 0) {
			avisar(chosen.length === 1 ? 'Invitación enviada.' : `${chosen.length} invitaciones enviadas.`);
			onClose();
			return;
		}
		// Quedan marcados solo los que fallaron.
		elegidos = failed.map((f) => f.uid);
		const reason = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason;
		errorMessage = `No se pudo invitar a ${failed.map((f) => f.nombre).join(', ')}: ${mensajeDe(reason)}`;
	}
</script>

<Dialogo titulo="Invitar amigos" {onClose}>
	{#if friends && friends.length > 0}
		<ul>
			{#each friends as f (f.uid)}
				<li>
					<label class="-mx-1 flex min-h-11 cursor-pointer items-center gap-3 rounded-field px-1 hover:bg-base-200">
						<input type="checkbox" class="checkbox checkbox-primary checkbox-sm border-contorno" value={f.uid} bind:group={elegidos} disabled={isSending} />
						<Avatar nombre={f.nombre} foto={f.foto} class="size-8 text-sm" />
						<span class="min-w-0 wrap-anywhere">{f.nombre}</span>
					</label>
				</li>
			{/each}
		</ul>
	{:else if friends}
		<p class="text-tenue">Todavía no tenés amigos en la app. Podés mandar el link del torneo por WhatsApp, o sumar amigos desde tu perfil.</p>
	{:else if !errorMessage}
		<Cargando texto="Buscando a tus amigos…" />
	{/if}
	{#if errorMessage}<p class="mt-3 text-error" role="alert">{errorMessage}</p>{/if}

	{#snippet acciones()}
		{#if friends && friends.length > 0}
			<button class="btn btn-primary" onclick={handleSend} disabled={isSending || elegidos.length === 0}>
				{#if isSending}<span class="loading loading-spinner loading-sm"></span>{/if}
				{elegidos.length > 1 ? `Invitar a ${elegidos.length}` : 'Invitar'}
			</button>
		{:else if friends}
			<a class="btn btn-primary" href="/profile">Ir a mi perfil</a>
		{:else if errorMessage}
			<button class="btn btn-primary" onclick={loadFriends}>Probar de nuevo</button>
		{/if}
		<button class="btn btn-ghost" onclick={onClose} disabled={isSending}>Cancelar</button>
	{/snippet}
</Dialogo>

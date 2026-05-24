<script lang="ts">
	import { tournamentApi } from '$lib/services/api';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getUserProfile } from '$lib/services/user';

	let { onClose, onSuccess } = $props<{
		onClose: () => void;
		onSuccess?: (tournamentId?: string) => void;
	}>();

	let inviteCode = $state('');
	let isJoining = $state(false);
	let errorMessage = $state('');
	let joinSuccess = $state(false);

	async function handleJoin() {
		if (!inviteCode.trim()) {
			errorMessage = 'Ingresá el código de invitación';
			return;
		}
		isJoining = true;
		errorMessage = '';
		try {
			let playerName = authStore.user?.displayName || '';
			if (authStore.user?.uid) {
				const profile = await getUserProfile(authStore.user.uid);
				if (profile?.displayName) playerName = profile.displayName;
			}
			if (!playerName) playerName = authStore.user?.email?.split('@')[0] || 'Duelista';
			await tournamentApi.joinByCode(inviteCode.trim(), authStore.user?.email || '', playerName);
			joinSuccess = true;
			setTimeout(() => {
				onSuccess?.();
				onClose();
			}, 1200);
		} catch (e: any) {
			errorMessage = e.message;
		} finally {
			isJoining = false;
		}
	}
</script>

<div class="modal modal-open">
	<div class="modal-box bg-base-200 border border-base-300 max-w-sm">
		<h3 class="text-lg font-bold text-primary mb-1">Unirse con Código</h3>
		<p class="text-sm text-base-content/50 mb-5">Ingresá el código de invitación que te compartió el organizador.</p>

		{#if joinSuccess}
			<div class="alert alert-success py-3">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
				</svg>
				<span>¡Te uniste al torneo exitosamente!</span>
			</div>
		{:else}
			<div class="form-control w-full mb-4">
				<label class="label" for="join-code">
					<span class="label-text font-medium">Código de Invitación</span>
				</label>
				<input
					id="join-code"
					type="text"
					bind:value={inviteCode}
					placeholder="Ej. a1b2c3d4"
					class="input input-bordered w-full font-mono tracking-widest text-center text-lg uppercase"
					onkeydown={(e) => e.key === 'Enter' && handleJoin()}
				/>
			</div>

			{#if authStore.user}
				<div class="flex items-center gap-2 px-3 py-2 bg-base-300 rounded-lg text-sm mb-4 border border-primary/10">
					<span class="opacity-50">Te unirás como:</span>
					<span class="font-bold text-primary truncate">
						{authStore.user.displayName || authStore.user.email?.split('@')[0] || 'Duelista'}
					</span>
				</div>
			{/if}

			{#if errorMessage}
				<div class="alert alert-error py-2 text-sm mb-4">
					<span>{errorMessage}</span>
				</div>
			{/if}

			<div class="modal-action mt-2">
				<button class="btn btn-ghost" onclick={onClose} disabled={isJoining}>Cancelar</button>
				<button
					class="btn btn-primary"
					onclick={handleJoin}
					disabled={isJoining || !inviteCode.trim()}
				>
					{#if isJoining}
						<span class="loading loading-spinner loading-sm"></span>
					{/if}
					Unirme
				</button>
			</div>
		{/if}
	</div>
	<div
		class="modal-backdrop"
		role="button"
		tabindex="0"
		onclick={onClose}
		onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClose(); }}
	></div>
</div>
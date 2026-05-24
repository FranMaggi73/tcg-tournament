<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import LoginForm from '$lib/components/auth/LoginForm.svelte';
	import { tournamentApi } from '$lib/services/api';
	import { getUserProfile } from '$lib/services/user';

	let inviteCode = $state('');
	let isJoining = $state(false);
	let joinError = $state('');
	let joinSuccess = $state(false);

	async function handleJoin() {
		if (!inviteCode) {
			joinError = 'Ingresá el código de invitación';
			return;
		}
		isJoining = true;
		joinError = '';
		joinSuccess = false;
		try {
			let playerName = authStore.user?.displayName || '';
			if (authStore.user?.uid) {
				const profile = await getUserProfile(authStore.user.uid);
				if (profile?.displayName) playerName = profile.displayName;
			}
			if (!playerName) playerName = authStore.user?.email?.split('@')[0] || 'Duelista';
			await tournamentApi.joinByCode(inviteCode, authStore.user?.email || '', playerName);
			joinSuccess = true;
		} catch (e: any) {
			joinError = e.message;
		} finally {
			isJoining = false;
		}
	}
</script>

<div class="p-6 flex flex-col items-center justify-center min-h-screen gap-8">
	{#if authStore.isLoading}
		<div class="flex flex-col items-center gap-4">
			<span class="loading loading-ring loading-lg text-primary"></span>
			<p class="text-base-content/50 text-sm">Cargando...</p>
		</div>
	{:else if !authStore.user}
		<div class="flex flex-col items-center gap-6 w-full max-w-md">
			<!-- Logo / Brand -->
			<div class="text-center">
				<div class="flex items-center justify-center gap-3 mb-3">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-10 w-10 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
						<path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
						<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4" />
					</svg>
					<h1 class="text-4xl font-bold text-primary">YGO Hub</h1>
				</div>
				<p class="text-base-content/50 text-sm">Torneos · Pedidos · Gestión para duelistas</p>
			</div>

			<LoginForm />
		</div>
	{:else}
		<div class="w-full max-w-lg">
			<h1 class="text-2xl font-bold text-primary mb-6 text-center">Unirse a un Torneo</h1>

			<div class="card bg-base-200 shadow-lg border border-base-300">
				<div class="card-body">
					{#if joinSuccess}
						<div class="alert alert-success py-4">
							<span>¡Te uniste al torneo exitosamente!</span>
						</div>
					{:else}
						<div class="space-y-4">
							<div class="form-control">
								<label class="label" for="invite-code">
									<span class="label-text">Código de Invitación</span>
								</label>
								<input
									id="invite-code"
									type="text"
									bind:value={inviteCode}
									placeholder="Ej. a1b2c3d4"
									class="input input-bordered w-full"
								/>
							</div>

							<div class="bg-base-300 px-3 py-2 rounded-lg text-sm border border-primary/10">
								<span class="opacity-50">Te unirás como: </span>
								<span class="font-bold text-primary">
									{authStore.user?.displayName || authStore.user?.email?.split('@')[0] || 'Duelista'}
								</span>
							</div>

							{#if joinError}
								<p class="text-error text-sm">{joinError}</p>
							{/if}

							<button
								class="btn btn-primary w-full"
								onclick={handleJoin}
								disabled={isJoining}
							>
								{#if isJoining}
									<span class="loading loading-spinner loading-xs"></span>
								{/if}
								Unirse
							</button>
						</div>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>
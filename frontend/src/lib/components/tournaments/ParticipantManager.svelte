<script lang="ts">
	import { onMount } from 'svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { subscribeToEmails } from '$lib/services/tournament';
	import { getUserProfile } from '$lib/services/user';
	import { authStore } from '$lib/stores/auth.svelte';
	import type { Tournament, Player } from '$lib/types/firebase';

	let { tournament, players } = $props<{
		tournament: Tournament;
		players: Player[];
	}>();

	let isDropping = $state<Record<string, boolean>>({});
	let isRestoring = $state<Record<string, boolean>>({});
	let isJoining = $state(false);
	let guestName = $state('');
	let isAddingGuest = $state(false);
	let emails = $state<Record<string, string>>({});

	// Solo se leen con esta pestaña abierta, y solo los ve el juez.
	onMount(() => subscribeToEmails(tournament.id, (e) => { emails = e; }));

	const isJudge = $derived(authStore.user?.uid === tournament.createdBy);
	const judgeAlreadyJoined = $derived(
		isJudge && players.some((p: Player) => p.uid === authStore.user?.uid)
	);

	async function handleJoinTournament() {
		if (!authStore.user) return;
		isJoining = true;
		try {
			const profile = await getUserProfile(authStore.user.uid).catch(() => null);
			await tournamentApi.joinOwnTournament(tournament.id, profile?.displayName || authStore.user.displayName || 'Jugador');
			alert('¡Te has unido al torneo!');
		} catch (e: any) {
			alert(`Error: ${e.message}`);
		} finally {
			isJoining = false;
		}
	}

	async function handleAddGuest() {
		if (!guestName.trim() || isAddingGuest) return;
		isAddingGuest = true;
		// Se vacía ya, así se puede escribir el siguiente mientras este se guarda.
		const name = guestName;
		guestName = '';
		try {
			await tournamentApi.addGuest(tournament.id, name);
		} catch (e: any) {
			guestName ||= name;
			alert(`Error: ${e.message}`);
		} finally {
			isAddingGuest = false;
		}
	}

	async function handleRemovePlayer(playerId: string) {
		const playerName = players.find((p: Player) => p.id === playerId)?.name || playerId;
		if (!confirm(`¿Estás seguro de que quieres eliminar a ${playerName} del torneo? Se borrará por completo.`)) {
			return;
		}

		isDropping[playerId] = true;
		try {
			await tournamentApi.removeParticipant(tournament.id, playerId);
		} catch (e: any) {
			alert(`Error: ${e.message}`);
		} finally {
			isDropping[playerId] = false;
		}
	}

	async function handleDropPlayer(playerId: string) {
		const playerName = players.find((p: Player) => p.id === playerId)?.name || playerId;
		if (!confirm(`¿Estás seguro de que quieres dropear a ${playerName} del torneo?`)) {
			return;
		}

		isDropping[playerId] = true;
		try {
			await tournamentApi.setPlayerStatus(tournament.id, playerId, 'dropped');
		} catch (e: any) {
			alert(`Error: ${e.message}`);
		} finally {
			isDropping[playerId] = false;
		}
	}

	async function handleRestorePlayer(playerId: string) {
		isRestoring[playerId] = true;
		try {
			await tournamentApi.setPlayerStatus(tournament.id, playerId, 'active');
		} catch (e: any) {
			alert(`Error: ${e.message}`);
		} finally {
			isRestoring[playerId] = false;
		}
	}

	let activePlayers = $derived(players.filter((p: Player) => p.status === 'active'));
	let droppedPlayers = $derived(players.filter((p: Player) => p.status === 'dropped'));
</script>

<div class="space-y-4">
	<div class="flex justify-between items-center">
		<h3 class="text-lg font-bold">Participantes ({activePlayers.length} activos{droppedPlayers.length > 0 ? `, ${droppedPlayers.length} dropeados` : ''})</h3>
		{#if isJudge && tournament.status === 'registration' && !judgeAlreadyJoined}
			<button
				class="btn btn-primary btn-sm"
				disabled={isJoining}
				onclick={handleJoinTournament}
			>
				{#if isJoining}
					<span class="loading loading-spinner loading-xs"></span>
				{/if}
				Unirme al Torneo
			</button>
		{/if}
	</div>

	{#if isJudge && tournament.status === 'registration'}
		<div class="flex gap-2">
			<input
				type="text"
				bind:value={guestName}
				maxlength="60"
				placeholder="Agregar a alguien sin cuenta"
				aria-label="Nombre del jugador sin cuenta"
				class="input input-bordered input-sm flex-1 min-w-0"
				onkeydown={(e) => e.key === 'Enter' && handleAddGuest()}
			/>
			<button class="btn btn-outline btn-sm" disabled={isAddingGuest || !guestName.trim()} onclick={handleAddGuest}>
				Agregar
			</button>
		</div>
	{/if}

	<div class="grid grid-cols-1 gap-3">
		{#each players as p (p.id)}
			<div class="card bg-base-300 p-3 rounded-box border border-base-300 flex justify-between items-center {p.status === 'dropped' ? 'opacity-50' : ''}">
				<div class="flex items-center gap-3">
					<div class="avatar">
						<div class="w-10 rounded-full bg-base-200 ring-1 ring-primary flex items-center justify-center text-xs font-bold text-primary">
							{p.name.charAt(0).toUpperCase()}
						</div>
					</div>
					<div>
						<p class="font-bold">{p.name}</p>
						<p class="text-xs opacity-60">{emails[p.id] || (p.uid === '' ? 'Sin cuenta' : '')}</p>
					</div>
				</div>
				<div class="flex items-center gap-2">
					{#if p.status === 'active'}
						{#if tournament.status === 'registration'}
							<button
								class="btn btn-sm btn-error text-white"
								disabled={!!isDropping[p.id]}
								onclick={() => handleRemovePlayer(p.id)}
							>
								{#if isDropping[p.id]}
									<span class="loading loading-spinner loading-xs"></span>
								{/if}
								Eliminar
							</button>
						{:else if tournament.status === 'playing'}
							<button
								class="btn btn-sm btn-warning text-white"
								disabled={!!isDropping[p.id]}
								onclick={() => handleDropPlayer(p.id)}
							>
								{#if isDropping[p.id]}
									<span class="loading loading-spinner loading-xs"></span>
								{/if}
								Drop
							</button>
						{/if}
					{:else if p.status === 'dropped'}
						<div class="flex items-center gap-2">
							<span class="badge badge-ghost">Dropeado</span>
							{#if tournament.status !== 'completed'}
							<button
								class="btn btn-sm btn-outline btn-success"
								disabled={!!isRestoring[p.id]}
								onclick={() => handleRestorePlayer(p.id)}
							>
								{#if isRestoring[p.id]}
									<span class="loading loading-spinner loading-xs"></span>
								{/if}
								Restaurar
							</button>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		{/each}
		{#if players.length === 0}
			<div class="text-center py-8 opacity-50 italic text-sm">No hay participantes registrados.</div>
		{/if}
	</div>
</div>
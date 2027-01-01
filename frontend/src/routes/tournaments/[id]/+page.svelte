<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/stores';
	import { subscribeToTournament, subscribeToMatches, currentRoundId, subscribeToPlayers } from '$lib/services/tournament';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getTournamentRole } from '$lib/services/roles';
	import StandingsTable from '$lib/components/tournaments/StandingsTable.svelte';
	import { outcomeOf } from '$lib/torneo/suizo';
	import type { Tournament, Match, Player } from '$lib/types/firebase';

	const tournamentId = $page.params.id as string;
	let notFound = $state(false);
	let tournament = $state<Tournament | null>(null);
	let matches = $state<Match[]>([]);
	let players = $state<Player[]>([]);
	let role = $state<'judge' | 'viewer'>('viewer');
	let unsubscribeTournament: () => void;
	let unsubscribeMatches: () => void;
	let unsubscribePlayers: () => void;

	// FIX F1: evitar re-ejecutar findRound + re-suscripción a matches en cada
	// snapshot del torneo cuando la ronda no cambió. Con 20 resultados cargados
	// en una ronda, esto evitaba que findRound se ejecutara 20 veces.
	let lastProcessedRound: string | null = null;

	// Build a lookup map: playerId -> player name
	let playerNames = $derived.by(() => {
		const map: Record<string, string> = {};
		for (const p of players) {
			map[p.id] = p.name;
		}
		return map;
	});

	function getPlayerName(playerId: string): string {
		if (playerId === 'BYE') return 'BYE';
		return playerNames[playerId] || playerId.substring(0, 8) + '...';
	}

	onMount(() => {
		unsubscribeTournament = subscribeToTournament(tournamentId, async (updatedT) => {
			notFound = !updatedT;
			if (!updatedT) return;
			tournament = updatedT;
			role = getTournamentRole(authStore.user?.uid ?? null, updatedT);

			// El id va en la clave: volver atrás y avanzar otra vez da el mismo número con otra ronda.
			const roundKey = `${updatedT.currentRound}|${updatedT.currentRoundId ?? ''}`;

			// FIX F1: solo llamar findRound y re-suscribir matches cuando la ronda
			// realmente cambió, no en cada snapshot de Firestore.
			if (updatedT.currentRound > 0 && roundKey !== lastProcessedRound) {
				lastProcessedRound = roundKey;
				const roundId = await currentRoundId(updatedT);
				if (roundId && lastProcessedRound === roundKey) {
					if (unsubscribeMatches) unsubscribeMatches();
					unsubscribeMatches = subscribeToMatches(tournamentId, roundId, (updatedM) => {
						matches = updatedM;
					});
				}
			} else if (updatedT.currentRound === 0) {
				lastProcessedRound = null;
				unsubscribeMatches?.();
				matches = [];
			}
		});

		unsubscribePlayers = subscribeToPlayers(tournamentId, (updatedP) => {
			players = updatedP;
		});
	});

	onDestroy(() => {
		if (unsubscribeTournament) unsubscribeTournament();
		if (unsubscribeMatches) unsubscribeMatches();
		if (unsubscribePlayers) unsubscribePlayers();
	});

	let activePlayerCount = $derived(players.filter(p => p.status === 'active').length);
</script>

<div class="p-8 max-w-5xl mx-auto">
	<header class="flex justify-between items-center mb-12">
		<div>
			<h1 class="text-4xl font-bold text-primary mb-2">{tournament?.name || (notFound ? 'Este torneo no existe' : 'Cargando Torneo...')}</h1>
			<div class="flex items-center gap-3">
				<span class="badge badge-secondary py-3 px-4">Ronda {tournament?.currentRound || 0}{tournament?.totalRounds ? ` de ${Math.max(tournament.totalRounds, tournament.currentRound)}` : ''}</span>
				<span class="text-base-content/60">• {activePlayerCount} Participantes</span>
			</div>
		</div>

		{#if role === 'judge'}
			<a href="/tournaments/{tournamentId}/manage" class="btn btn-primary btn-sm">Administrar Torneo</a>
		{/if}
	</header>

	<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
		{#each matches as match (match.id)}
			<div class="card bg-base-200 shadow-md border border-base-300 overflow-hidden">
				<div class="p-4 flex flex-col gap-4">
					<div class="flex justify-between items-center opacity-50 text-xs font-mono">
						<span>Match {match.id.substring(0, 5)}</span>
						{#if outcomeOf(match) === 'double_loss'}
							<span class="text-error font-bold uppercase">Doble derrota</span>
						{:else if match.status === 'completed'}
							<span class="text-success font-bold uppercase">Finalizado</span>
						{:else}
							<span class="text-warning font-bold uppercase">En Curso</span>
						{/if}
					</div>

					{#if match.player2Id === 'BYE'}
						<div class="text-center py-2">
							<span class="font-bold">{getPlayerName(match.player1Id)}</span>
							<span class="badge badge-info ml-2">BYE</span>
						</div>
					{:else}
						<div class="flex flex-col gap-3">
							<div class="flex items-center justify-between p-3 rounded-lg {match.winnerId === match.player1Id ? 'bg-success/20 ring-1 ring-success' : 'bg-base-300'}">
								<span class="font-bold">{getPlayerName(match.player1Id)}</span>
								{#if match.status === 'completed'}
									<span class="text-sm opacity-60">{match.player1Score}</span>
								{/if}
								{#if match.winnerId === match.player1Id}
									<span class="badge badge-success text-xs">Ganador</span>
								{/if}
							</div>

							<div class="text-center text-xs font-bold opacity-30">VS</div>

							<div class="flex items-center justify-between p-3 rounded-lg {match.winnerId === match.player2Id ? 'bg-success/20 ring-1 ring-success' : 'bg-base-300'}">
								<span class="font-bold">{getPlayerName(match.player2Id)}</span>
								{#if match.status === 'completed'}
									<span class="text-sm opacity-60">{match.player2Score}</span>
								{/if}
								{#if match.winnerId === match.player2Id}
									<span class="badge badge-success text-xs">Ganador</span>
								{/if}
							</div>
						</div>
					{/if}
				</div>
			</div>
		{/each}
		{#if matches.length === 0}
			<div class="col-span-full flex flex-col items-center justify-center py-20 text-center">
				<div class="text-6xl mb-4">⏳</div>
				<h2 class="text-2xl font-bold">Esperando Pairings</h2>
				<p class="text-base-content/60">El juez esta preparando los enfrentamientos de esta ronda.</p>
			</div>
		{/if}
	</div>

	{#if tournament && tournament.status !== 'registration'}
		<section class="mt-12">
			<StandingsTable
				{tournamentId}
				{players}
				note={tournament.status === 'playing' ? 'Se actualiza cuando termina cada ronda.' : ''}
			/>
		</section>
	{/if}
</div>

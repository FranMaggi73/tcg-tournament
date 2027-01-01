<script lang="ts">
	import { untrack } from 'svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { isValidScore } from '$lib/torneo/suizo';
	import type { Match, Player } from '$lib/types/firebase';

	let { tournamentId, roundNumber, matches, format, players, locked = false } = $props<{
		tournamentId: string;
		roundNumber: number;
		locked?: boolean;
		matches: Match[];
		format: 'BO1' | 'BO3';
		players: Player[];
	}>();

	let scores = $state<Record<string, { s1: number, s2: number }>>({});
	let loadingMatches = $state<Record<string, boolean>>({});
	// Partidas ya cargadas que el juez está corrigiendo.
	let editing = $state<Record<string, boolean>>({});

	const isLocked = (m: Match) => locked || (m.status === 'completed' && !editing[m.id]);

	// Build player name lookup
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

	// Antes de dibujar: cada partida nueva necesita sus scores para mostrarse.
	$effect.pre(() => {
		matches.forEach((m: Match) => {
			// Lo ya guardado sigue a Firestore, por si se cargó desde otra pestaña.
			if (!untrack(() => scores[m.id]) || (m.status === 'completed' && !editing[m.id])) {
				scores[m.id] = { s1: m.player1Score || 0, s2: m.player2Score || 0 };
			}
		});
	});

	async function handleSetResult(match: Match) {
		const { s1, s2 } = scores[match.id];
		if (!isValidScore(format, s1, s2)) return;

		loadingMatches[match.id] = true;
		try {
			await tournamentApi.submitMatchResult(tournamentId, match.roundId, match.id, s1, s2);
			editing[match.id] = false;
		} catch (e: any) {
			alert(`Error: ${e.message}`);
		} finally {
			loadingMatches[match.id] = false;
		}
	}
</script>

<div class="space-y-6">
	<div class="flex justify-between items-center mb-4">
		<h3 class="text-lg font-semibold">Pairings - Ronda {roundNumber}</h3>
		<div class="badge badge-outline">
			{matches.filter((m: Match) => m.status === 'completed').length} / {matches.length} Completadas
		</div>
	</div>

	<div class="grid grid-cols-1 gap-4">
		{#each matches as match (match.id)}
			<div class="card bg-base-300 shadow-sm border border-base-300 p-4 flex flex-col gap-4">
				<div class="flex justify-between items-center">
					<span class="text-xs font-mono text-base-content/50">Match {match.id.substring(0, 5)}</span>
					{#if match.status === 'completed'}
						<div class="badge badge-success text-xs">Completada</div>
					{:else}
						<div class="badge badge-ghost text-xs">Pendiente</div>
					{/if}
				</div>

				{#if match.player2Id === 'BYE'}
					<div class="text-center py-2">
						<span class="font-bold text-lg">{getPlayerName(match.player1Id)}</span>
						<span class="badge badge-info ml-2">BYE</span>
					</div>
				{:else}
					<div class="flex items-center justify-between gap-4">
						<!-- Player 1 -->
						<div class="flex flex-col gap-1 flex-1">
							<span class="font-bold text-lg">{getPlayerName(match.player1Id)}</span>
							<div class="flex items-center gap-2">
								<select
									class="select select-bordered h-8 w-16 text-center text-sm"
									bind:value={scores[match.id].s1}
									disabled={isLocked(match)}
								>
									{#if format === 'BO3'}
										<option value={0}>0</option>
										<option value={1}>1</option>
										<option value={2}>2</option>
									{:else}
										<option value={0}>0</option>
										<option value={1}>1</option>
									{/if}
								</select>
								<span class="text-xs opacity-50">pts</span>
							</div>
						</div>

						<div class="text-xl font-bold opacity-30">VS</div>

						<!-- Player 2 -->
						<div class="flex flex-col gap-1 flex-1 items-end">
							<span class="font-bold text-lg">{getPlayerName(match.player2Id)}</span>
							<div class="flex items-center gap-2 justify-end">
								<select
									class="select select-bordered h-8 w-16 text-center text-sm"
									bind:value={scores[match.id].s2}
									disabled={isLocked(match)}
								>
									{#if format === 'BO3'}
										<option value={0}>0</option>
										<option value={1}>1</option>
										<option value={2}>2</option>
									{:else}
										<option value={0}>0</option>
										<option value={1}>1</option>
									{/if}
								</select>
								<span class="text-xs opacity-50">pts</span>
							</div>
						</div>
					</div>

					{#if match.status === 'completed' && !editing[match.id]}
						{#if !locked}
							<div class="flex justify-center mt-2">
								<button class="btn btn-ghost btn-xs" onclick={() => editing[match.id] = true}>Corregir resultado</button>
							</div>
						{/if}
					{:else}
					<div class="flex justify-center gap-2 mt-2">
						{#if editing[match.id]}
							<button class="btn btn-ghost btn-xs" disabled={loadingMatches[match.id]} onclick={() => editing[match.id] = false}>Cancelar</button>
						{/if}
						<button
							class="btn btn-primary btn-xs"
							disabled={isLocked(match) || loadingMatches[match.id] || !isValidScore(format, scores[match.id]?.s1, scores[match.id]?.s2)}
							onclick={() => handleSetResult(match)}
						>
							{#if loadingMatches[match.id]}
								<span class="loading loading-spinner"></span>
							{/if}
							Guardar Resultado
						</button>
					</div>
					{/if}
				{/if}
			</div>
		{/each}

		{#if matches.length === 0}
			<div class="text-center py-10 text-base-content/50">
				No hay pairings para esta ronda.
			</div>
		{/if}
	</div>
</div>
<script lang="ts">
	import { untrack } from 'svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { isValidResult, outcomeOf, winsNeeded, type Outcome } from '$lib/torneo/suizo';
	import type { Match, Player } from '$lib/types/firebase';

	let { tournamentId, roundNumber, matches, format, players, locked = false } = $props<{
		tournamentId: string;
		roundNumber: number;
		locked?: boolean;
		matches: Match[];
		format: 'BO1' | 'BO3';
		players: Player[];
	}>();

	let scores = $state<Record<string, { outcome: Outcome | '', s1: number, s2: number }>>({});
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
				scores[m.id] = { outcome: outcomeOf(m) ?? '', s1: m.player1Score || 0, s2: m.player2Score || 0 };
			}
		});
	});

	/** Duelos ganados que puede tener cada lado según lo que eligió el juez. */
	function allowedScores(match: Match, side: 'player1' | 'player2'): number[] {
		const { outcome } = scores[match.id];
		const need = winsNeeded(format);
		if (outcome === side) return [need];
		return Array.from({ length: need }, (_, i) => i);
	}

	/** Al elegir el resultado, acomoda los duelos para que valgan. */
	function fitScores(match: Match) {
		const s = scores[match.id];
		const fit = (value: number, allowed: number[]) => (allowed.includes(value) ? value : allowed.at(-1)!);
		// Quien pierde por elección del juez arranca en 0, salvo que ya tuviera un marcador que sirve.
		s.s1 = s.outcome === 'player2' && s.s1 >= winsNeeded(format) ? 0 : fit(s.s1, allowedScores(match, 'player1'));
		s.s2 = s.outcome === 'player1' && s.s2 >= winsNeeded(format) ? 0 : fit(s.s2, allowedScores(match, 'player2'));
	}

	async function handleSetResult(match: Match) {
		const { outcome, s1, s2 } = scores[match.id];
		if (!outcome || !isValidResult(format, outcome, s1, s2)) return;

		loadingMatches[match.id] = true;
		try {
			await tournamentApi.submitMatchResult(tournamentId, match.roundId, match.id, outcome, s1, s2);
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
					<select
						class="select select-bordered select-sm w-full max-w-xs mx-auto"
						aria-label="Resultado de la partida"
						bind:value={scores[match.id].outcome}
						onchange={() => fitScores(match)}
						disabled={isLocked(match)}
					>
						<option value="" disabled>Elegí el resultado</option>
						<option value="player1">Ganó {getPlayerName(match.player1Id)}</option>
						<option value="player2">Ganó {getPlayerName(match.player2Id)}</option>
						<option value="double_loss">Doble derrota (no terminó)</option>
					</select>
					<div class="flex items-center justify-between gap-4">
						<!-- Player 1 -->
						<div class="flex flex-col gap-1 flex-1">
							<span class="font-bold text-lg">{getPlayerName(match.player1Id)}</span>
							<div class="flex items-center gap-2">
								<select
									class="select select-bordered h-8 w-16 text-center text-sm"
									bind:value={scores[match.id].s1}
									disabled={isLocked(match) || !scores[match.id].outcome}
								>
									{#each allowedScores(match, 'player1') as n}
										<option value={n}>{n}</option>
									{/each}
								</select>
								<span class="text-xs opacity-50">duelos</span>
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
									disabled={isLocked(match) || !scores[match.id].outcome}
								>
									{#each allowedScores(match, 'player2') as n}
										<option value={n}>{n}</option>
									{/each}
								</select>
								<span class="text-xs opacity-50">duelos</span>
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
							disabled={isLocked(match) || loadingMatches[match.id] || !scores[match.id].outcome}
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
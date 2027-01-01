<script lang="ts">
	import { generateStandingsCSV, downloadCSV } from '$lib/services/export';
	import { compareStandings } from '$lib/torneo/suizo';
	import type { Player } from '$lib/types/firebase';

	// Usa los jugadores que la página ya tiene: no hace ninguna lectura propia.
	let { tournamentId, players, note = '' } = $props<{
		tournamentId: string;
		players: Player[];
		note?: string;
	}>();

	let sortedPlayers = $derived([...players].sort(compareStandings));

	function handleExport() {
		const csv = generateStandingsCSV(sortedPlayers.map((p, i) => ({ ...p, rank: i + 1 })));
		downloadCSV(csv, `standings_${tournamentId}.csv`);
	}
</script>

<div class="space-y-6">
	<div class="flex justify-between items-center mb-4 gap-4">
		<div>
			<h3 class="text-xl font-bold text-primary">Clasificación</h3>
			{#if note}<p class="text-xs text-base-content/50">{note}</p>{/if}
		</div>
		<button class="btn btn-outline btn-sm" onclick={handleExport}>
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
			</svg>
			Exportar CSV
		</button>
	</div>

	<div class="overflow-x-auto">
		<table class="table table-zebra w-full">
			<thead>
				<tr class="text-base-content/60">
					<th>#</th>
					<th>Jugador</th>
					<th class="text-center">Pts</th>
					<th class="text-center">W</th>
					<th class="text-center">L</th>
					<th class="text-center">D</th>
					<th class="text-center">OMW%</th>
					<th class="text-center">GW%</th>
					<th class="text-center">OGW%</th>
				</tr>
			</thead>
			<tbody>
				{#each sortedPlayers as p, index (p.id)}
					<tr class="hover transition-colors {p.status === 'dropped' ? 'opacity-50' : ''}">
						<td class="font-bold text-center">
							{#if index === 0}
								<div class="badge badge-primary gap-2">1</div>
							{:else if index === 1}
								<div class="badge badge-secondary gap-2">2</div>
							{:else if index === 2}
								<div class="badge badge-accent gap-2">3</div>
							{:else}
								{index + 1}
							{/if}
						</td>
						<td>
							<div class="flex items-center gap-3">
								<div class="w-8 h-8 rounded-full bg-base-300 ring-1 ring-primary flex items-center justify-center text-xs font-bold shrink-0">
									{p.name.charAt(0).toUpperCase()}
								</div>
								<span class="font-medium">{p.name}</span>
								{#if p.status === 'dropped'}
									<span class="badge badge-ghost badge-xs">Dropped</span>
								{/if}
							</div>
						</td>
						<td class="text-center font-bold">{p.totalScore}</td>
						<td class="text-center">{p.wins}</td>
						<td class="text-center">{p.losses}</td>
						<td class="text-center">{p.draws}</td>
						<td class="text-center">{(p.omw * 100).toFixed(1)}%</td>
						<td class="text-center">{(p.gw * 100).toFixed(1)}%</td>
						<td class="text-center">{(p.ogw * 100).toFixed(1)}%</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

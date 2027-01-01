<script lang="ts">
	import { enMesas } from '$lib/stores/torneoEnVivo.svelte';
	import { outcomeOf } from '$lib/torneo/suizo';
	import type { Match } from '$lib/types/firebase';

	let { partidas, nombre, yo = '' } = $props<{ partidas: Match[]; nombre: (id: string) => string; /** Mi id, para marcar mi partida. */ yo?: string }>();
	const filas = $derived(enMesas(partidas).map(({ partida, mesa }) => ({ m: partida, mesa, r: outcomeOf(partida) })));
	const listas = $derived(partidas.filter((m: Match) => m.status === 'completed').length);
</script>

<p class="mb-3 text-sm text-tenue">{listas === partidas.length ? 'Están todos los resultados.' : `${listas} de ${partidas.length} partidas con resultado.`}</p>
<ul class="papeleta divide-y divide-base-300">
	{#each filas as { m, mesa, r } (m.id)}
		<li class="grid min-h-14 grid-cols-[2rem_1fr_auto_1fr] items-center gap-x-2 px-3 py-2 {yo && (m.player1Id === yo || m.player2Id === yo) ? 'border-l-6 border-l-primary' : ''}">
			{#if mesa}
				<span class="text-sm text-tenue"><span class="sr-only">Mesa </span>{mesa}</span>
				<span class="titulo text-right text-lg {r && r !== 'player1' ? 'text-tenue' : ''}">{nombre(m.player1Id)}{#if r === 'player1'}<span class="sr-only"> ganó</span>{/if}</span>
				<span class="min-w-12 text-center">
					{#if r}
						<span class="titulo text-xl whitespace-nowrap"><span class={r === 'player1' ? 'text-success' : ''}>{m.player1Score}</span>–<span class={r === 'player2' ? 'text-success' : ''}>{m.player2Score}</span></span>
					{:else}<span class="text-sm text-tenue">contra</span>{/if}
				</span>
				<span class="titulo text-lg {r && r !== 'player2' ? 'text-tenue' : ''}">{nombre(m.player2Id)}{#if r === 'player2'}<span class="sr-only"> ganó</span>{/if}</span>
				{#if r === 'double_loss'}<span class="col-span-3 col-start-2 text-center text-sm text-error">Doble derrota</span>{/if}
			{:else}
				<span></span>
				<span class="col-span-3"><span class="titulo text-lg">{nombre(m.player1Id)}</span> <span class="text-sm text-tenue">ronda libre (BYE), suma 3 puntos</span></span>
			{/if}
		</li>
	{/each}
</ul>

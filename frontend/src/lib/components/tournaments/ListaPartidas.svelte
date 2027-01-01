<script lang="ts">
	import { enMesas } from '$lib/stores/torneoEnVivo.svelte';
	import { outcomeOf } from '$lib/torneo/suizo';
	import { noCoinciden } from '$lib/torneo/carga';
	import CargadoPor from '$lib/components/tournaments/CargadoPor.svelte';
	import Nombre from '$lib/components/ui/Nombre.svelte';
	import type { Match } from '$lib/types/firebase';

	let { partidas, nombre, corto, yo = '', porTiempo = false } = $props<{ partidas: Match[]; nombre: (id: string) => string; /** Para que entre en un renglón. */ corto: (id: string) => string; /** Mi id, para marcar mi partida. */ yo?: string; /** El tiempo se cumplió: sin resultado, es doble derrota. */ porTiempo?: boolean }>();
	const filas = $derived(enMesas(partidas).map(({ partida, mesa }) => ({ m: partida, mesa, r: outcomeOf(partida) })));
	const listas = $derived(partidas.filter((m: Match) => m.status === 'completed').length);
</script>

{#snippet quien(m: Match, lugar: 'player1' | 'player2', gano: boolean, final: boolean)}
	<span class="min-w-0 wrap-anywhere {gano ? 'font-semibold' : final ? 'text-tenue' : ''}"><Nombre completo={nombre(lugar === 'player1' ? m.player1Id : m.player2Id)} corto={corto(lugar === 'player1' ? m.player1Id : m.player2Id)} />{#if gano}<span class="sr-only"> ganó</span>{/if}<CargadoPor partida={m} {lugar} /></span>
{/snippet}

<!-- Las dos personas enfrentadas contra el resultado: la misma forma que usa el juez para cargarlo. -->
<ul class="-mx-2 leading-tight" aria-label="{listas} de {partidas.length} partidas con resultado">
	{#each filas as { m, mesa, r } (m.id)}
		<li class="grid min-h-10 lg:min-h-11 {r === 'double_loss' || (porTiempo && !r) || noCoinciden(m) ? 'grid-cols-[1rem_1fr_auto_1fr]' : 'grid-cols-[1rem_1fr_2.25rem_1fr]'} items-center gap-x-1.5 rounded-field px-2 py-1 {yo && (m.player1Id === yo || m.player2Id === yo) ? 'bg-suave' : ''}">
			{#if mesa}
				<span class="text-sm text-tenue tabular-nums"><span class="sr-only">Mesa </span>{mesa}</span>
				<span class="text-right">{@render quien(m, 'player1', r === 'player1', !!r || porTiempo)}</span>
				<span class="text-center whitespace-nowrap tabular-nums {r ? 'font-semibold' : 'text-sm text-tenue'}">{#if r}{m.player1Score}–{m.player2Score}{#if r === 'double_loss'}<span class="block text-xs font-normal text-tenue">doble derrota</span>{/if}<CargadoPor partida={m} lugar="medio" />{:else if porTiempo}<span class="block text-xs leading-4">doble derrota<br />por tiempo</span>{:else}vs{/if}</span>
				{@render quien(m, 'player2', r === 'player2', !!r || porTiempo)}
			{:else}
				<span class="col-span-3 col-start-2"><Nombre completo={nombre(m.player1Id)} corto={corto(m.player1Id)} /> <span class="text-sm text-tenue">ronda libre (BYE)</span></span>
			{/if}
		</li>
	{/each}
</ul>

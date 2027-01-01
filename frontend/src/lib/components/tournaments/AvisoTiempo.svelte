<script lang="ts">
	import type { RelojRonda } from '$lib/stores/relojRonda.svelte';
	import type { Match } from '$lib/types/firebase';

	let { ronda, partidas, juez = false } = $props<{ ronda: RelojRonda; partidas: Match[] | null; juez?: boolean }>();
	const faltaAlguna = $derived(!!partidas?.some((m: Match) => m.status !== 'completed'));
</script>

<div role="status">
	{#if ronda.terminado && faltaAlguna}
		<p class="mb-1.5 rounded-box bg-primary px-3 py-2 text-primary-content"><strong class="font-semibold">Terminó el tiempo.</strong> Las partidas sin resultado quedan como doble derrota.{#if juez}{' '}Podés cambiarlas.{/if}</p>
	{/if}
</div>

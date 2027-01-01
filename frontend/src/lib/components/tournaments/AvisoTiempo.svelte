<script lang="ts">
	import type { RelojRonda } from '$lib/stores/relojRonda.svelte';
	import type { Match, Tournament } from '$lib/types/firebase';

	// Solo avisa: no carga resultados ni impide cargarlos. Lo que dice de la doble derrota es del reglamento, que no
	// contempla jugar a un duelo.
	let { ronda, formato, partidas } = $props<{ ronda: RelojRonda; formato: Tournament['format']; partidas: Match[] | null }>();
	const faltaAlguna = $derived(!partidas || partidas.some((m: Match) => m.status !== 'completed'));
</script>

<div role="status">
	{#if ronda.terminado && faltaAlguna}
		<p class="mb-1.5 rounded-box bg-primary px-3 py-2 text-primary-content"><strong class="font-semibold">Terminó el tiempo de la ronda.</strong>{#if formato === 'BO3'}{' '}Por reglamento, la partida que no terminó es doble derrota.{/if}</p>
	{/if}
</div>

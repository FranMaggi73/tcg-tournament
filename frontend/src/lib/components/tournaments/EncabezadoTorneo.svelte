<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Tournament } from '$lib/types/firebase';
	import { estado, formato, plural } from '$lib/textos';
	import Icono from '$lib/components/ui/Icono.svelte';

	let { torneo, jugadores, children } = $props<{ torneo: Tournament; jugadores: number | null; children?: Snippet }>();
	const total = $derived(Math.max(torneo.totalRounds, torneo.currentRound));
</script>

<header class="mb-4 sm:mb-6">
	<div class="flex items-center justify-between gap-2">
		<a href="/" class="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-field px-2 text-sm text-tenue hover:text-base-content"><Icono nombre="atras" class="size-4" />Torneos</a>
		{@render children?.()}
	</div>
	<h1 class="text-3xl wrap-anywhere sm:text-4xl">{torneo.name}</h1>
	<p class="mt-2 flex flex-wrap gap-x-3 text-sm text-tenue">
		<strong class="text-base-content">{estado(torneo)}</strong>
		{#if jugadores !== null}<span>{plural(jugadores, 'jugador', 'jugadores')}</span>{/if}
		<span>{formato(torneo.format)}</span>
	</p>
	{#if torneo.status === 'playing' && total > 0}
		<div class="mt-3 flex gap-1" aria-hidden="true">
			{#each { length: total }, i}
				<span class="h-1.5 flex-1 rounded-selector {i < torneo.currentRound ? 'bg-primary' : 'bg-base-300'}"></span>
			{/each}
		</div>
	{/if}
</header>

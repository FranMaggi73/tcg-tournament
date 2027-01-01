<script lang="ts">
	import { mostrar } from '$lib/torneo/reloj';
	import type { RelojRonda } from '$lib/stores/relojRonda.svelte';

	// En la barra de arriba, en el mismo lugar para todos y siempre a la vista. Solo si el juez usa el reloj.
	let { ronda, abrir } = $props<{ ronda: RelojRonda; /** Solo el juez: abre los botones. */ abrir?: () => void }>();

	const detalle = $derived(ronda.sinSenal ? 'sin señal' : ronda.pausado ? 'en pausa' : '');
	const hora = $derived(ronda.falta === null ? '–:––' : mostrar(ronda.falta));
	const dicho = $derived(ronda.terminado ? 'Terminó el tiempo de la ronda' : `Faltan ${hora}${detalle ? `, ${detalle}` : ''}`);
</script>

{#snippet cara()}
	{#if ronda.terminado}
		<span class="rounded-field bg-primary px-1.5 py-1 text-sm font-semibold text-primary-content">Tiempo</span>
	{:else}
		<span class="grid justify-items-center tabular-nums {detalle ? 'text-tenue' : ''}">
			<span class="text-lg leading-5.5 font-semibold">{hora}</span>
			{#if detalle}<span class="text-xs leading-3.5 whitespace-nowrap">{detalle}</span>{/if}
		</span>
	{/if}
{/snippet}

{#if ronda.reloj}
	{#if abrir}
		<button class="flex h-11 min-w-14 shrink-0 cursor-pointer items-center justify-center rounded-field px-1 hover:bg-base-200 active:bg-base-300" aria-label="Reloj de la ronda. {dicho}" title={ronda.sinSenal ? 'Sin señal: puede haber cambiado' : 'Reloj de la ronda'} onclick={abrir}>{@render cara()}</button>
	{:else}
		<div class="flex min-w-14 shrink-0 items-center justify-center px-1" role="timer" aria-label={dicho} title={ronda.sinSenal ? 'Sin señal: puede haber cambiado' : 'Tiempo de la ronda'}>{@render cara()}</div>
	{/if}
{/if}

<script lang="ts">
	import type { Snippet } from 'svelte';
	// Para listas vacías, esperas y errores.
	let { titulo, principal = false, children } = $props<{ titulo: string; /** Es lo único de la página: lleva el título de nivel 1. */ principal?: boolean; children?: Snippet }>();
</script>

<div class="flex max-w-md flex-col gap-1 {principal ? 'py-6' : 'py-3'}">
	<svelte:element this={principal ? 'h1' : 'h2'} class={principal ? 'text-2xl' : 'text-lg'}>{titulo}</svelte:element>
	{#if children}<div class="flex flex-col items-start gap-3 text-tenue">{@render children()}</div>{/if}
</div>

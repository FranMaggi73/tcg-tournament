<script lang="ts">
	import type { Snippet } from 'svelte';
	// Un lugar del tapete todavía sin carta: para listas vacías, esperas y errores.
	let { titulo, principal = false, children } = $props<{ titulo: string; /** Es lo único de la página: lleva el título de nivel 1. */ principal?: boolean; children?: Snippet }>();
</script>

<div class="flex flex-col items-center gap-3 rounded-box border-2 border-dashed border-contorno/60 px-5 py-8 text-center">
	<svelte:element this={principal ? "h1" : "h2"} class="text-2xl">{titulo}</svelte:element>
	{#if children}<div class="flex max-w-sm flex-col items-center gap-4 text-tenue">{@render children()}</div>{/if}
</div>

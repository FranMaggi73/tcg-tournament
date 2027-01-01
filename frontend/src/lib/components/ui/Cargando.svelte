<script lang="ts">
	import Demora from './Demora.svelte';

	let { texto = 'Cargando…', enVivo = false } = $props<{ texto?: string; /** Espera datos en vivo: si tarda, avisa que no hay señal. */ enVivo?: boolean }>();
</script>

<div class="px-4 py-12 text-center text-tenue">
	<p class="flex items-center justify-center gap-2" role="status"><span class="loading loading-spinner"></span>{texto}</p>
	{#if enVivo}<Demora />{/if}
</div>

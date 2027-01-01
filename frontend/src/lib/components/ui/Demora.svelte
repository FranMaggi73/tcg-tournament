<script lang="ts">
	import { onMount } from 'svelte';

	// Aviso para las esperas en vivo: si la señal no está, no hay respuesta que mostrar.
	let tarda = $state(false);
	onMount(() => {
		const espera = setTimeout(() => (tarda = true), navigator.onLine ? 8000 : 1000);
		return () => clearTimeout(espera);
	});
</script>

<div role="status">{#if tarda}<p class="mt-1 text-tenue">Parece que no hay conexión. Apenas vuelva la señal, aparece solo.</p>{/if}</div>

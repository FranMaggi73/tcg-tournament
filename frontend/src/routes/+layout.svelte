<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { authStore } from '$lib/stores/auth.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Barra from '$lib/components/Barra.svelte';
	import Avisos from '$lib/components/ui/Avisos.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';

	let { children } = $props();

	const enIngreso = $derived(page.url.pathname === '/login');

	$effect(() => {
		if (!authStore.isLoading && !authStore.user && !enIngreso) {
			// Quien llega con un link vuelve a ese link después de ingresar.
			const destino = page.url.pathname + page.url.search;
			goto(destino === '/' ? '/login' : `/login?volver=${encodeURIComponent(destino)}`, { replaceState: true });
		}
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="flex min-h-dvh flex-col">
	{#if authStore.user && !enIngreso}
		<!-- Una por cuenta: así el contador nunca queda con el número de la anterior. -->
		{#key authStore.user.uid}<Barra />{/key}
	{/if}

	<main class="flex flex-1 flex-col">
		<!-- Las páginas leen datos que piden sesión: sin ella no se dibujan. -->
		{#if authStore.user || enIngreso}
			<!-- Saltar en el historial de un torneo a otro, o de un perfil a otro, abre la página de nuevo con sus datos. -->
			{#key page.url.pathname}{@render children()}{/key}
		{:else}
			<Cargando />
		{/if}
	</main>
</div>

<Avisos />

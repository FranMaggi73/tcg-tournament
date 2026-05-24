<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { authStore } from '$lib/stores/auth.svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import Sidebar from '$lib/components/Sidebar.svelte';

	let { children } = $props();
	let sidebarCollapsed = $state(false);

	$effect(() => {
		const pathname = $page.url.pathname as string;
		const isPublic =
			pathname === '/login' ||
			(pathname.startsWith('/pedidos/') && pathname.endsWith('/join'));

		if (!authStore.isLoading && !authStore.user && !isPublic) {
			goto('/login');
		}
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="min-h-screen bg-base-100 text-base-content font-sans">
	{#if authStore.user}
		<Sidebar bind:collapsed={sidebarCollapsed} />
	{/if}
	<main class="min-h-screen transition-all duration-200 {authStore.user ? (sidebarCollapsed ? 'ml-16' : 'ml-52') : ''}">
		{@render children()}
	</main>
</div>
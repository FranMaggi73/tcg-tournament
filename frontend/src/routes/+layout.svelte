<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { authStore } from '$lib/stores/auth.svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import Sidebar from '$lib/components/Sidebar.svelte';

	let { children } = $props();
	let sidebarCollapsed = $state(false);
	let mobileOpen = $state(false);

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
		<!-- Top bar mobile -->
		<div class="sm:hidden fixed top-0 left-0 right-0 h-12 bg-base-200 border-b border-base-300 z-30 flex items-center px-4 gap-3">
			<button
				class="p-1.5 rounded-lg hover:bg-base-300 text-base-content/60 hover:text-base-content"
				onclick={() => (mobileOpen = true)}
				aria-label="Abrir menú"
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
				</svg>
			</button>
			<span class="text-primary font-bold text-sm tracking-wide">YGO Hub</span>
		</div>

		<Sidebar bind:collapsed={sidebarCollapsed} bind:mobileOpen />
	{/if}

	<main class="min-h-screen transition-all duration-200
		{authStore.user ? 'pt-12 sm:pt-0' : ''}
		{authStore.user ? (sidebarCollapsed ? 'sm:ml-16' : 'sm:ml-52') : ''}
	">
		{@render children()}
	</main>
</div>
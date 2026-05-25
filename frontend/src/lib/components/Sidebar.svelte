<script lang="ts">
	import { page } from '$app/stores';
	import { authStore } from '$lib/stores/auth.svelte';
	import { userCache } from '$lib/stores/users.svelte';
	import { logout } from '$lib/services/auth-utils';
	import { onMount } from 'svelte';
	import { getUserProfile } from '$lib/services/user';
	import { invitationCountStore, refreshInvitationCount } from '$lib/stores/notifications.svelte';

	let { collapsed = $bindable(false), mobileOpen = $bindable(false) } = $props<{
		collapsed: boolean
		mobileOpen: boolean
	}>();

	let isMobile = $state(false);
	let currentProfile = $derived(userCache.profiles[authStore.user?.uid ?? ''] ?? null);
	let displayName = $derived(currentProfile?.displayName || authStore.user?.displayName || 'Duelista');

	onMount(async () => {
		const mq = window.matchMedia('(max-width: 639px)');
		isMobile = mq.matches;
		mq.addEventListener('change', e => (isMobile = e.matches));

		if (authStore.user?.uid && !currentProfile) {
			await getUserProfile(authStore.user.uid);
		}
		await refreshInvitationCount();
	});

	const navItems = [
		{
			href: '/',
			label: 'Inicio',
			icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1'
		},
		{
			href: '/tournaments/manage',
			label: 'Torneos',
			icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10'
		},
		{
			href: '/pedidos',
			label: 'Pedidos',
			icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4'
		},
		{
			href: '/profile',
			label: 'Perfil',
			icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
			showBadge: true
		}
	];

	function isActive(href: string, pathname: string): boolean {
		if (href === '/') return pathname === '/';
		return pathname.startsWith(href);
	}

	function handleNavClick() {
		if (isMobile) mobileOpen = false;
	}
</script>

<!-- Backdrop mobile -->
{#if mobileOpen && isMobile}
	<div
		class="fixed inset-0 bg-black/50 z-30"
		onclick={() => (mobileOpen = false)}
	></div>
{/if}

<aside
	class="fixed top-0 left-0 h-screen bg-base-200 border-r border-base-300 z-40 flex flex-col"
	style="
		width: {isMobile ? '280px' : (collapsed ? '64px' : '208px')};
		transform: {isMobile ? (mobileOpen ? 'translateX(0)' : 'translateX(-100%)') : 'translateX(0)'};
		transition: transform 0.22s ease, width 0.18s ease;
	"
>
	<!-- Brand header -->
	<div class="flex items-center gap-2 px-3 py-3 border-b border-base-300 min-h-[52px]">
		<div class="flex-1 flex items-center gap-2 overflow-hidden">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 shrink-0 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
				<path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
				<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4" />
			</svg>
			{#if !collapsed || isMobile}
				<span class="text-primary font-bold text-sm tracking-wide whitespace-nowrap">YGO Hub</span>
			{/if}
		</div>
		{#if isMobile}
			<button
				class="p-1 rounded-lg hover:bg-base-300 text-base-content/50 hover:text-base-content shrink-0"
				onclick={() => (mobileOpen = false)}
				aria-label="Cerrar menú"
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		{:else}
			<button
				class="p-1 rounded-lg hover:bg-base-300 text-base-content/50 hover:text-base-content shrink-0"
				style="transition: color 0.12s"
				onclick={() => (collapsed = !collapsed)}
				aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5"
					style="transform: rotate({collapsed ? '180deg' : '0deg'}); transition: transform 0.18s ease"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="2"
				>
					<path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
				</svg>
			</button>
		{/if}
	</div>

	<!-- Nav items -->
	<nav class="flex-1 py-3 space-y-0.5 px-2">
		{#each navItems as item}
			<a
				href={item.href}
				class="flex items-center gap-3 px-3 py-2.5 rounded-lg relative {isActive(item.href, $page.url.pathname)
					? 'bg-primary/20 text-primary border border-primary/30'
					: 'text-base-content/60 hover:bg-base-300 hover:text-base-content border border-transparent'}"
				style="transition: color 0.12s, background-color 0.12s"
				aria-current={isActive(item.href, $page.url.pathname) ? 'page' : undefined}
				title={(!isMobile && collapsed) ? item.label : undefined}
				onclick={handleNavClick}
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5 shrink-0"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="2"
				>
					<path stroke-linecap="round" stroke-linejoin="round" d={item.icon} />
				</svg>
				{#if !collapsed || isMobile}
					<span class="text-sm font-medium">{item.label}</span>
				{/if}
				{#if item.showBadge && invitationCountStore.count > 0}
					<span class="absolute top-1 {(!isMobile && collapsed) ? 'right-1' : 'right-2'} badge badge-primary badge-xs font-bold">
						{invitationCountStore.count > 9 ? '9+' : invitationCountStore.count}
					</span>
				{/if}
			</a>
		{/each}
	</nav>

	<!-- User footer -->
	<div class="border-t border-base-300 p-3">
		<div class="flex items-center gap-2">
			<div class="avatar placeholder shrink-0">
				{#if currentProfile?.photoURL}
					<div class="w-8 rounded-full overflow-hidden ring-1 ring-primary/50">
						<img src={currentProfile.photoURL} alt="Avatar" class="w-full h-full object-cover" />
					</div>
				{:else}
					<div class="bg-primary/20 text-primary rounded-full w-8 h-8 flex items-center justify-center">
						<span class="text-xs font-bold">{displayName.charAt(0).toUpperCase()}</span>
					</div>
				{/if}
			</div>
			{#if !collapsed || isMobile}
				<div class="flex-1 min-w-0">
					<p class="text-xs font-semibold truncate text-base-content">{displayName}</p>
					<p class="text-xs opacity-40 truncate">{authStore.user?.email}</p>
				</div>
			{/if}
		</div>
		<button
			class="flex items-center gap-3 w-full px-2 py-2 mt-2 rounded-lg text-sm text-error/60 hover:bg-error/10 hover:text-error"
			style="transition: color 0.12s, background-color 0.12s"
			onclick={() => logout()}
			title={(!isMobile && collapsed) ? 'Salir' : undefined}
		>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				class="h-4 w-4 shrink-0"
				fill="none"
				viewBox="0 0 24 24"
				stroke="currentColor"
				stroke-width="2"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
			</svg>
			{#if !collapsed || isMobile}
				<span>Salir</span>
			{/if}
		</button>
	</div>
</aside>
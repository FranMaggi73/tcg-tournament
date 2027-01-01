<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { authStore } from '$lib/stores/auth.svelte';
	import { userCache } from '$lib/stores/users.svelte';
	import { invitationCountStore, refreshInvitationCount, resetInvitationCount } from '$lib/stores/notifications.svelte';
	import { getUserProfile } from '$lib/services/user';
	import { plural } from '$lib/textos';
	import Avatar from './ui/Avatar.svelte';
	import Marca from './ui/Marca.svelte';

	const perfil = $derived(userCache.profiles[authStore.user?.uid ?? ''] ?? null);
	const nombre = $derived(perfil?.displayName || authStore.user?.displayName || 'Duelista');
	const enPerfil = $derived(page.url.pathname.startsWith('/profile'));
	const pendientes = $derived(invitationCountStore.count);

	onMount(async () => {
		// La barra se monta una vez por sesión.
		resetInvitationCount();
		if (authStore.user?.uid && !perfil) await getUserProfile(authStore.user.uid).catch(() => null);
		await refreshInvitationCount();
	});
</script>

<header class="sticky top-0 z-30 border-b border-base-300 bg-base-200">
	<nav class="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6" aria-label="Principal">
		<a href="/" class="titulo -ml-1 flex min-h-11 items-center gap-2 px-1 text-2xl" aria-current={page.url.pathname === '/' ? 'page' : undefined}>
			<Marca class="h-7 w-6" />YGO Hub<span class="sr-only">, tus torneos</span>
		</a>
		<a
			href="/profile"
			class="-mr-2 flex min-h-11 items-center gap-2 rounded-field px-2 hover:bg-base-300 {enPerfil ? 'bg-base-300' : ''}"
			aria-current={enPerfil ? 'page' : undefined}
			aria-label={pendientes > 0 ? `Perfil y amigos, ${plural(pendientes, 'pendiente', 'pendientes')}` : 'Perfil y amigos'}
		>
			<span class="hidden text-sm sm:inline">Perfil y amigos</span>
			<span class="relative">
				<Avatar {nombre} foto={perfil?.photoURL} class="size-8 text-lg" />
				{#if pendientes > 0}
					<span class="absolute -top-2 -right-2 min-w-5 rounded-full bg-primary px-1 text-center text-xs leading-5 font-bold text-primary-content">{pendientes > 9 ? '9+' : pendientes}</span>
				{/if}
			</span>
		</a>
	</nav>
</header>

<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { barra } from '$lib/barra.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { userCache } from '$lib/stores/users.svelte';
	import { invitationCountStore, refreshInvitationCount, resetInvitationCount } from '$lib/stores/notifications.svelte';
	import { getUserProfile } from '$lib/services/user';
	import { plural } from '$lib/textos';
	import Avatar from './ui/Avatar.svelte';
	import Marca from './ui/Marca.svelte';

	const perfil = $derived(userCache.profiles[authStore.user?.uid ?? ''] ?? null);
	const nombre = $derived(perfil?.displayName || authStore.user?.displayName || 'Duelista');
	const enPerfil = $derived(page.url.pathname === '/profile');
	const pendientes = $derived(invitationCountStore.count);

	onMount(async () => {
		// La barra se monta una vez por sesión.
		resetInvitationCount();
		if (authStore.user?.uid && !perfil) await getUserProfile(authStore.user.uid).catch(() => null);
		await refreshInvitationCount();
	});
</script>

<header class="sticky top-0 z-20 border-b border-base-300 bg-base-100">
	<div class="mx-auto flex h-12 max-w-pagina items-center gap-1 pr-2 pl-4 sm:px-6">
		<div class="flex min-w-0 flex-1 items-center">
			{#if barra.actual.titulo}{@render barra.actual.titulo()}
			{:else}<a href="/" class="-ml-1 flex h-11 items-center gap-2 rounded-field px-1 text-lg font-semibold" aria-label="YGO Hub, ir a los torneos"><Marca />YGO Hub</a>{/if}
		</div>
		{@render barra.actual.acciones?.()}
		<!-- La foto es la única entrada al perfil. -->
		<a href="/profile" class="relative flex size-11 shrink-0 items-center justify-center rounded-full sm:-mr-1.5" aria-current={enPerfil ? 'page' : undefined} title={nombre} aria-label="{nombre}, perfil y amigos{pendientes > 0 ? `, ${plural(pendientes, 'pendiente', 'pendientes')}` : ''}">
			<Avatar {nombre} foto={perfil?.photoURL} class="size-8 text-sm {enPerfil ? 'outline-2 outline-offset-2 outline-marca' : ''}" />
			{#if pendientes > 0}<span class="absolute top-0.5 -right-0.5 min-w-4.5 rounded-full bg-primary px-1 text-center text-xs leading-4.5 font-semibold text-primary-content outline-2 outline-base-100" aria-hidden="true">{pendientes > 9 ? '9+' : pendientes}</span>{/if}
		</a>
	</div>
</header>

<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { auth } from '$lib/services/firebase';
	import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
	import { codigoDeError } from '$lib/services/acciones';
	import { destinoSeguro } from '$lib/textos';
	import Marca from '$lib/components/ui/Marca.svelte';

	let errorMessage = $state('');
	let isLoading = $state(false);

	const destino = $derived(destinoSeguro(page.url.searchParams.get('volver')));
	const porInvitacion = $derived(destino.startsWith('/unirse/'));

	$effect(() => {
		if (!authStore.isLoading && authStore.user) goto(destino, { replaceState: true });
	});

	async function handleGoogleLogin() {
		isLoading = true;
		errorMessage = '';
		try {
			await signInWithPopup(auth, new GoogleAuthProvider());
		} catch (e) {
			const code = codigoDeError(e);
			if (code === 'auth/popup-blocked') errorMessage = 'El navegador bloqueó la ventana de Google. Permitila y probá de nuevo.';
			else if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(code)) errorMessage = 'No se pudo ingresar. Probá de nuevo.';
		} finally {
			isLoading = false;
		}
	}
</script>

<svelte:head><title>Ingresar · YGO Hub</title></svelte:head>

<div class="flex flex-1 flex-col">
	<div class="flex flex-1 flex-col items-center justify-end px-6 pt-16 pb-10 text-center">
		<Marca class="mb-6 h-20 w-18" />
		<h1 class="max-w-md text-5xl sm:text-6xl">{porInvitacion ? 'Te invitaron a un torneo' : 'Torneos entre amigos, sin planillas'}</h1>
		<p class="mt-4 max-w-sm text-lg text-tenue">
			{porInvitacion ? 'Ingresá y quedás a un toque de anotarte.' : 'La app arma las rondas y lleva la tabla. Cada uno ve en su celular contra quién juega.'}
		</p>
	</div>

	<!-- Tu lado de la mesa. -->
	<div class="lado-propio flex flex-1 flex-col items-center bg-primary px-6 pt-24 pb-12 text-primary-content">
		<div class="w-full max-w-sm">
			<button class="btn btn-lg w-full border-transparent bg-neutral text-neutral-content" onclick={handleGoogleLogin} disabled={isLoading || authStore.isLoading}>
				{#if isLoading}
					<span class="loading loading-spinner"></span>Conectando…
				{:else}
					<svg viewBox="0 0 48 48" class="size-5 shrink-0" aria-hidden="true">
						<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 4.25 2.01 10.52l7.8 6.06C11.93 12.38 17.56 9.5 24 9.5z" />
						<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
						<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
						<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 43.75 14.62 48 24 48z" />
					</svg>
					Ingresar con Google
				{/if}
			</button>
			<p class="mt-4 text-center text-sm" role="alert">{errorMessage}</p>
			{#if !errorMessage}<p class="text-center text-sm">No hace falta crear otra cuenta ni otra contraseña.</p>{/if}
		</div>
	</div>
</div>

<style>
	.lado-propio {
		clip-path: polygon(0 4rem, 100% 0, 100% 100%, 0 100%);
	}
</style>

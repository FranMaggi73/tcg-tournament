<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import { goto } from '$app/navigation';
	import { auth } from '$lib/services/firebase';
	import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';

	let errorMessage = $state('');
	let isLoading = $state(false);

	$effect(() => {
		if (!authStore.isLoading && authStore.user) {
			goto('/tournaments/manage');
		}
	});

	async function handleGoogleLogin() {
		isLoading = true;
		errorMessage = '';
		try {
			const provider = new GoogleAuthProvider();
			await signInWithPopup(auth, provider);
		} catch (e: any) {
			if (e.code !== 'auth/popup-closed-by-user') {
				errorMessage = 'No se pudo iniciar sesión. Intentá de nuevo.';
			}
		} finally {
			isLoading = false;
		}
	}
</script>

<div class="min-h-screen bg-base-100 flex flex-col">

	<!-- Nav -->
	<nav class="flex items-center justify-between px-5 py-3 border-b border-base-300">
		<div class="flex items-center gap-2 hover:opacity-80 transition-opacity">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
				<path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
				<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4" />
			</svg>
			<span class="font-black tracking-widest text-primary">YGO HUB</span>
		</div>
	</nav>

	<!-- Login card -->
	<div class="flex-1 flex flex-col items-center justify-center px-5 py-12">
		<div class="w-full max-w-sm">

			<!-- Header -->
			<div class="text-center mb-8">
				<div class="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center mx-auto mb-4">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-7 w-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
						<path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
						<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4" />
					</svg>
				</div>
				<h1 class="text-2xl font-black text-base-content">Ingresar</h1>
				<p class="text-sm text-base-content/50 mt-1">Usamos Google para autenticarte de forma segura.</p>
			</div>

			<!-- Card -->
			<div class="bg-base-200 border border-base-300 rounded-2xl p-6 space-y-4">
				{#if errorMessage}
					<div class="flex items-center gap-2 px-3 py-2.5 bg-error/10 border border-error/20 rounded-lg text-sm text-error">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
							<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
						</svg>
						<span>{errorMessage}</span>
					</div>
				{/if}

				<button
					class="btn btn-outline w-full h-12 flex items-center gap-3 border-base-300 hover:border-primary hover:bg-primary/5 transition-colors"
					onclick={handleGoogleLogin}
					disabled={isLoading}
				>
					{#if isLoading}
						<span class="loading loading-spinner loading-sm text-primary"></span>
						<span class="text-base-content/60">Conectando...</span>
					{:else}
						<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" class="w-5 h-5 shrink-0">
							<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 4.25 2.01 10.52l7.8 6.06C11.93 12.38 17.56 9.5 24 9.5z"/>
							<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
							<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
							<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 43.75 14.62 48 24 48z"/>
						</svg>
						<span class="font-medium">Continuar con Google</span>
					{/if}
				</button>

				<p class="text-xs text-center text-base-content/35 leading-relaxed px-2">
					Al ingresar aceptás usar la app de forma responsable dentro de la comunidad.
				</p>
			</div>

		</div>
	</div>

	<!-- Footer -->
	<footer class="border-t border-base-300 px-5 py-4 text-center text-xs text-base-content/25">
		Hecho con ♦ para la comunidad duelista
	</footer>

</div>
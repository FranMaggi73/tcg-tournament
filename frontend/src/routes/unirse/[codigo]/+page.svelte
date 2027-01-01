<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { avisar, mensajeDe } from '$lib/avisos.svelte';
	import { miNombre } from '$lib/services/anotarse';
	import { InscripcionCerrada, tournamentApi, type FoundTournament } from '$lib/services/tournament_api';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { descartarInvitacion } from '$lib/stores/notifications.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	let encontrado = $state<FoundTournament | null>(null);
	let nombre = $state('');
	let error = $state('');
	let anotando = $state(false);

	const ver = (id: string) => goto(`/tournaments/${id}`, { replaceState: true });

	async function buscar() {
		error = '';
		try {
			const [t, yo] = await Promise.all([tournamentApi.findByCode(page.params.codigo ?? ''), miNombre()]);
			if (t.alreadyIn) return ver(t.tournamentId);
			nombre = yo;
			encontrado = t;
		} catch (e) {
			error = mensajeDe(e);
		}
	}
	onMount(buscar);

	async function anotarme() {
		if (!encontrado || anotando) return;
		anotando = true;
		error = '';
		try {
			await tournamentApi.enroll(encontrado, nombre);
			olvidarMisTorneos();
			descartarInvitacion(encontrado.tournamentId);
			avisar('Listo, ya estás en el torneo.');
			await ver(encontrado.tournamentId);
		} catch (e) {
			// Cerró mientras la pantalla estaba abierta: se ofrece seguirlo.
			if (e instanceof InscripcionCerrada) encontrado = e.torneo;
			else error = mensajeDe(e);
		} finally {
			anotando = false;
		}
	}
</script>

<svelte:head><title>Anotarme · YGO Hub</title></svelte:head>

<div class="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16">
	{#if encontrado?.open}
		<div class="grid gap-4">
			<h1 class="text-2xl text-balance wrap-anywhere">Te invitaron a {encontrado.name}</h1>
			<button class="btn btn-primary btn-lg w-full text-base" onclick={anotarme} disabled={anotando}>
				{#if anotando}<span class="loading loading-spinner"></span>{/if}
				Anotarme
			</button>
			<p class="text-tenue">Vas a figurar como <strong class="font-semibold text-base-content">{nombre}</strong>.</p>
			{#if error}<p class="text-error" role="alert">{error}</p>{/if}
		</div>
	{:else if encontrado}
		<Vacio principal titulo="La inscripción ya cerró">
			<p>{encontrado.name} {encontrado.ended ? 'ya terminó. Podés ver cómo salió.' : 'ya empezó. Podés seguirlo igual.'}</p>
			<button class="btn btn-primary" onclick={() => encontrado && ver(encontrado.tournamentId)}>Ver el torneo</button>
		</Vacio>
	{:else if error}
		<Vacio principal titulo="No se pudo abrir la invitación">
			<p role="alert">{error}</p>
			<div class="flex gap-2"><button class="btn btn-primary" onclick={buscar}>Probar de nuevo</button><a class="btn btn-ghost" href="/">Ir a mis torneos</a></div>
		</Vacio>
	{:else}
		<Cargando texto="Buscando el torneo…" />
	{/if}
</div>

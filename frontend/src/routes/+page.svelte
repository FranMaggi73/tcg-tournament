<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { avisar, avisarError, mensajeDe } from '$lib/avisos.svelte';
	import { miNombre } from '$lib/services/anotarse';
	import { notificationService } from '$lib/services/notifications';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { cargarMisTorneos, misTorneos, olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { descartarInvitacion, invitationCountStore, refreshInvitationCount } from '$lib/stores/notifications.svelte';
	import { leerCodigo, plural } from '$lib/textos';
	import type { Notification } from '$lib/types/firebase';
	import CreateTournamentModal from '$lib/components/tournaments/CreateTournamentModal.svelte';
	import FilaTorneo from '$lib/components/tournaments/FilaTorneo.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	let creando = $state(false);
	let codigo = $state('');
	let anotando = $state(false);
	let errorCodigo = $state('');
	let respondiendo = $state('');
	let verTodos = $state(false);

	onMount(cargarMisTorneos);

	// Se dibuja todo junto, así nada se corre justo cuando alguien va a tocar un botón.
	let listo = $state(false);
	$effect(() => {
		if ((misTorneos.lista || misTorneos.fallo) && !invitationCountStore.isLoading) listo = true;
	});

	const TERMINADOS_A_LA_VISTA = 4;
	const conEstado = (status: string) => (misTorneos.lista ?? []).filter((m) => m.tournament.status === status);
	const enJuego = $derived(conEstado('playing'));
	const abiertos = $derived(conEstado('registration'));
	// Del más nuevo al más viejo.
	const fecha = (d: unknown) => (d as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;
	const terminados = $derived(conEstado('completed').sort((a, b) => fecha(b.tournament.date) - fecha(a.tournament.date)));
	const invitaciones = $derived(invitationCountStore.invites);

	async function anotarme() {
		if (!codigo.trim() || anotando) return;
		anotando = true;
		errorCodigo = '';
		try {
			const t = await tournamentApi.findByCode(leerCodigo(codigo));
			if (t.open && !t.alreadyIn) {
				await tournamentApi.enroll(t, await miNombre());
				olvidarMisTorneos();
				descartarInvitacion(t.tournamentId);
				avisar('Listo, ya estás en el torneo.');
			} else {
				avisar(t.alreadyIn ? 'Ya estabas en este torneo.' : 'La inscripción ya cerró, pero podés seguirlo.');
			}
			await goto(`/tournaments/${t.tournamentId}`);
		} catch (e) {
			errorCodigo = mensajeDe(e);
		} finally {
			anotando = false;
		}
	}

	async function responder(invitacion: Notification, acepta: boolean) {
		if (respondiendo) return;
		respondiendo = invitacion.id;
		try {
			if (acepta) await notificationService.acceptInvite(invitacion, await miNombre());
			else await notificationService.rejectInvite(invitacion.id);
			await refreshInvitationCount({
				notifications: invitaciones.filter((n) => n.id !== invitacion.id),
				pendingRequestsCount: invitationCountStore.requests
			});
			if (acepta) {
				olvidarMisTorneos();
				avisar('Listo, ya estás en el torneo.');
				await goto(`/tournaments/${invitacion.tournamentId}`);
			}
		} catch (e) {
			avisarError(e);
		} finally {
			respondiendo = '';
		}
	}
</script>

<svelte:head><title>Torneos · YGO Hub</title></svelte:head>

{#if !listo}<Cargando texto="Buscando tus torneos…" />{/if}
<div class="pagina grid items-start gap-8 lg:grid-cols-[1fr_20rem] lg:grid-rows-[auto_1fr] {listo ? '' : 'hidden'}">
	<h1 class="sr-only">Tus torneos</h1>

	<!-- Primero lo urgente: invitaciones y torneos en curso. -->
	<div class="grid min-w-0 gap-8 empty:hidden">
		{#if invitaciones.length > 0 || invitationCountStore.requests > 0}
			<section class="grid gap-2" aria-labelledby="t-invitaciones">
				<h2 id="t-invitaciones" class="text-xl text-tenue">Te invitaron</h2>
				{#each invitaciones as n (n.id)}
					<div class="papeleta flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
						<p class="titulo min-w-40 flex-1 text-xl">{n.tournamentName}</p>
						<div class="flex gap-2">
							<button class="btn btn-ghost" disabled={!!respondiendo} onclick={() => responder(n, false)}>No voy</button>
							<button class="btn btn-primary" disabled={!!respondiendo} onclick={() => responder(n, true)}>
								{#if respondiendo === n.id}<span class="loading loading-spinner loading-sm"></span>{/if}
								Anotarme
							</button>
						</div>
					</div>
				{/each}
				{#if invitationCountStore.requests > 0}
					<a href="/profile" class="papeleta flex min-h-12 items-center justify-between gap-3 px-4 py-2 hover:border-contorno">
						{plural(invitationCountStore.requests, 'solicitud de amistad', 'solicitudes de amistad')} por responder
						<Icono nombre="adelante" class="size-5 text-tenue" />
					</a>
				{/if}
			</section>
		{/if}

		{#if enJuego.length > 0}
			<section>
				<h2 class="mb-2 text-xl text-tenue">En juego</h2>
				<ul class="grid gap-2">
					{#each enJuego as entrada (entrada.tournament.id)}<FilaTorneo {entrada} />{/each}
				</ul>
			</section>
		{/if}
	</div>

	<section class="papeleta grid gap-3 p-4 lg:col-start-2 lg:row-start-1 lg:row-span-2" aria-label="Sumarme o crear un torneo">
		<label class="titulo text-xl" for="codigo">¿Te pasaron un código?</label>
		<div class="flex gap-2">
			<input
				id="codigo"
				type="text"
				class="input min-w-0 flex-1 border-contorno font-mono"
				placeholder="Código o link"
				autocapitalize="none"
				autocomplete="off"
				spellcheck="false"
				enterkeyhint="go"
				bind:value={codigo}
				aria-invalid={!!errorCodigo}
				aria-describedby={errorCodigo ? 'codigo-error' : undefined}
				onkeydown={(e) => e.key === 'Enter' && anotarme()}
			/>
			<button class="btn btn-secondary" disabled={!codigo.trim() || anotando} onclick={anotarme}>
				{#if anotando}<span class="loading loading-spinner loading-sm"></span>{/if}
				Anotarme
			</button>
		</div>
		{#if errorCodigo}<p id="codigo-error" class="text-sm text-error" role="alert">{errorCodigo}</p>{/if}
		<button class="btn btn-primary" onclick={() => (creando = true)}><Icono nombre="mas" />Crear torneo</button>
	</section>

	<div class="grid min-w-0 gap-8">
		{#if misTorneos.fallo && !misTorneos.lista}
			<Vacio titulo="No se pudieron leer tus torneos">
				<p>Revisá internet y probá de nuevo.</p>
				<button class="btn btn-primary" onclick={cargarMisTorneos}>Probar de nuevo</button>
			</Vacio>
		{:else if misTorneos.lista?.length === 0}
			<Vacio titulo="Todavía no jugaste ningún torneo">
				<p>Anotate con el código que te pasaron, o creá uno y mandá el link al grupo.</p>
			</Vacio>
		{:else}
			{#if abiertos.length > 0}
				<section>
					<h2 class="mb-2 text-xl text-tenue">Inscripción abierta</h2>
					<ul class="grid gap-2">
						{#each abiertos as entrada (entrada.tournament.id)}<FilaTorneo {entrada} codigo={entrada.isJudge ? misTorneos.codigos[entrada.tournament.id] : ''} />{/each}
					</ul>
				</section>
			{/if}
			{#if terminados.length > 0}
				<section>
					<h2 class="mb-2 text-xl text-tenue">Terminados</h2>
					<ul class="grid gap-2">
						{#each verTodos ? terminados : terminados.slice(0, TERMINADOS_A_LA_VISTA) as entrada (entrada.tournament.id)}
							<FilaTorneo {entrada} />
						{/each}
					</ul>
					{#if !verTodos && terminados.length > TERMINADOS_A_LA_VISTA}
						<button class="btn btn-ghost mt-2 w-full" onclick={() => (verTodos = true)}>Ver los {terminados.length}</button>
					{/if}
				</section>
			{/if}
		{/if}
	</div>
</div>

{#if creando}<CreateTournamentModal onClose={() => (creando = false)} />{/if}

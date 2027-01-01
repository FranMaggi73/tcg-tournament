<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ponerEnBarra } from '$lib/barra.svelte';
	import { avisar, avisarError, mensajeDe } from '$lib/avisos.svelte';
	import { miNombre } from '$lib/services/anotarse';
	import { notificationService } from '$lib/services/notifications';
	import { tournamentApi } from '$lib/services/tournament_api';
	import type { MyTournament } from '$lib/services/tournament';
	import { cargarMisTorneos, misTorneos, olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { cargarMisLigas, misLigas } from '$lib/stores/misLigas.svelte';
	import { descartarInvitacion, invitationCountStore, refreshInvitationCount } from '$lib/stores/notifications.svelte';
	import { leerCodigo, plural } from '$lib/textos';
	import type { Notification } from '$lib/types/firebase';
	import CrearLiga from '$lib/components/leagues/CrearLiga.svelte';
	import FilaLiga from '$lib/components/leagues/FilaLiga.svelte';
	import CreateTournamentModal from '$lib/components/tournaments/CreateTournamentModal.svelte';
	import FilaTorneo from '$lib/components/tournaments/FilaTorneo.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	let creando = $state(false);
	let creandoLiga = $state(false);
	let codigo = $state('');
	let anotando = $state(false);
	let errorCodigo = $state('');
	let respondiendo = $state('');
	let verTodos = $state(false);

	onMount(async () => {
		await cargarMisTorneos();
		await cargarMisLigas();
	});
	ponerEnBarra({ acciones: crear });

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
	// Las abiertas primero.
	const ligas = $derived([...(misLigas.lista ?? [])].sort((a, b) => b.status.localeCompare(a.status) || fecha(b.createdAt) - fecha(a.createdAt)));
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

{#snippet crear()}<button class="btn btn-ghost btn-sm toque px-2 text-marca" onclick={() => (creando = true)}><Icono nombre="mas" class="size-4" />Crear</button>{/snippet}

<!-- Cada renglón dice en qué está su torneo: los títulos de grupo quedan para quien usa lector de pantalla. -->
{#snippet grupo(titulo: string, filas: MyTournament[])}
	<section>
		<h2 class="sr-only">{titulo}</h2>
		<ul>
			{#each filas as entrada (entrada.tournament.id)}<FilaTorneo {entrada} codigo={entrada.isJudge && entrada.tournament.status === 'registration' ? misTorneos.codigos[entrada.tournament.id] : ''} />{/each}
		</ul>
	</section>
{/snippet}

{#snippet anotarse()}
	<!-- El botón aparece recién cuando hay algo escrito. -->
	<form class="relative" onsubmit={(e) => (e.preventDefault(), anotarme())}>
		<input
			type="text"
			class="campo pr-24"
			placeholder="Anotate con un código o link"
			aria-label="Código o link para anotarte"
			autocapitalize="none"
			autocomplete="off"
			spellcheck="false"
			enterkeyhint="go"
			bind:value={codigo}
			aria-invalid={!!errorCodigo}
			aria-describedby={errorCodigo ? 'codigo-error' : undefined}
		/>
		{#if codigo.trim()}
			<button class="btn btn-primary btn-sm toque absolute top-1 right-1" disabled={anotando}>
				{#if anotando}<span class="loading loading-spinner loading-xs"></span>{/if}Anotarme
			</button>
		{/if}
		{#if errorCodigo}<p id="codigo-error" class="pt-1 text-sm text-error" role="alert">{errorCodigo}</p>{/if}
	</form>
{/snippet}

{#snippet invitados()}
	{#if invitaciones.length > 0 || invitationCountStore.requests > 0}
		<section aria-labelledby="t-invitaciones">
			<h2 id="t-invitaciones" class="sr-only">Te invitaron</h2>
			<ul>
				{#each invitaciones as n (n.id)}
					<li class="flex min-h-11 items-center gap-1">
						<span class="min-w-0 flex-1 truncate" title={n.tournamentName}>Te invitaron a <span class="font-medium">{n.tournamentName}</span></span>
						<button class="boton-icono" aria-label="No voy a {n.tournamentName}" title="No voy" disabled={!!respondiendo} onclick={() => responder(n, false)}><Icono nombre="cerrar" class="size-4" /></button>
						<button class="btn btn-suave btn-sm toque" disabled={!!respondiendo} onclick={() => responder(n, true)}>
							{#if respondiendo === n.id}<span class="loading loading-spinner loading-xs"></span>{/if}Anotarme
						</button>
					</li>
				{/each}
				{#if invitationCountStore.requests > 0}
					<li><a href="/profile" class="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-field px-2 hover:bg-base-200 active:bg-base-300">{plural(invitationCountStore.requests, 'solicitud de amistad', 'solicitudes de amistad')}<Icono nombre="adelante" class="size-4 text-contorno" /></a></li>
				{/if}
			</ul>
		</section>
	{/if}
{/snippet}

{#if !listo}<Cargando texto="Buscando tus torneos…" />{/if}
<!-- Lo que se está jugando manda. En la computadora va a la izquierda y todo lo demás, al costado. -->
<div class="pagina {listo ? '' : 'hidden'}">
	<h1 class="sr-only">Torneos</h1>
	<div class="grid grid-cols-1 items-start gap-x-10 lg:gap-x-16 gap-y-2 {enJuego.length > 0 ? 'md:grid-cols-[minmax(0,1fr)_22rem]' : 'max-w-2xl'}">
		{#if enJuego.length > 0}{@render grupo('En juego', enJuego)}{/if}
		<div class="grid grid-cols-1 gap-2">
			{@render anotarse()}
			{@render invitados()}
			{#if misTorneos.fallo && !misTorneos.lista}
				<Vacio titulo="No se pudieron leer tus torneos">
					<p>Revisá internet y probá de nuevo.</p>
					<button class="btn btn-primary btn-sm toque" onclick={cargarMisTorneos}>Probar de nuevo</button>
				</Vacio>
			{:else if misTorneos.lista?.length === 0}
				<Vacio titulo="Todavía no jugaste ningún torneo"><p>Anotate con un código o creá uno.</p></Vacio>
			{:else}
				{#if abiertos.length > 0}{@render grupo('Inscripción abierta', abiertos)}{/if}
				{#if terminados.length > 0}
					{@render grupo('Terminados', verTodos ? terminados : terminados.slice(0, TERMINADOS_A_LA_VISTA))}
					{#if !verTodos && terminados.length > TERMINADOS_A_LA_VISTA}
						<button class="btn btn-ghost btn-sm toque -mt-2 justify-self-start font-normal text-tenue" onclick={() => (verTodos = true)}>Ver los {terminados.length} terminados</button>
					{/if}
				{/if}
			{/if}
			{#if misLigas.lista}
				<section aria-labelledby="t-ligas">
					<div class="flex min-h-11 items-center justify-between">
						<h2 id="t-ligas" class="text-base">Ligas</h2>
						<button class="btn btn-ghost btn-sm toque -mr-2 px-2 text-marca" onclick={() => (creandoLiga = true)}>Crear liga</button>
					</div>
					{#if misLigas.guardada}<p class="text-sm text-warning" role="status">Sin conexión: es lo último que se guardó en este dispositivo.</p>{/if}
					{#if ligas.length > 0}<ul>
							{#each ligas as liga (liga.id)}
								<!-- Si una falla, las demás se ven igual. -->
								<svelte:boundary onerror={(e) => console.error('Error al mostrar una liga:', e)}>
									<FilaLiga {liga} uid={misLigas.uid} porSumar={misLigas.porSumar[liga.id]} />
									{#snippet failed()}<li class="flex min-h-11 items-center text-tenue">No se pudo mostrar una liga</li>{/snippet}
								</svelte:boundary>
							{/each}
						</ul>
					{:else}<p class="text-sm text-tenue">Juntá varios torneos en una tabla que suma puntos por puesto.</p>{/if}
				</section>
			{/if}
		</div>
	</div>
</div>

{#if creandoLiga}<CrearLiga onClose={() => (creandoLiga = false)} />{/if}
{#if creando}<CreateTournamentModal onClose={() => (creando = false)} />{/if}

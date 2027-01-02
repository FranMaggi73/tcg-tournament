<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/state';
	import { escritorio } from '$lib/ancho.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getTournamentRole } from '$lib/services/roles';
	import { RelojRonda } from '$lib/stores/relojRonda.svelte';
	import { enMesas, TorneoEnVivo } from '$lib/stores/torneoEnVivo.svelte';
	import { mantenerTabla } from '$lib/stores/tablaAlDia.svelte';
	import AvisoTiempo from '$lib/components/tournaments/AvisoTiempo.svelte';
	import Cruce from '$lib/components/tournaments/Cruce.svelte';
	import EncabezadoTorneo from '$lib/components/tournaments/EncabezadoTorneo.svelte';
	import ListaPartidas from '$lib/components/tournaments/ListaPartidas.svelte';
	import RelojBarra from '$lib/components/tournaments/RelojBarra.svelte';
	import StandingsTable from '$lib/components/tournaments/StandingsTable.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Pestanas from '$lib/components/ui/Pestanas.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	const vivo = new TorneoEnVivo(page.params.id as string);
	const reloj = new RelojRonda(vivo);
	mantenerTabla(vivo, () => !!esJuez);
	onMount(() => vivo.abrir());
	onDestroy(() => vivo.cerrar());

	const torneo = $derived(vivo.torneo);
	const jugadores = $derived(vivo.jugadores ?? []);
	const yo = $derived(jugadores.find((p) => p.uid && p.uid === authStore.user?.uid));
	const mesas = $derived(vivo.partidas && enMesas(vivo.partidas));
	const miMesa = $derived(mesas?.find(({ partida: m }) => yo && (m.player1Id === yo.id || m.player2Id === yo.id)));
	const primeros = $derived(jugadores.filter((p) => p.rank === 1));
	const esJuez = $derived(torneo && getTournamentRole(authStore.user?.uid ?? null, torneo) === 'judge');

	const tituloRonda = $derived(torneo?.status === 'completed' ? 'Última ronda' : `Ronda ${torneo?.currentRound}`);
	let elegida = $state('');
	const pestana = $derived(elegida || (torneo?.status === 'completed' ? 'tabla' : 'ronda'));
</script>

<svelte:head><title>{torneo?.name ?? 'Torneo'} · YGO Hub</title></svelte:head>

<div class="pagina">
	{#if vivo.estado === 'no-existe'}
		<Vacio principal titulo="Este torneo no existe"><p>Puede que lo hayan eliminado o que el link esté mal escrito.</p><a href="/" class="btn btn-primary">Ir a mis torneos</a></Vacio>
	{:else if vivo.estado === 'error'}
		<Vacio principal titulo="No se pudo leer el torneo"><p>Revisá internet y probá de nuevo.</p><button class="btn btn-primary" onclick={() => vivo.abrir()}>Probar de nuevo</button></Vacio>
	{:else if !torneo || !vivo.jugadores}
		<Cargando enVivo texto="Abriendo el torneo…" />
	{:else}
		<EncabezadoTorneo {torneo} jugadores={jugadores.length} justo={!!(reloj.reloj && esJuez)}>
			{#snippet acciones()}<RelojBarra ronda={reloj} />{#if esJuez}<a href="/tournaments/{torneo.id}/manage" class="btn btn-ghost btn-sm toque px-2 text-marca">Administrar</a>{/if}{/snippet}
		</EncabezadoTorneo>
		<AvisoTiempo ronda={reloj} partidas={vivo.partidas} />

		{#if yo}
			<Cruce {torneo} {yo} {jugadores} partida={vivo.partidas && miMesa?.partida} mesa={miMesa?.mesa ?? null} porTiempo={reloj.terminado} cerradas={vivo.cerradas} esJuez={!!esJuez} corto={(id: string) => vivo.corto(id)} />
		{:else if torneo.status === 'completed' && primeros.length > 0}
			<p class="mt-1.5 mb-2 text-2xl leading-7.5 font-semibold sm:mb-5 sm:text-3xl">{primeros.length === 1 ? 'Ganó' : 'Ganaron'} {primeros.map((p) => p.name).join(' y ')}</p>
		{/if}

		{#if torneo.status === 'registration'}
			{#if !yo && !esJuez}<p class="mb-2 text-tenue">Para anotarte, pedile al juez el link o el código.</p>{/if}
			{#if jugadores.length > 0}
				<ul class="sm:columns-2" aria-label="Anotados">
					{#each [...jugadores].sort((a, b) => a.name.localeCompare(b.name)) as p (p.id)}
						<li class="flex min-h-9 break-inside-avoid items-center py-1 {p.id === yo?.id ? 'font-semibold' : ''}">{p.name}</li>
					{/each}
				</ul>
			{:else}
				<p class="text-tenue">Todavía no se anotó nadie.</p>
			{/if}
		{:else if torneo.currentRound === 0}
			<Vacio titulo="El juez está armando la ronda 1"><p>Aparece acá apenas esté. No hace falta recargar.</p></Vacio>
		{:else if escritorio.current}
			<div class="grid grid-cols-[5fr_6fr] items-start gap-12">
				<section><h2 class="flex h-8 items-center">{tituloRonda}</h2>{@render ronda()}</section>
				<section><h2 class="sr-only">Tabla</h2>{@render tabla()}</section>
			</div>
		{:else}
			<Pestanas nombre="Ronda o tabla" opciones={[{ id: 'ronda', texto: tituloRonda }, { id: 'tabla', texto: 'Tabla' }]} bind:elegida={() => pestana, (v) => (elegida = v)} />
			<div id="panel-{pestana}" role="tabpanel" aria-labelledby="pestana-{pestana}" class="pt-2">
				{#if pestana === 'tabla'}{@render tabla()}{:else}{@render ronda()}{/if}
			</div>
		{/if}
	{/if}
</div>

{#snippet ronda()}
	{#if vivo.partidas}
		<ListaPartidas partidas={vivo.partidas} nombre={(id: string) => vivo.nombre(id)} corto={(id: string) => vivo.corto(id)} yo={yo?.id} porTiempo={reloj.terminado} />
	{:else}
		<Cargando enVivo texto="Buscando las partidas…" />
	{/if}
{/snippet}

{#snippet tabla()}
	{#if torneo}<StandingsTable tournamentId={torneo.id} players={jugadores} rondas={torneo.totalRounds} cerradas={vivo.cerradas} yo={yo?.id} liga={yo || esJuez ? torneo.leagueId : ''} note={vivo.tablaAlDia === false ? 'Falta sumar resultados de esta ronda' : torneo.status === 'playing' ? 'Cambia al terminar la ronda' : ''} />{/if}
{/snippet}

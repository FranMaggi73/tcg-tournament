<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/state';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getTournamentRole } from '$lib/services/roles';
	import { enMesas, TorneoEnVivo } from '$lib/stores/torneoEnVivo.svelte';
	import Cruce from '$lib/components/tournaments/Cruce.svelte';
	import EncabezadoTorneo from '$lib/components/tournaments/EncabezadoTorneo.svelte';
	import ListaPartidas from '$lib/components/tournaments/ListaPartidas.svelte';
	import StandingsTable from '$lib/components/tournaments/StandingsTable.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Pestanas from '$lib/components/ui/Pestanas.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	const vivo = new TorneoEnVivo(page.params.id as string);
	onMount(() => vivo.abrir());
	onDestroy(() => vivo.cerrar());

	const torneo = $derived(vivo.torneo);
	const jugadores = $derived(vivo.jugadores ?? []);
	const yo = $derived(jugadores.find((p) => p.uid && p.uid === authStore.user?.uid));
	const mesas = $derived(vivo.partidas && enMesas(vivo.partidas));
	const miMesa = $derived(mesas?.find(({ partida: m }) => yo && (m.player1Id === yo.id || m.player2Id === yo.id)));
	const primeros = $derived(jugadores.filter((p) => p.rank === 1));
	const esJuez = $derived(torneo && getTournamentRole(authStore.user?.uid ?? null, torneo) === 'judge');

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
		<EncabezadoTorneo {torneo} jugadores={jugadores.length}>
			{#if esJuez}<a href="/tournaments/{torneo.id}/manage" class="btn btn-ghost -mr-2 px-2 font-normal">Administrar</a>{/if}
		</EncabezadoTorneo>

		<div class={yo ? 'lg:grid lg:grid-cols-[22rem_1fr] lg:items-start lg:gap-8' : ''}>
			{#if yo}
				<Cruce {torneo} {yo} {jugadores} partida={vivo.partidas && miMesa?.partida} mesa={miMesa?.mesa ?? null} />
			{:else if torneo.status === 'completed' && primeros.length > 0}
				<p class="titulo mb-6 border-l-6 border-primary pl-4 text-3xl">{primeros.length === 1 ? 'Ganó' : 'Ganaron'} {primeros.map((p) => p.name).join(' y ')}</p>
			{/if}

			<div class="min-w-0">
				{#if torneo.status === 'registration'}
					{#if !yo && !esJuez}<p class="papeleta mb-6 p-4">Para anotarte, pedile al juez el link o el código.</p>{/if}
					<h2 class="mb-2 text-xl text-tenue">Anotados</h2>
					{#if jugadores.length > 0}
						<ul class="papeleta divide-y divide-base-300">
							{#each [...jugadores].sort((a, b) => a.name.localeCompare(b.name)) as p (p.id)}
								<li class="flex min-h-13 items-center gap-3 px-3 py-2"><Avatar nombre={p.name} class="size-8 text-base" /><span class="titulo text-lg">{p.name}</span></li>
							{/each}
						</ul>
					{:else}
						<p class="text-tenue">Todavía no se anotó nadie.</p>
					{/if}
				{:else if torneo.currentRound === 0}
					<Vacio titulo="El juez está armando la ronda 1"><p>Aparece acá apenas esté. No hace falta recargar.</p></Vacio>
				{:else}
					<Pestanas
						nombre="Ronda o tabla"
						opciones={[{ id: 'ronda', texto: torneo.status === 'completed' ? 'Última ronda' : `Ronda ${torneo.currentRound}` }, { id: 'tabla', texto: 'Tabla' }]}
						bind:elegida={() => pestana, (v) => (elegida = v)}
					/>
					<div id="panel-{pestana}" role="tabpanel" aria-labelledby="pestana-{pestana}" class="pt-4">
						{#if pestana === 'tabla'}
							<StandingsTable
								tournamentId={torneo.id}
								players={jugadores}
								yo={yo?.id}
								note={torneo.status === 'playing' ? 'Se actualiza cuando termina cada ronda.' : ''}
							/>
						{:else if vivo.partidas}
							<ListaPartidas partidas={vivo.partidas} nombre={(id: string) => vivo.nombre(id)} yo={yo?.id} />
						{:else}
							<Cargando enVivo texto="Buscando las partidas…" />
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { escritorio } from '$lib/ancho.svelte';
	import { avisar, avisarError, confirmar } from '$lib/avisos.svelte';
	import { ponerEnBarra } from '$lib/barra.svelte';
	import { tablaLiga } from '$lib/liga/tabla';
	import { desactualizado, leagueApi, seguirTorneos, subscribeToLeague } from '$lib/services/league';
	import { authStore } from '$lib/stores/auth.svelte';
	import { actualizarLigaEnLista, olvidarMisLigas, quitarLigaDeLista } from '$lib/stores/misLigas.svelte';
	import { faltaSumar, plural } from '$lib/textos';
	import type { League, Tournament } from '$lib/types/firebase';
	import AjustesLiga from '$lib/components/leagues/AjustesLiga.svelte';
	import TablaLiga from '$lib/components/leagues/TablaLiga.svelte';
	import TorneosLiga from '$lib/components/leagues/TorneosLiga.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Pestanas from '$lib/components/ui/Pestanas.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	const id = page.params.id as string;
	let liga = $state.raw<League | null>(null);
	let estado = $state<'cargando' | 'listo' | 'no-esta' | 'error'>('cargando');
	/** Los que figuran sin terminar, como están ahora. `null` es que ya no existe. */
	let vistos = $state.raw<Record<string, { torneo: Tournament | null; confirmado: boolean }>>({});
	/** Ya se intentó poner al día lo que hizo una app anterior. */
	let revisado = $state(false);
	/** Lo que se ve lo confirmó el servidor. */
	let confirmada = $state(false);
	let sinSenal = $state(false);
	let ocupado = $state(false);
	let elegida = $state('');

	const yo = $derived(authStore.user?.uid ?? '');
	const organiza = $derived(!!liga && liga.createdBy === yo);
	const torneos = $derived(Object.values(liga?.tournaments ?? {}));
	const jugados = $derived(torneos.filter((t) => t.done).length);
	const enCurso = $derived(Object.fromEntries(Object.entries(vistos).flatMap(([t, v]) => (v.torneo ? [[t, v.torneo]] : []))) as Record<string, Tournament>);
	const porSumar = $derived(Object.entries(liga?.tournaments ?? {}).filter(([t, e]) => !e.done && enCurso[t]?.status === 'completed').length);
	const ganadores = $derived(liga?.status === 'closed' ? tablaLiga(liga).filter((f) => f.posicion === 1).map((f) => f.nombre) : []);

	const pestanas = $derived([
		...(escritorio.current ? [{ id: 'tabla', texto: 'Tabla y torneos' }] : [{ id: 'tabla', texto: 'Tabla' }, { id: 'torneos', texto: 'Torneos' }]),
		...(organiza ? [{ id: 'ajustes', texto: 'Ajustes' }] : [])
	]);
	const pestana = $derived(pestanas.some((p) => p.id === elegida) ? elegida : 'tabla');

	const seguidos = seguirTorneos((t, torneo, confirmado) => (vistos = { ...vistos, [t]: { torneo, confirmado } }));
	let primera = true;
	let cortar = () => {};
	function abrir() {
		cortar();
		estado = 'cargando';
		cortar = subscribeToLeague(
			id,
			(l, delServidor) => {
				liga = l;
				confirmada = delServidor;
				estado = l ? 'listo' : 'no-esta';
				if (!l) return quitarLigaDeLista(id);
				// Una liga recién creada abre donde se le suman torneos.
				if (primera && Object.keys(l.tournaments).length === 0) elegida = 'torneos';
				primera = false;
				seguidos.seguir(Object.keys(l.tournaments).filter((t) => !l.tournaments[t].done));
			},
			(e) => {
				console.error('Error al leer la liga:', e);
				estado = 'error';
			}
		);
	}
	// Al abrir, lo guardado en el celular se ve un momento antes de que conteste el servidor: recién si tarda se avisa.
	$effect(() => {
		if (!liga || confirmada) return void (sinSenal = false);
		const espera = setTimeout(() => (sinSenal = true), navigator.onLine ? 3000 : 0);
		return () => clearTimeout(espera);
	});
	$effect(() => {
		const [l, n] = [liga, porSumar];
		// Sin seguir la lista: se está cambiando acá mismo.
		if (l) untrack(() => actualizarLigaEnLista(l, n));
	});
	onMount(abrir);
	onDestroy(() => (cortar(), seguidos.cortar()));
	ponerEnBarra({ titulo });

	/** Lo empezó o finalizó una versión anterior de la app, que no sabe de ligas. Lleva el estado, para probar una vez por cada uno. */
	const atrasados = $derived(
		!liga || !confirmada ? [] : Object.entries(liga.tournaments).flatMap(([t, e]) => {
			const v = vistos[t];
			if (e.done || !v?.confirmado || (v.torneo && !desactualizado(v.torneo, e.players.length))) return [];
			return [`${t} ${v.torneo?.status ?? ''}`];
		})
	);
	const pendiente = $derived(atrasados.join() || (porSumar > 0 ? 'guardado' : ''));
	let probados: string[] = [];
	$effect(() => {
		if (!pendiente) {
			revisado = false;
			probados = [];
			return;
		}
		// Al finalizar, el torneo y la liga cambian juntos pero llegan de a uno: se espera un momento antes de avisar.
		let vigente = true;
		const espera = setTimeout(async () => {
			await ponerAlDia();
			if (vigente) revisado = true;
		}, 500);
		return () => {
			vigente = false;
			clearTimeout(espera);
		};
	});
	async function ponerAlDia() {
		if (!organiza || liga?.status !== 'open') return;
		const faltan = atrasados.filter((a) => !probados.includes(a));
		probados = [...atrasados];
		for (const a of faltan) await leagueApi.syncTournament(id, a.split(' ')[0]).catch(avisarError);
	}

	async function hacer(accion: () => Promise<void>, listo: string) {
		if (ocupado) return;
		ocupado = true;
		try {
			await accion();
			olvidarMisLigas();
			avisar(listo);
			elegida = '';
			window.scrollTo({ top: 0 });
		} catch (e) {
			avisarError(e);
		} finally {
			ocupado = false;
		}
	}

	async function terminar() {
		const si = await confirmar({ titulo: '¿Terminar la liga?', texto: 'Queda de solo lectura, con el ganador arriba. La podés reabrir cuando quieras.', boton: 'Terminar' });
		if (si) await hacer(() => leagueApi.closeLeague(id), 'La liga terminó.');
	}
	const reabrir = () => hacer(() => leagueApi.reopenLeague(id), 'La liga está abierta de nuevo.');
</script>

<svelte:head><title>{liga?.name ?? 'Liga'} · YGO Hub</title></svelte:head>

{#snippet titulo()}
	<a href="/" class="boton-icono -ml-3.5" aria-label="Volver al inicio"><Icono nombre="atras" class="size-4" /></a>
	{#if liga}
		<div class="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
			<h1 class="truncate text-base leading-5.5 sm:text-lg" title={liga.name}>{liga.name}</h1>
			<p class="truncate text-xs leading-4 text-tenue sm:shrink-0 sm:text-sm">{liga.status === 'closed' ? 'Liga terminada' : 'Liga'}, {torneos.length === 0 ? 'sin torneos' : jugados === torneos.length ? plural(jugados, 'torneo', 'torneos') : `${jugados} de ${plural(torneos.length, 'torneo sumado', 'torneos sumados')}`}</p>
		</div>
	{/if}
{/snippet}

<div class="pagina">
	<!-- Pase lo que pase con los datos, nunca queda cargando para siempre. -->
	<svelte:boundary onerror={(e) => console.error('Error al mostrar la liga:', e)}>
	{#snippet failed()}<Vacio principal titulo="No se pudo mostrar la liga"><p>Tiene datos que no se entienden. Avisale a quien la organiza.</p><a href="/" class="btn btn-primary">Ir al inicio</a></Vacio>{/snippet}
	{#if estado === 'no-esta'}
		<Vacio principal titulo="No podés ver esta liga"><p>La ven quien la organiza y quienes jugaron en alguno de sus torneos. También puede ser que ya no exista.</p><a href="/" class="btn btn-primary">Ir al inicio</a></Vacio>
	{:else if estado === 'error'}
		<Vacio principal titulo="No se pudo leer la liga"><p>Revisá internet y probá de nuevo.</p><button class="btn btn-primary" onclick={abrir}>Probar de nuevo</button></Vacio>
	{:else if !liga}
		<Cargando enVivo texto="Abriendo la liga…" />
	{:else}
		{#if ganadores.length > 0}
			<p class="mt-1.5 mb-2 text-2xl leading-7.5 font-semibold wrap-anywhere sm:text-3xl">{ganadores.length === 1 ? 'Ganó' : 'Ganaron'} {new Intl.ListFormat('es').format(ganadores)}</p>
		{/if}
		{#if pestanas.length > 1}<Pestanas nombre="Secciones de la liga" opciones={pestanas} bind:elegida={() => pestana, (v) => (elegida = v)} />{/if}
		<div id="panel-{pestana}" role={pestanas.length > 1 ? 'tabpanel' : undefined} aria-labelledby={pestanas.length > 1 ? `pestana-${pestana}` : undefined} class="pt-2 sm:pt-4">
			{#if pestana === 'ajustes'}
				<AjustesLiga {liga} {ocupado} {terminar} {reabrir} />
			{:else if escritorio.current}
				<div class="grid grid-cols-[minmax(0,6fr)_minmax(0,4fr)] items-start gap-12">
					<section aria-label="Tabla">{@render tabla()}</section>
					<section aria-label="Torneos">{@render lista()}</section>
				</div>
			{:else if pestana === 'torneos'}{@render lista()}{:else}{@render tabla()}{/if}
		</div>
	{/if}
	</svelte:boundary>
</div>

{#snippet tabla()}
	{#if sinSenal}<p class="mb-1 text-sm text-warning" role="status">Sin conexión: es la última tabla que se guardó en este dispositivo.</p>{/if}
	{#if porSumar > 0 && revisado}<p class="mb-1 text-sm text-warning" role="status">{faltaSumar(porSumar)}.{organiza ? '' : ' Se suma cuando quien organiza abre la liga.'}</p>{/if}
	{#if liga}<TablaLiga {liga} {yo} organiza={organiza && liga.status === 'open'} />{/if}
{/snippet}
{#snippet lista()}{#if liga}<TorneosLiga {liga} {enCurso} {organiza} abierta={liga.status === 'open'} />{/if}{/snippet}

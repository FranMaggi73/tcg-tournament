<script lang="ts">
	import { onMount, onDestroy, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { avisar, avisarError, comparteDirecto, compartir, confirmar } from '$lib/avisos.svelte';
	import { findRound, followMatches } from '$lib/services/tournament';
	import { AvisoError, conLimite } from '$lib/limite';
	import { tournamentApi, type CierrePorTiempo } from '$lib/services/tournament_api';
	import { escritorio } from '$lib/ancho.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { enMesas, TorneoEnVivo } from '$lib/stores/torneoEnVivo.svelte';
	import { RelojRonda } from '$lib/stores/relojRonda.svelte';
	import { mantenerTabla } from '$lib/stores/tablaAlDia.svelte';
	import { noCoinciden } from '$lib/torneo/carga';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { marcador, plural, textoFinalizar, textoRonda } from '$lib/textos';
	import { calculateTotalRounds } from '$lib/torneo/suizo';
	import type { Match, Tournament } from '$lib/types/firebase';
	import AjustesTorneo from '$lib/components/tournaments/AjustesTorneo.svelte';
	import AvisoTiempo from '$lib/components/tournaments/AvisoTiempo.svelte';
	import CompartirTorneo from '$lib/components/tournaments/CompartirTorneo.svelte';
	import EncabezadoTorneo from '$lib/components/tournaments/EncabezadoTorneo.svelte';
	import MatchResultEditor from '$lib/components/tournaments/MatchResultEditor.svelte';
	import ParticipantManager from '$lib/components/tournaments/ParticipantManager.svelte';
	import RelojBarra from '$lib/components/tournaments/RelojBarra.svelte';
	import RelojDialogo from '$lib/components/tournaments/RelojDialogo.svelte';
	import StandingsTable from '$lib/components/tournaments/StandingsTable.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Pestanas from '$lib/components/ui/Pestanas.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	let { data } = $props<{ data: { tournamentId: string } }>();
	const tournamentId = untrack(() => data.tournamentId);

	let inviteCode = $state('');
	let codigoFallo = $state(false);
	let codeRequested = false;
	// Ronda pasada elegida para mirar o corregir; 0 es la actual. Sus partidas se leen solo mientras está elegida.
	let pastRound = $state(0);
	let pastMatches = $state<Match[] | null>(null);
	let trabajando = $state<'' | 'avanzar' | 'volver' | 'finalizar'>('');
	let borrando = $state(false);

	const vivo = new TorneoEnVivo(tournamentId, (t, cambioDeRonda) => {
		if (!t) {
			if (!borrando) {
				olvidarMisTorneos();
				goto('/');
			}
			return;
		}
		if (t.status === 'registration' && !t.deleting && !codeRequested) pedirCodigo(t);
		if (cambioDeRonda) chooseRound(0);
	});
	const reloj = new RelojRonda(vivo);
	let relojAbierto = $state(false);
	const chosenMatches = followMatches(tournamentId, (m) => (pastMatches = m), avisarError);

	mantenerTabla(vivo, () => true);
	onMount(() => vivo.abrir());
	onDestroy(() => {
		vivo.cerrar();
		chosenMatches.stop();
	});

	const torneo = $derived(vivo.torneo);
	const jugadores = $derived(vivo.jugadores ?? []);
	const activos = $derived(jugadores.filter((p) => p.status === 'active').length);
	const yo = $derived(jugadores.find((p) => p.uid && p.uid === authStore.user?.uid)?.id);
	const sinResultado = $derived(enMesas(vivo.partidas ?? []).filter(({ partida }) => partida.status === 'scheduled'));
	/** Con el tiempo cumplido son doble derrota: se pueden cambiar, pero no faltan. */
	const faltan = $derived(reloj.terminado ? [] : sinResultado);
	/** Cada jugador cargó algo distinto: vale lo último hasta que el juez elija o coincidan. */
	const sinAcuerdo = $derived(torneo?.status === 'playing' ? enMesas(vivo.partidas ?? []).filter(({ partida }) => noCoinciden(partida)) : []);
	const rondaVista = $derived(pastRound || torneo?.currentRound);
	const partidas = $derived(pastRound ? pastMatches : vivo.partidas);
	const jugadasTodas = $derived(!!torneo && torneo.totalRounds > 0 && torneo.currentRound >= torneo.totalRounds);

	// Cada etapa abre en lo que se hace en ese momento. Si entran las dos, partidas y tabla van juntas.
	const pestanas = $derived(
		torneo?.status === 'registration'
			? [{ id: 'jugadores', texto: 'Jugadores' }, { id: 'ajustes', texto: 'Ajustes' }]
			: [
					...(escritorio.current ? [{ id: 'partidas', texto: 'Partidas y tabla' }] : torneo?.status === 'completed' ? [{ id: 'tabla', texto: 'Tabla' }, { id: 'partidas', texto: 'Partidas' }] : [{ id: 'partidas', texto: 'Partidas' }, { id: 'tabla', texto: 'Tabla' }]),
					{ id: 'jugadores', texto: 'Jugadores' },
					{ id: 'ajustes', texto: 'Ajustes' }
				]
	);
	let elegida = $state('');
	const pestana = $derived(pestanas.some((p) => p.id === elegida) ? elegida : pestanas[0].id);
	const cargadas = $derived((partidas ?? []).filter((m) => m.status === 'completed').length);

	function pedirCodigo(t: Tournament) {
		codeRequested = true;
		codigoFallo = false;
		tournamentApi
			.ensureInviteCode(t)
			.then((code) => (inviteCode = code))
			.catch(() => (codigoFallo = true));
	}

	async function chooseRound(round: number) {
		pastRound = round;
		pastMatches = null;
		chosenMatches.stop();
		if (round === 0) return;
		try {
			await chosenMatches.follow(async () => {
				const found = await findRound(tournamentId, round);
				if (!found) throw new Error('no existe');
				return found.id;
			});
		} catch {
			if (pastRound !== round) return;
			pastRound = 0;
			avisar(`No se pudo leer la ronda ${round}. Probá de nuevo.`, undefined, 'error');
		}
	}

	async function hacer(que: typeof trabajando, accion: () => Promise<void>) {
		if (trabajando) return;
		trabajando = que;
		try {
			await accion();
			elegida = '';
			window.scrollTo({ top: 0 });
		} catch (e) {
			avisarError(e);
		} finally {
			trabajando = '';
		}
	}

	/** Guardado del nombre y el formato que está en camino. Queda acá porque se puede cambiar de pestaña mientras termina. */
	let guardado: Promise<void> | null = null;

	function guardarCambios(cambios: Pick<Tournament, 'name' | 'format'>) {
		const este = tournamentApi.updateTournament(tournamentId, cambios).finally(() => {
			if (guardado === este) guardado = null;
		});
		return (guardado = este);
	}

	const cruce = ({ partida, mesa }: ReturnType<typeof enMesas>[number]) => `Mesa ${mesa}: ${vivo.nombre(partida.player1Id)} y ${vivo.nombre(partida.player2Id)}`;

	/** Las partidas que se van a guardar como doble derrota, para decirlo antes. `null` si no hay ninguna. */
	function quedanPorTiempo() {
		if (!reloj.terminado || sinResultado.length === 0) return null;
		return {
			ids: sinResultado.map(({ partida }) => partida.id),
			texto: sinResultado.length === 1 ? 'Esta partida queda como doble derrota por tiempo:' : `Estas ${sinResultado.length} partidas quedan como doble derrota por tiempo:`,
			lista: sinResultado.map(cruce)
		};
	}

	/** Lo que el juez tiene que saber antes de cerrar la ronda. `null` si no hay nada. */
	function paraRevisar(quedan: ReturnType<typeof quedanPorTiempo>) {
		if (sinAcuerdo.length === 0) return quedan;
		const distintas = sinAcuerdo.map((c) => `${cruce(c)}, queda ${marcador(c.partida.player1Score, c.partida.player2Score)}`);
		const texto = 'Los jugadores no coinciden, y queda lo último que cargaron:';
		if (!quedan) return { texto, lista: distintas };
		return { texto: 'Hay partidas para revisar:', lista: [...distintas.map((c) => `${c} (no coinciden)`), ...quedan.lista.map((c) => `${c}, doble derrota por tiempo`)] };
	}

	/** Sin señal o sin una hora segura no se guarda nada. */
	async function cierre(partidas?: string[]): Promise<CierrePorTiempo | undefined> {
		if (!partidas) return undefined;
		const ahora = await reloj.ahoraSeguro();
		if (ahora === null) throw new AvisoError('No hay conexión. Revisá internet y probá de nuevo.');
		return { partidas, ahora };
	}

	async function avanzar() {
		const t = vivo.torneo;
		if (!t || trabajando) return;
		const quedan = quedanPorTiempo();
		const revisar = paraRevisar(quedan);
		const vistas = vivo.partidas ?? undefined;
		if (jugadasTodas || revisar) {
			const si = await confirmar({
				titulo: jugadasTodas ? '¿Jugar una ronda más?' : `¿Armar la ronda ${t.currentRound + 1}?`,
				texto: [jugadasTodas ? `Ya se jugaron las ${t.totalRounds} rondas previstas.` : '', revisar?.texto].filter(Boolean).join(' '),
				lista: revisar?.lista,
				boton: `Armar la ronda ${t.currentRound + 1}`
			});
			if (!si) return;
		}
		// Al empezar quedan fijos el nombre y el formato: primero tienen que terminar de guardarse.
		await hacer('avanzar', async () => {
			if (guardado) {
				const guardar = guardado.catch(() => {
					throw new AvisoError('El torneo no empezó, porque no se guardaron los cambios.');
				});
				// Sin señal, Firestore deja el cambio en cola y no contesta nunca.
				await conLimite(guardar, navigator.onLine ? 8000 : 1000, 'No hay conexión y el torneo no empezó. Los cambios se guardan solos cuando vuelva la señal: ahí tocá Empezar de nuevo.');
			}
			await tournamentApi.advanceRound(t.id, t.currentRound, await cierre(quedan?.ids), vistas);
		});
	}

	async function volverAtras() {
		const t = vivo.torneo;
		if (!t || trabajando) return;
		const ronda = t.currentRound;
		const si = await confirmar({
			titulo: ronda > 1 ? `¿Volver a la ronda ${ronda - 1}?` : '¿Volver a la inscripción?',
			texto: `Se borran las partidas y los resultados de la ronda ${Math.max(1, ronda)}. No se puede deshacer.`,
			boton: 'Volver atrás',
			peligro: true
		});
		if (si) await hacer('volver', () => tournamentApi.rollbackRound(t.id, ronda));
	}

	async function finalizar() {
		const t = vivo.torneo;
		if (!t || trabajando) return;
		const quedan = quedanPorTiempo();
		const revisar = paraRevisar(quedan);
		const vistas = vivo.partidas ?? undefined;
		const si = await confirmar({
			titulo: '¿Finalizar el torneo?',
			lista: revisar?.lista,
			texto: [quedan ? 'Se suma la última ronda, así que la tabla puede cambiar. Después no se puede corregir nada más.' : textoFinalizar(t.currentRound > 0 ? vivo.partidas : [], vivo.tablaAlDia), revisar?.texto].filter(Boolean).join(' '),
			boton: 'Finalizar',
			peligro: true
		});
		if (!si) return;
		await hacer('finalizar', async () => {
			if (!quedan && quedanPorTiempo()) throw new AvisoError('Se cumplió el tiempo mientras confirmabas. Fijate las partidas y probá de nuevo.');
			const sumo = await tournamentApi.completeTournament(t.id, await cierre(quedan?.ids), vistas);
			if (!sumo) avisar('El torneo terminó, pero no se pudo sumar a la liga. Abrí la liga para ver por qué.', undefined, 'error');
		});
	}

	function pasarRonda() {
		const t = vivo.torneo;
		if (!t || !vivo.partidas) return;
		const mesas = enMesas(vivo.partidas).map(({ partida, mesa }) => ({ uno: vivo.nombre(partida.player1Id), otro: mesa === null ? null : vivo.nombre(partida.player2Id), mesa }));
		compartir(textoRonda(t, mesas), 'Ronda copiada. Pegala en WhatsApp.');
	}

	/** Lleva a la primera mesa sin resultado. */
	async function verProxima() {
		elegida = 'partidas';
		if (pastRound) chooseRound(0);
		await tick();
		const mesa = document.getElementById(`mesa-${faltan[0]?.partida.id}`);
		mesa?.scrollIntoView({ block: 'center', behavior: 'smooth' });
		mesa?.focus({ preventScroll: true });
	}
</script>

<svelte:head><title>{torneo?.name ?? 'Torneo'} · YGO Hub</title></svelte:head>

{#if vivo.estado === 'error'}
	<div class="pagina"><Vacio principal titulo="No se pudo leer el torneo"><p>Revisá internet y probá de nuevo.</p><button class="btn btn-primary" onclick={() => vivo.abrir()}>Probar de nuevo</button></Vacio></div>
{:else if !torneo || !vivo.jugadores}
	<Cargando enVivo texto="Abriendo el torneo…" />
{:else}
	<div class="pagina flex-1">
		<EncabezadoTorneo {torneo} jugadores={jugadores.length} justo={!!reloj.reloj}>
			{#snippet acciones()}<RelojBarra ronda={reloj} abrir={() => (relojAbierto = true)} /><a href="/tournaments/{torneo.id}" class="btn btn-ghost btn-sm toque px-2 font-normal text-tenue max-sm:min-w-11" aria-label="Ver como jugador"><Icono nombre="ver" class="size-4" /><span class="max-sm:hidden">Ver como jugador</span></a>{/snippet}
		</EncabezadoTorneo>
		<AvisoTiempo ronda={reloj} partidas={vivo.partidas} juez />

		<Pestanas nombre="Secciones del torneo" opciones={pestanas} bind:elegida={() => pestana, (v) => (elegida = v)} />

		<div id="panel-{pestana}" role="tabpanel" aria-labelledby="pestana-{pestana}" class="pt-2 sm:pt-4">
			{#if pestana === 'jugadores'}
				<div class="grid items-start gap-6 {torneo.status === 'registration' ? 'lg:grid-cols-[20rem_1fr]' : 'max-w-2xl'}">
					{#if torneo.status === 'registration'}
						<CompartirTorneo {torneo} codigo={inviteCode} fallo={codigoFallo} reintentar={() => vivo.torneo && pedirCodigo(vivo.torneo)} />
					{/if}
					<ParticipantManager tournament={torneo} players={jugadores} />
				</div>
			{:else if pestana === 'ajustes'}
				<AjustesTorneo {torneo} {guardarCambios} {volverAtras} {finalizar} ocupado={!!trabajando} bind:borrando />
			{:else if pestana === 'tabla'}
				{@render tabla()}
			{:else if torneo.currentRound === 0}
				<Vacio titulo="Falta armar la ronda 1"><p>La inscripción ya está cerrada. Usá el botón de abajo.</p></Vacio>
			{:else}
				<div class="grid items-start gap-12 lg:grid-cols-[5fr_6fr]">
					<section aria-label="Partidas">
						<div class="flex h-11 items-center justify-between gap-2 lg:h-8">
							{#if torneo.currentRound > 1}
								<label class="relative flex items-center font-semibold"><span class="sr-only">Elegir ronda</span>
									<select class="h-11 cursor-pointer appearance-none rounded-field bg-transparent pr-6 text-base" value={rondaVista} onchange={(e) => { const r = +e.currentTarget.value; chooseRound(r === torneo?.currentRound ? 0 : r); }}>
										{#each { length: torneo.currentRound }, i}<option value={i + 1}>Ronda {i + 1}</option>{/each}
									</select><Icono nombre="abajo" class="pointer-events-none absolute right-1 size-3.5 text-tenue" />
								</label>
							{:else}<h2 class="text-base">Ronda {torneo.currentRound}</h2>{/if}
							{#if !pastRound && torneo.status === 'playing'}
								<div class="-mr-2 flex">
									{#if torneo.currentRoundId}<button class="btn btn-ghost btn-sm toque gap-1.5 px-2 text-marca" onclick={() => (relojAbierto = true)}><Icono nombre="reloj" class="size-4" />Reloj</button>{/if}
									<button class="btn btn-ghost btn-sm toque gap-1.5 px-2 text-marca" disabled={!partidas} title="Los cruces y el link, para WhatsApp" onclick={pasarRonda}><Icono nombre={comparteDirecto() ? 'compartir' : 'copiar'} class="size-4" />{comparteDirecto() ? 'Compartir' : 'Copiar ronda'}<span class="sr-only"> para WhatsApp</span></button>
								</div>
							{/if}
						</div>
						{#if partidas && torneo.status === 'playing'}<p class="mb-1.5 flex items-center gap-1 text-sm text-tenue">{#if !pastRound && sinAcuerdo.length > 0}{sinAcuerdo.length === 1 ? `En la mesa ${sinAcuerdo[0].mesa} no coinciden: tocá cuál vale` : `En ${sinAcuerdo.length} mesas no coinciden: tocá cuál vale`}{:else if reloj.terminado && !pastRound && cargadas < partidas.length}Para cambiar una doble derrota, tocá quién ganó{:else if cargadas < partidas.length}Tocá quién ganó; <Icono nombre="nadie" class="size-3.5" /><span class="sr-only">el círculo tachado</span> es doble derrota{:else}Están todos los resultados{/if}</p>{/if}
						{#if pastRound && torneo.status === 'playing'}<p class="mb-1.5 text-sm text-tenue">Corregir esta ronda actualiza la tabla, pero no cambia los cruces ya armados.</p>{/if}
						{#if partidas}
							{#key pastRound}
								<MatchResultEditor tournamentId={torneo.id} matches={partidas} format={torneo.format} nombre={(id: string) => vivo.nombre(id)} corto={(id: string) => vivo.corto(id)} {yo} porTiempo={reloj.terminado && !pastRound} locked={torneo.status !== 'playing'} />
							{/key}
						{:else}
							<Cargando enVivo texto="Buscando las partidas…" />
						{/if}
					</section>
					{#if escritorio.current}<section><h2 class="sr-only">Tabla</h2>{@render tabla()}</section>{/if}
				</div>
			{/if}
		</div>
	</div>

	<!-- El paso que sigue, siempre a mano. -->
	{#if torneo.status !== 'completed' && !torneo.deleting}
		<div class="sticky bottom-0 z-20 border-t border-base-300 bg-base-100 pb-[env(safe-area-inset-bottom)]">
			<div class="mx-auto flex max-w-pagina flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:justify-end sm:px-6">
				{#if torneo.status === 'registration'}
					<p class="text-sm text-tenue">{activos < 2 ? 'Hacen falta al menos 2 jugadores.' : `Con ${activos} jugadores son ${plural(calculateTotalRounds(activos), 'ronda', 'rondas')}.`}</p>
					<button class="btn btn-primary btn-sm toque max-sm:flex-1" disabled={activos < 2 || !!trabajando} onclick={avanzar}>
						{#if trabajando}<span class="loading loading-spinner loading-sm"></span>{/if}Empezar el torneo
					</button>
				{:else if torneo.currentRound > 0 && !vivo.partidas}
					<button class="btn btn-sm toque max-sm:flex-1" disabled>Cargando la ronda…</button>
				{:else if faltan.length > 0}
					<p class="max-sm:flex-1">{faltan.length === 1 ? 'Falta 1 resultado' : `Faltan ${faltan.length} resultados`}</p>
					<button class="btn btn-ghost btn-sm toque -mr-2 text-marca" onclick={verProxima}>Ir a la mesa {faltan[0].mesa}</button>
				{:else if jugadasTodas}
					<button class="btn btn-ghost btn-sm toque flex-1 font-normal sm:flex-none" disabled={!!trabajando} onclick={avanzar}>Jugar otra ronda</button>
					<button class="btn btn-primary btn-sm toque flex-1 sm:flex-none" disabled={!!trabajando} onclick={finalizar}>
						{#if trabajando}<span class="loading loading-spinner loading-sm"></span>{/if}Finalizar torneo
					</button>
				{:else}
					<button class="btn btn-primary btn-sm toque max-sm:flex-1" disabled={!!trabajando} onclick={avanzar}>
						{#if trabajando}<span class="loading loading-spinner loading-sm"></span>{/if}Armar la ronda {torneo.currentRound + 1}
					</button>
				{/if}
			</div>
		</div>
	{/if}
{/if}

{#if relojAbierto && torneo?.status === 'playing' && torneo.currentRoundId}
	{#key torneo.currentRoundId}<RelojDialogo {torneo} ronda={reloj} onClose={() => (relojAbierto = false)} />{/key}
{/if}

{#snippet tabla()}
	{#if torneo}<StandingsTable tournamentId={torneo.id} players={jugadores} rondas={torneo.totalRounds} cerradas={vivo.cerradas} {yo} liga={torneo.leagueId} note={vivo.tablaAlDia === false ? 'Falta sumar resultados de esta ronda' : torneo.status === 'playing' ? 'Cambia al terminar la ronda' : ''} />{/if}
{/snippet}

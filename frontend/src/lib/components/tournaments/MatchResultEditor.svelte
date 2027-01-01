<script lang="ts">
	import { tick } from 'svelte';
	import { avisarError } from '$lib/avisos.svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { enMesas } from '$lib/stores/torneoEnVivo.svelte';
	import { isValidResult, outcomeOf, winsNeeded, type Outcome } from '$lib/torneo/suizo';
	import { Toques } from '$lib/toques';
	import type { Match } from '$lib/types/firebase';
	import Nombre from '$lib/components/ui/Nombre.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';

	// Un renglón por mesa. Dos toques: quién ganó y cómo; a un duelo alcanza con el primero, salvo al corregir. Todo pasa
	// en el mismo renglón, sin abrir nada.
	let { tournamentId, matches, format, nombre, corto, yo = '', porTiempo = false, locked = false } = $props<{
		tournamentId: string;
		matches: Match[];
		format: 'BO1' | 'BO3';
		nombre: (id: string) => string;
		/** Para que entre en un renglón. */
		corto: (id: string) => string;
		/** Mi id, si el juez también juega. */
		yo?: string;
		/** El tiempo se cumplió: lo que no tiene resultado es doble derrota, y se carga con los mismos toques. */
		porTiempo?: boolean;
		locked?: boolean;
	}>();

	const toques = new Toques();
	/** Lo que mostraba cada mesa y su resultado, para notar cuándo cambian. */
	const antes: Record<string, { vista: string; resultado: string } | undefined> = {};

	/** Lo elegido en cada partida mientras falta el segundo toque. */
	let elegido = $state<Record<string, Outcome | undefined>>({});
	let guardando = $state<Record<string, [number, number] | undefined>>({});
	/** Partidas ya cargadas que el juez está corrigiendo. */
	let corrigiendo = $state<Record<string, boolean>>({});

	/** Mesas con un toque que no valió: se marcan un momento, para que se note que hay que tocar de nuevo. */
	let ignorado = $state<Record<string, ReturnType<typeof setTimeout> | undefined>>({});

	function vale(m: Match, e: MouseEvent, seguido = false) {
		const si = toques.vale(m.id, e, seguido);
		clearTimeout(ignorado[m.id]);
		ignorado[m.id] = si ? undefined : setTimeout(() => (ignorado[m.id] = undefined), 900);
		return si;
	}

	const mesas = $derived(
		enMesas(matches).map(({ partida, mesa }) => {
			const cargada = partida.status === 'completed';
			return { m: partida, mesa, cargada, final: outcomeOf(partida), abierta: !locked && mesa !== null && (!cargada || !!corrigiendo[partida.id]), vencida: porTiempo && !cargada, r: elegido[partida.id] };
		})
	);

	// Corre con la pantalla ya cambiada.
	$effect(() => {
		for (const { m, abierta, r } of mesas) {
			const resultado = [m.status, m.player1Score, m.player2Score, m.winnerId].join();
			const vista = [resultado, abierta, r, !!guardando[m.id], porTiempo].join();
			const previo = antes[m.id];
			if (previo?.vista === vista) continue;
			antes[m.id] = { vista, resultado };
			toques.cambio(m.id);
			// Lo cargó otro dispositivo: lo elegido acá era para lo que había antes.
			if (previo && previo.resultado !== resultado && !guardando[m.id]) cancelar(m);
		}
	});

	/** Los marcadores que valen para un resultado, de menos a más duelos. */
	function marcadores(r: Outcome): [number, number][] {
		const duelos = Array.from({ length: winsNeeded(format) + 1 }, (_, i) => i);
		return duelos.flatMap((a) => duelos.map((b): [number, number] => [a, b])).filter(([a, b]) => isValidResult(format, r, a, b));
	}

	async function elegir(m: Match, r: Outcome) {
		const opciones = marcadores(r);
		if (opciones.length === 1 && r !== 'double_loss' && m.status !== 'completed') return guardar(m, r, opciones[0]);
		elegido[m.id] = r;
		await tick();
		// El botón tocado dejó su lugar a los marcadores.
		document.querySelector<HTMLElement>(`#mesa-${CSS.escape(m.id)} [data-marcador]`)?.focus({ preventScroll: true });
	}

	async function guardar(m: Match, r: Outcome, marcador: [number, number]) {
		if (guardando[m.id]) return;
		elegido[m.id] = r;
		guardando[m.id] = marcador;
		try {
			await tournamentApi.submitMatchResult(tournamentId, m.roundId, m.id, r, ...marcador, m);
			corrigiendo[m.id] = false;
			// El botón tocado desaparece: el foco queda en la misma mesa.
			document.getElementById(`mesa-${m.id}`)?.focus({ preventScroll: true });
		} catch (e) {
			avisarError(e);
		} finally {
			guardando[m.id] = undefined;
			elegido[m.id] = undefined;
		}
	}

	/** Empieza sin nada marcado: pudo quedar algo elegido de antes de que otro dispositivo cargara el resultado. */
	function corregir(m: Match) {
		elegido[m.id] = undefined;
		corrigiendo[m.id] = true;
	}

	function cancelar(m: Match) {
		elegido[m.id] = undefined;
		corrigiendo[m.id] = false;
	}
</script>

{#snippet tocar(m: Match, r: 'player1' | 'player2', id: string)}
	<button
		class="flex min-h-11 min-w-0 cursor-pointer items-center bg-suave px-2 py-1 leading-tight font-medium hover:bg-suave-2 active:bg-suave-2 {r === 'player1' ? 'justify-end rounded-l-box text-right' : 'rounded-r-box text-left'}"
		aria-label="Ganó {nombre(id)}"
		title={nombre(id)}
		onclick={(e) => vale(m, e) && elegir(m, r)}><span class="min-w-0 wrap-anywhere">{corto(id)}</span></button>
{/snippet}

{#snippet quien(id: string, gano: boolean)}
	<span class="min-w-0 wrap-anywhere {gano ? 'font-semibold' : 'text-tenue'}"><Nombre completo={nombre(id)} corto={corto(id)} />{#if gano}<span class="sr-only"> ganó</span>{/if}</span>
{/snippet}

<ul class="grid gap-1">
	{#each mesas as { m, mesa, final, abierta, vencida, r } (m.id)}
		<li id="mesa-{m.id}" tabindex="-1" class="flex min-h-11 scroll-mt-16 scroll-mb-20 items-center gap-1.5 rounded-box {ignorado[m.id] ? 'outline-2 outline-marca' : ''}">
			{#if mesa === null}
				<span class="w-4"></span><Nombre completo={nombre(m.player1Id)} corto={corto(m.player1Id)} /> <span class="text-sm text-tenue">ronda libre (BYE)</span>
			{:else}
				<span class="w-4 shrink-0 text-sm tabular-nums {yo && (m.player1Id === yo || m.player2Id === yo) ? 'font-semibold text-marca' : 'text-tenue'}"><span class="sr-only">Mesa </span>{mesa}{#if yo && (m.player1Id === yo || m.player2Id === yo)}<span class="sr-only">, la tuya</span>{/if}</span>
				{#if guardando[m.id]}
					<span class="flex h-11 items-center gap-2 text-tenue" role="status"><span class="loading loading-spinner loading-xs"></span>Guardando {guardando[m.id]?.join('–')}…</span>
				{:else if abierta && r}
					<span class="min-w-0 flex-1 py-1 pl-2 leading-tight font-semibold wrap-anywhere" title={r === 'double_loss' ? undefined : nombre(r === 'player1' ? m.player1Id : m.player2Id)}>{r === 'double_loss' ? 'Doble derrota' : `Ganó ${corto(r === 'player1' ? m.player1Id : m.player2Id)}`}</span>
					{#each marcadores(r) as [a, b] (`${a}${b}`)}
						<button
							data-marcador
							class="h-11 min-w-13 shrink-0 cursor-pointer rounded-field bg-primary px-1 text-base font-semibold text-primary-content tabular-nums hover:bg-primary/85 active:scale-96"
							aria-label="Guardar {a} a {b}"
							onclick={(e) => vale(m, e, m.status !== 'completed') && guardar(m, r, [a, b])}>{a}–{b}</button>
					{/each}
					<button class="boton-icono" aria-label="Cancelar" onclick={(e) => vale(m, e) && cancelar(m)}><Icono nombre="cerrar" class="size-4" /></button>
				{:else if abierta}
					<div class="grid min-w-0 flex-1 {vencida ? 'grid-cols-[1fr_5.25rem_1fr]' : 'grid-cols-[1fr_2.75rem_1fr]'} gap-px">
						{@render tocar(m, 'player1', m.player1Id)}
						<button class="flex min-h-11 cursor-pointer items-center justify-center bg-suave text-tenue hover:bg-suave-2 hover:text-base-content active:bg-suave-2" aria-label="Doble derrota{vencida ? ' por tiempo' : ''} en la mesa {mesa}" title="Doble derrota{vencida ? ' por tiempo' : ''}" onclick={(e) => vale(m, e) && elegir(m, 'double_loss')}>{#if vencida}<span class="text-xs leading-4 font-medium">Doble derrota por tiempo</span>{:else}<Icono nombre="nadie" class="size-4" />{/if}</button>
						{@render tocar(m, 'player2', m.player2Id)}
					</div>
					{#if corrigiendo[m.id]}<button class="boton-icono" aria-label="Cancelar" onclick={(e) => vale(m, e) && cancelar(m)}><Icono nombre="cerrar" class="size-4" /></button>{/if}
				{:else}
					<div class="relative grid min-h-11 min-w-0 flex-1 {final === 'double_loss' ? 'grid-cols-[1fr_auto_1fr]' : 'grid-cols-[1fr_2.75rem_1fr]'} items-center gap-px leading-tight">
						<span class="pr-2 text-right">{@render quien(m.player1Id, final === 'player1')}</span>
						<span class="text-center font-semibold whitespace-nowrap tabular-nums">{#if final}{m.player1Score}–{m.player2Score}{#if final === 'double_loss'}<span class="block text-xs font-normal text-tenue">doble derrota</span>{/if}{:else}vs{/if}</span>
						<span class="flex min-w-0 items-center pl-2"><span class="min-w-0 flex-1">{@render quien(m.player2Id, final === 'player2')}</span>
							<!-- Se toca el lápiz, el resultado o cualquier parte del renglón. -->
							{#if !locked}<button class="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center rounded-field text-tenue after:absolute after:inset-0 after:rounded-field hover:text-marca hover:after:bg-primary/6 active:after:bg-primary/12" aria-label="Corregir mesa {mesa}, {m.player1Score} a {m.player2Score}" title="Corregir" onclick={(e) => vale(m, e) && corregir(m)}><Icono nombre="lapiz" class="size-4" /></button>{/if}
						</span>
					</div>
				{/if}
			{/if}
		</li>
	{/each}
</ul>

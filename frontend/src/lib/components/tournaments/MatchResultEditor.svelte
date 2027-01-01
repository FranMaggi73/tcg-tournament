<script lang="ts">
	import { tick } from 'svelte';
	import { avisarError } from '$lib/avisos.svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { enMesas } from '$lib/stores/torneoEnVivo.svelte';
	import { isValidResult, outcomeOf, winsNeeded, type Outcome } from '$lib/torneo/suizo';
	import type { Match } from '$lib/types/firebase';

	// Dos toques: quién ganó y cómo. A un duelo alcanza con el primero.
	let { tournamentId, matches, format, nombre, yo = '', locked = false } = $props<{
		tournamentId: string;
		matches: Match[];
		format: 'BO1' | 'BO3';
		nombre: (id: string) => string;
		/** Mi id, si el juez también juega. */
		yo?: string;
		locked?: boolean;
	}>();

	/** Lo elegido en cada partida mientras falta el segundo toque. */
	let elegido = $state<Record<string, Outcome | undefined>>({});
	let guardando = $state<Record<string, [number, number] | undefined>>({});
	/** Partidas ya cargadas que el juez está corrigiendo. */
	let corrigiendo = $state<Record<string, boolean>>({});

	const mesas = $derived(
		enMesas(matches).map(({ partida, mesa }) => {
			const cargada = partida.status === 'completed';
			return { m: partida, mesa, cargada, final: outcomeOf(partida), abierta: !locked && mesa !== null && (!cargada || !!corrigiendo[partida.id]), r: elegido[partida.id] };
		})
	);

	/** Los marcadores que valen para un resultado, de menos a más duelos. */
	function marcadores(r: Outcome): [number, number][] {
		const duelos = Array.from({ length: winsNeeded(format) + 1 }, (_, i) => i);
		return duelos.flatMap((a) => duelos.map((b): [number, number] => [a, b])).filter(([a, b]) => isValidResult(format, r, a, b));
	}

	async function elegir(m: Match, r: Outcome) {
		const opciones = marcadores(r);
		if (opciones.length === 1 && r !== 'double_loss') return guardar(m, r, opciones[0]);
		elegido[m.id] = r;
		await tick();
		document.getElementById(`marcador-${m.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}

	async function guardar(m: Match, r: Outcome, marcador: [number, number]) {
		if (guardando[m.id]) return;
		elegido[m.id] = r;
		guardando[m.id] = marcador;
		try {
			await tournamentApi.submitMatchResult(tournamentId, m.roundId, m.id, r, ...marcador);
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

{#snippet lado(m: Match, r: 'player1' | 'player2', abierta: boolean, final: Outcome | null, marcado: boolean, quien: string)}
	{#if abierta}
		<button
			class="titulo min-h-16 cursor-pointer rounded-field border-2 px-2 py-2 text-xl disabled:cursor-wait {marcado ? 'border-primary bg-primary text-primary-content' : 'border-contorno hover:bg-base-300'}"
			aria-pressed={marcado}
			aria-label="Ganó {quien}"
			disabled={!!guardando[m.id]}
			onclick={() => elegir(m, r)}>{quien}</button>
	{:else}
		<div class="titulo flex min-h-16 items-center justify-center gap-3 rounded-field border-2 px-2 py-2 text-center text-xl {marcado ? 'border-success' : 'border-transparent bg-base-100'} {r === 'player2' ? 'flex-row-reverse' : ''}">
			<span class="min-w-0 flex-1 {marcado || !final ? '' : 'text-tenue'}">{quien}{#if marcado}<span class="sr-only"> ganó</span>{/if}</span>
			{#if final}<span class="text-3xl {marcado ? 'text-success' : 'text-tenue'}">{r === 'player1' ? m.player1Score : m.player2Score}</span>{/if}
		</div>
	{/if}
{/snippet}

<ul class="grid gap-3 lg:grid-cols-2">
	{#each mesas as { m, mesa, cargada, final, abierta, r } (m.id)}
		<li
			id="mesa-{m.id}"
			tabindex="-1"
			class="papeleta scroll-mt-20 scroll-mb-28 self-start px-3 pb-3 outline-offset-2 {mesa ? 'pt-1' : 'pt-3'}"
		>
			{#if mesa}
				<div class="flex min-h-11 items-center justify-between gap-2">
					<h2 class="text-lg">Mesa {mesa}{#if yo && (m.player1Id === yo || m.player2Id === yo)}<span class="text-marca">, la tuya</span>{/if}</h2>
					{#if guardando[m.id]}
						<span class="flex items-center gap-2 text-sm text-tenue" role="status"><span class="loading loading-spinner loading-xs"></span>Guardando…</span>
					{:else if abierta && (r || corrigiendo[m.id])}
						<button class="btn btn-ghost -mr-2 font-normal" onclick={() => cancelar(m)}>Cancelar</button>
					{:else if abierta}
						<button class="btn btn-ghost -mr-2 font-normal" onclick={() => elegir(m, 'double_loss')}>Doble derrota</button>
					{:else if cargada}
						<span class="flex items-center text-sm">
							{#if final === 'double_loss'}<span class="text-error">Doble derrota</span>{/if}
							{#if !locked}<button class="btn btn-ghost -mr-2 font-normal" aria-label="Corregir mesa {mesa}" onclick={() => corregir(m)}>Corregir</button>{/if}
						</span>
					{/if}
				</div>
				<div class="grid grid-cols-2 gap-2">
					{@render lado(m, 'player1', abierta, final, (abierta ? r : final) === 'player1', nombre(m.player1Id))}
					{@render lado(m, 'player2', abierta, final, (abierta ? r : final) === 'player2', nombre(m.player2Id))}
				</div>
				{#if abierta && corrigiendo[m.id] && !r}
					<button class="btn btn-ghost mt-2 w-full font-normal" onclick={() => elegir(m, 'double_loss')}>Fue doble derrota</button>
				{/if}
				{#if abierta && r && !(guardando[m.id] && marcadores(r).length === 1)}
					<div id="marcador-{m.id}" class="mt-3 scroll-mb-28" role="group" aria-label="Duelos ganados por cada uno">
						<p class="mb-2 text-center text-sm">
							{r === 'double_loss' ? 'No terminó: pierden los dos. ¿Cómo iban?' : `Ganó ${nombre(r === 'player1' ? m.player1Id : m.player2Id)}. ¿Cómo salió?`}
						</p>
						<div class="flex gap-2">
							{#each marcadores(r) as [a, b] (`${a}${b}`)}
								<button
									class="btn btn-secondary titulo h-12 min-w-0 flex-1 px-1 text-2xl"
									aria-label="Guardar {a} a {b}"
									disabled={!!guardando[m.id]}
									onclick={() => guardar(m, r, [a, b])}>{a}–{b}</button>
							{/each}
						</div>
					</div>
				{/if}
			{:else}
				<p><span class="titulo text-xl">{nombre(m.player1Id)}</span> <span class="text-sm text-tenue">ronda libre (BYE), suma 3 puntos</span></p>
			{/if}
		</li>
	{/each}
</ul>

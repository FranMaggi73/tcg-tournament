<script lang="ts">
	import { untrack } from 'svelte';
	import { avisarError, confirmar } from '$lib/avisos.svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import type { RelojRonda } from '$lib/stores/relojRonda.svelte';
	import { MAXIMO, MINUTO, mostrar, sugerido, type OrdenReloj } from '$lib/torneo/reloj';
	import type { Tournament } from '$lib/types/firebase';
	import Dialogo from '$lib/components/ui/Dialogo.svelte';

	let { torneo, ronda, onClose } = $props<{ torneo: Tournament; ronda: RelojRonda; onClose: () => void }>();

	// La duración elegida queda en este celular, para las rondas que siguen.
	const clave = untrack(() => `reloj:${torneo.id}`);
	const oficial = untrack(() => sugerido(torneo.format));
	function recordada() {
		try {
			const ms = Number(localStorage.getItem(clave));
			return ms >= MINUTO && ms <= MAXIMO ? ms : oficial;
		} catch {
			return oficial;
		}
	}
	let duracion = $state(recordada());
	let guardando = $state(false);

	const enMarcha = $derived(!!ronda.reloj);
	const ms = $derived(enMarcha ? ronda.falta : duracion);

	async function dar(orden: OrdenReloj, cerrar = false) {
		const roundId = torneo.currentRoundId;
		if (guardando || !roundId) return;
		guardando = true;
		try {
			await tournamentApi.setClock(torneo.id, roundId, orden, await ronda.ahora());
			if (cerrar) onClose();
		} catch (e) {
			avisarError(e);
		} finally {
			guardando = false;
		}
	}

	function sumar(minutos: number) {
		if (enMarcha) return dar({ que: 'sumar', ms: minutos * MINUTO });
		duracion += minutos * MINUTO;
	}

	function arrancar() {
		try {
			localStorage.setItem(clave, String(duracion));
		} catch {
			// Sin permiso para guardar: la próxima ronda vuelve a la duración sugerida.
		}
		dar({ que: 'arrancar', ms: duracion }, true);
	}

	async function reiniciar() {
		const si = await confirmar({ titulo: '¿Reiniciar el reloj?', texto: `Vuelve a ${mostrar(duracion)} y queda sin arrancar. Los jugadores dejan de verlo.`, boton: 'Reiniciar' });
		if (si) await dar({ que: 'reiniciar' });
	}
</script>

{#snippet minutos(n: number)}
	<button
		class="btn btn-suave w-12 px-0 tabular-nums"
		aria-label="{n < 0 ? 'Restar' : 'Sumar'} {Math.abs(n)} {Math.abs(n) === 1 ? 'minuto' : 'minutos'}"
		disabled={guardando || ms === null || (n < 0 ? ms <= -n * MINUTO : ms + n * MINUTO > MAXIMO)}
		onclick={() => sumar(n)}>{n < 0 ? '−' : '+'}{Math.abs(n)}</button>
{/snippet}

<Dialogo titulo="Reloj de la ronda {torneo.currentRound}" {onClose}>
	<div class="flex items-center justify-center gap-1.5">
		{@render minutos(-5)}{@render minutos(-1)}
		<p class="min-w-26 text-center text-3xl font-semibold tabular-nums {enMarcha && (ronda.pausado || ronda.sinSenal) ? 'text-tenue' : ''}">{ms === null ? '–:––' : mostrar(ms)}</p>
		{@render minutos(1)}{@render minutos(5)}
	</div>
	<p class="mt-2 text-center text-sm text-tenue" role="status">
		{#if ronda.sinSenal && enMarcha}Sin señal: puede haber cambiado.
		{:else if ronda.terminado}Terminó el tiempo. Si sumás minutos, cuentan desde ahora.
		{:else if ronda.pausado}En pausa.
		{:else if enMarcha}Los jugadores lo ven en su celular.
		{:else if torneo.format === 'BO3'}El reglamento da 50 minutos por ronda.
		{:else}A un duelo no hay un tiempo oficial: sugerimos 20 minutos.{/if}
	</p>
	{#snippet acciones()}
		{#if !enMarcha}
			<button class="btn btn-primary" disabled={guardando} onclick={arrancar}>Arrancar</button>
		{:else}
			{#if ronda.terminado}<button class="btn btn-primary" onclick={onClose}>Listo</button>
			{:else if ronda.pausado}<button class="btn btn-primary" disabled={guardando} onclick={() => dar({ que: 'seguir' }, true)}>Seguir</button>
			{:else}<button class="btn btn-primary" disabled={guardando} onclick={() => dar({ que: 'pausar' })}>Pausar</button>{/if}
			<button class="btn btn-ghost" disabled={guardando} onclick={reiniciar}>Reiniciar</button>
		{/if}
	{/snippet}
</Dialogo>

<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { avisar, avisarError, confirmar } from '$lib/avisos.svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import type { Tournament } from '$lib/types/firebase';
	import ElegirFormato from './ElegirFormato.svelte';

	let { torneo, volverAtras, finalizar, ocupado, borrando = $bindable(false) } = $props<{
		torneo: Tournament;
		volverAtras: () => void;
		finalizar: () => void;
		ocupado: boolean;
		borrando?: boolean;
	}>();

	// Borrador propio: lo que llega en vivo no pisa lo que se está escribiendo.
	let nombre = $state(untrack(() => torneo.name));
	let formato = $state<'BO1' | 'BO3'>(untrack(() => torneo.format));
	let guardando = $state(false);
	const cambio = $derived(nombre.trim() !== torneo.name || formato !== torneo.format);

	async function guardar() {
		if (!cambio || guardando) return;
		guardando = true;
		try {
			await tournamentApi.updateTournament(torneo.id, { name: nombre, format: formato });
			avisar('Cambios guardados.');
		} catch (e) {
			avisarError(e);
		} finally {
			guardando = false;
		}
	}

	async function eliminar() {
		const si = await confirmar({
			titulo: '¿Eliminar el torneo?',
			texto: `Se borra «${torneo.name}» con sus jugadores, partidas y tabla. No se puede deshacer.`,
			boton: 'Eliminar para siempre',
			peligro: true
		});
		if (!si) return;
		borrando = true;
		try {
			await tournamentApi.deleteTournament(torneo.id);
			olvidarMisTorneos();
			avisar('Torneo eliminado.');
			await goto('/');
		} catch (e) {
			avisarError(e);
		} finally {
			borrando = false;
		}
	}
</script>

{#snippet fila(titulo: string, texto: string, boton: string, hacer: () => void, peligro: boolean, espera: boolean)}
	<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4">
		<div class="min-w-52 flex-1">
			<h2 class="text-xl">{titulo}</h2>
			<p class="text-sm text-tenue">{texto}</p>
		</div>
		<button class="btn max-sm:w-full {peligro ? 'btn-outline btn-error' : 'border-contorno'}" disabled={ocupado || borrando} onclick={hacer}>
			{#if espera}<span class="loading loading-spinner loading-sm"></span>{/if}{boton}
		</button>
	</div>
{/snippet}

<div class="grid max-w-2xl gap-4">
	{#if torneo.status === 'registration'}
		<div class="papeleta grid gap-5 p-4">
			<label class="grid gap-1.5">
				<span class="font-semibold">Nombre</span>
				<input type="text" class="input w-full border-contorno" maxlength="100" bind:value={nombre} onkeydown={(e) => e.key === 'Enter' && guardar()} />
			</label>
			<ElegirFormato bind:format={formato} />
			<button class="btn btn-secondary sm:justify-self-start" disabled={!cambio || guardando} onclick={guardar}>
				{#if guardando}<span class="loading loading-spinner loading-sm"></span>{/if}Guardar cambios
			</button>
		</div>
	{/if}

	<div class="papeleta divide-y divide-base-300">
		{#if torneo.status === 'playing'}
			{@render fila(
				torneo.currentRound > 1 ? `Volver a la ronda ${torneo.currentRound - 1}` : 'Volver a la inscripción',
				`Borra las partidas y los resultados de la ronda ${Math.max(1, torneo.currentRound)}.`,
				'Volver atrás', volverAtras, true, false
			)}
			{@render fila('Finalizar el torneo', 'La tabla queda como está y no se puede cambiar nada más.', 'Finalizar', finalizar, false, false)}
		{:else}
			{@render fila('Eliminar el torneo', 'Borra el torneo con todo lo que tiene adentro. No se puede deshacer.', 'Eliminar', eliminar, true, borrando)}
		{/if}
	</div>
	{#if torneo.status === 'playing'}<p class="text-sm text-tenue">El nombre y el formato quedan fijos cuando empieza el torneo. Para eliminarlo, primero finalizalo.</p>{/if}
</div>

<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { avisar, avisarError, confirmar } from '$lib/avisos.svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import type { Tournament } from '$lib/types/firebase';
	import ElegirFormato from './ElegirFormato.svelte';

	let { torneo, guardarCambios, volverAtras, finalizar, ocupado, borrando = $bindable(false) } = $props<{
		torneo: Tournament;
		guardarCambios: (cambios: Pick<Tournament, 'name' | 'format'>) => Promise<void>;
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
		if (!cambio || guardando || ocupado) return;
		guardando = true;
		try {
			await guardarCambios({ name: nombre, format: formato });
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
			texto: `Se borra «${torneo.name}» con sus jugadores, partidas y tabla.${torneo.leagueId ? ' También deja de sumar en su liga.' : ''} No se puede deshacer.`,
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
	<div class="flex items-center justify-between gap-4 py-2">
		<div class="min-w-0 flex-1">
			<h2 class="text-base">{titulo}</h2>
			<p class="text-sm text-tenue">{texto}</p>
		</div>
		<button class="btn btn-sm toque {peligro ? 'btn-outline btn-error' : 'btn-suave'}" disabled={ocupado || borrando} onclick={hacer}>
			{#if espera}<span class="loading loading-spinner loading-sm"></span>{/if}{boton}
		</button>
	</div>
{/snippet}

<div class="grid max-w-xl gap-4">
	{#if torneo.status === 'registration'}
		<div class="grid gap-4">
			<label class="grid gap-1">
				<span class="font-medium">Nombre</span>
				<input type="text" class="campo" maxlength="100" bind:value={nombre} onkeydown={(e) => e.key === 'Enter' && guardar()} />
			</label>
			<ElegirFormato bind:format={formato} />
			{#if cambio}<button class="btn btn-primary justify-self-start" disabled={guardando || ocupado} onclick={guardar}>
				{#if guardando}<span class="loading loading-spinner loading-sm"></span>{/if}Guardar cambios
			</button>{/if}
		</div>
	{/if}

	<div class="divide-y divide-base-300 {torneo.status === 'registration' ? 'border-t border-base-300 pt-1' : ''}">
		{#if torneo.status === 'playing'}
			{@render fila('Finalizar el torneo', 'Cierra el torneo. Después no se puede cambiar nada más.', 'Finalizar', finalizar, false, false)}
			{@render fila(
				torneo.currentRound > 1 ? `Volver a la ronda ${torneo.currentRound - 1}` : 'Volver a la inscripción',
				`Borra las partidas y los resultados de la ronda ${Math.max(1, torneo.currentRound)}.`,
				'Volver atrás', volverAtras, true, false
			)}
		{:else}
			{@render fila('Eliminar el torneo', 'Borra el torneo con todo lo que tiene adentro. No se puede deshacer.', 'Eliminar', eliminar, true, borrando)}
		{/if}
	</div>
	{#if torneo.status === 'playing'}<p class="text-sm text-tenue">El nombre y el formato quedan fijos cuando empieza el torneo. Para eliminarlo, primero finalizalo.</p>{/if}
</div>

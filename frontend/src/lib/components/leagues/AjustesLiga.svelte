<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { avisar, avisarError, confirmar } from '$lib/avisos.svelte';
	import { puntosValidos } from '$lib/liga/tabla';
	import type { CambiosLiga } from '$lib/services/league';
	import { leagueApi } from '$lib/services/league';
	import { olvidarMisLigas } from '$lib/stores/misLigas.svelte';
	import type { League } from '$lib/types/firebase';
	import ElegirPuntos from './ElegirPuntos.svelte';

	const textoPuntos = (p: (number | null)[], resto: number | null) => [...p, resto].join();

	let { liga, ocupado, terminar, reabrir } = $props<{ liga: League; ocupado: boolean; terminar: () => void; reabrir: () => void }>();

	// Borrador propio: lo que llega en vivo no pisa lo que se está escribiendo, pero sí pone al día lo que no se tocó.
	let name = $state(untrack(() => liga.name));
	let points = $state<(number | null)[]>(untrack(() => [...liga.points]));
	let rest = $state<number | null>(untrack(() => liga.rest));
	let visto = untrack(() => ({ name: liga.name, puntos: textoPuntos(liga.points, liga.rest) }));
	$effect(() => {
		const ahora = { name: liga.name, puntos: textoPuntos(liga.points, liga.rest) };
		untrack(() => {
			if (name === visto.name) name = liga.name;
			if (textoPuntos(points, rest) === visto.puntos) {
				points = [...liga.points];
				rest = liga.rest;
			}
			visto = ahora;
		});
	});
	let guardando = $state(false);
	let borrando = $state(false);

	const torneos = $derived(Object.values(liga.tournaments as League['tournaments']));
	const jugados = $derived(torneos.filter((t) => t.done).length);
	const cambianPuntos = $derived(textoPuntos(points, rest) !== textoPuntos(liga.points, liga.rest));
	const cambiaNombre = $derived(name.trim() !== liga.name);
	const cambio = $derived(cambianPuntos || cambiaNombre);

	async function guardar() {
		if (!cambio || guardando) return;
		guardando = true;
		const recalcula = cambianPuntos && jugados > 0;
		try {
			// Solo lo que cambió: otra pestaña pudo cambiar lo demás.
			const cambios: Partial<CambiosLiga> = { ...(cambiaNombre ? { name } : {}), ...(cambianPuntos ? puntosValidos(points, rest) : {}) };
			await leagueApi.updateLeague(liga.id, cambios);
			olvidarMisLigas();
			avisar(recalcula ? 'Cambios guardados. La tabla se recalculó entera.' : 'Cambios guardados.');
		} catch (e) {
			avisarError(e);
		} finally {
			guardando = false;
		}
	}

	async function eliminar() {
		if (!(await confirmar({ titulo: '¿Eliminar la liga?', texto: `Se borra «${liga.name}». No tiene torneos, así que no se pierde ningún resultado.`, boton: 'Eliminar', peligro: true }))) return;
		borrando = true;
		try {
			await leagueApi.deleteLeague(liga.id);
			olvidarMisLigas();
			avisar('Liga eliminada.');
			await goto('/');
		} catch (e) {
			avisarError(e);
		} finally {
			borrando = false;
		}
	}
</script>

{#snippet fila(titulo: string, texto: string, boton: string, hacer: () => void, peligro: boolean, apagado = false)}
	<div class="flex items-center justify-between gap-4 py-2">
		<div class="min-w-0 flex-1">
			<h2 class="text-base">{titulo}</h2>
			<p class="text-sm text-tenue">{texto}</p>
		</div>
		<button class="btn btn-sm toque {peligro ? 'btn-outline btn-error' : 'btn-suave'}" disabled={ocupado || borrando || apagado} onclick={hacer}>{boton}</button>
	</div>
{/snippet}

<div class="grid max-w-xl gap-4">
	{#if liga.status === 'closed'}
		{@render fila('Reabrir la liga', 'La liga terminó y no se puede cambiar nada. Al reabrirla se pueden sumar torneos y cambiar los puntos.', 'Reabrir', reabrir, false)}
	{:else}
		<div class="grid gap-4">
			<label class="grid gap-1">
				<span class="font-medium">Nombre</span>
				<input type="text" class="campo" maxlength="60" bind:value={name} onkeydown={(e) => e.key === 'Enter' && guardar()} />
			</label>
			<ElegirPuntos bind:points bind:rest />
			{#if jugados > 0}<p class="text-sm {cambianPuntos ? 'font-medium' : 'text-tenue'}" role="status">{jugados === 1 ? 'Ya hay 1 torneo jugado' : `Ya hay ${jugados} torneos jugados`}: si cambiás los puntos, la tabla se recalcula entera con los nuevos.</p>{/if}
			{#if cambio}<button class="btn btn-primary justify-self-start" disabled={guardando || ocupado} onclick={guardar}>{#if guardando}<span class="loading loading-spinner loading-sm"></span>{/if}Guardar cambios</button>{/if}
		</div>
		<div class="divide-y divide-base-300 border-t border-base-300 pt-1">
			{@render fila('Terminar la liga', jugados < torneos.length ? 'Hay torneos sin terminar: finalizalos o sacalos de la liga.' : 'Queda de solo lectura, con el ganador. La podés reabrir.', 'Terminar', terminar, false, torneos.length === 0 || jugados < torneos.length)}
			{@render fila('Eliminar la liga', torneos.length > 0 ? 'Primero sacá sus torneos. Los torneos no se borran.' : 'No tiene torneos: no se pierde ningún resultado.', 'Eliminar', eliminar, true, torneos.length > 0)}
		</div>
	{/if}
</div>

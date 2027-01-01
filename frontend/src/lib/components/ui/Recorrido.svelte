<script lang="ts">
	import { enPalabras, recorrido } from '$lib/torneo/recorrido';
	import type { Player } from '$lib/types/firebase';

	// Una marca por ronda sobre la misma línea: sube si la ganó, baja un poco si la perdió, queda la línea si no se jugó.
	// Es la misma forma en todas las pantallas, y en la tabla muestra lo que desempata al final: cuándo perdió cada uno.
	// Si no es seguro qué ronda perdió, dice ganadas y perdidas.
	let { jugador, cerradas, total, alto = 18, propio = false } = $props<{
		jugador: Player;
		/** Rondas que ya cuentan en la tabla: ver `rondasCerradas`. */
		cerradas: number | null;
		/** Rondas del torneo. */
		total: number;
		alto?: number;
		/** Es de quien mira: se lee «ganaste» y no «ganó». */
		propio?: boolean;
	}>();

	const rondas = $derived(recorrido(jugador, cerradas));
	const largo = $derived(Math.max(total, rondas?.length ?? 0, 1));
</script>

{#if rondas}
	<svg class="inline-block shrink-0" width={((largo * 10 - 3) * alto) / 16} height={alto} viewBox="0 0 {largo * 10 - 3} 16" aria-hidden="true">
		{#each { length: largo }, i}
			{#if rondas[i] === undefined}<rect x={i * 10} y="9" width="7" height="1.5" class="fill-contorno" />
			{:else}<rect x={i * 10} y={rondas[i] ? 0 : 9} width="7" height={rondas[i] ? 10.5 : 7} rx="1" class={rondas[i] ? 'fill-marca' : 'fill-contorno'} />{/if}
		{/each}
	</svg>{#if rondas.length > 0}<span class="sr-only">{propio ? enPalabras(rondas, 'ganaste', 'perdiste') : enPalabras(rondas)}.</span>{/if}
{:else}
	<span class="tabular-nums"><span class="sr-only">Ganadas y perdidas: </span>{jugador.wins}–{jugador.losses}</span>
{/if}

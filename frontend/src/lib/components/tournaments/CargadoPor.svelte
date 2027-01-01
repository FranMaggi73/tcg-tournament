<script lang="ts">
	import { noCoinciden, quienCargo, type Lugar } from '$lib/torneo/carga';
	import type { Match } from '$lib/types/firebase';

	// Quién cargó el resultado, en letra chica: debajo del nombre si fue uno de los dos, y debajo del marcador si no.
	let { partida, lugar } = $props<{ partida: Match; lugar: Lugar | 'medio' }>();
	const quien = $derived(quienCargo(partida));
	const texto = $derived(
		lugar !== 'medio' ? (quien === lugar ? 'cargó' : '') : noCoinciden(partida) ? 'no coinciden' : quien === 'judge' ? 'juez' : quien === 'both' ? 'ambos' : ''
	);
	const COMPLETO: Record<string, string> = { juez: 'Lo cargó el juez', ambos: 'Lo cargaron los dos', cargó: 'Cargó el resultado', 'no coinciden': 'Cargaron resultados distintos' };
</script>

{#if texto}<span class="block text-xs leading-4 font-normal {texto === 'no coinciden' ? 'text-error' : 'text-tenue'}" title={COMPLETO[texto]}><span aria-hidden="true">{texto}</span><span class="sr-only">. {COMPLETO[texto]}.</span></span>{/if}

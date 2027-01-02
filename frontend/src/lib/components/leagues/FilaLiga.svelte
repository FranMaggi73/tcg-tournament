<script lang="ts">
	import { tablaLiga } from '$lib/liga/tabla';
	import { faltaSumar, plural, puesto } from '$lib/textos';
	import type { League } from '$lib/types/firebase';

	let { liga, uid, porSumar = 0 } = $props<{ liga: League; uid: string; /** Torneos terminados que no están en la tabla. */ porSumar?: number }>();
	const yo = $derived(tablaLiga(liga).find((f) => f.id === uid));
	const torneos = $derived(Object.keys(liga.tournaments).length);
</script>

<li>
	<a href="/leagues/{liga.id}" class="-mx-2 flex min-h-11 items-center gap-4 rounded-field px-2 hover:bg-base-200 active:bg-base-300">
		<span class="min-w-0 flex-1">
			<span class="block truncate {liga.status === 'open' ? 'font-medium' : 'text-tenue'}" title={liga.name}>{liga.name}</span>
			{#if porSumar > 0}<span class="block text-sm leading-4.5 text-warning">{faltaSumar(porSumar)}</span>{/if}
		</span>
		<span class="shrink-0 text-sm text-tenue tabular-nums">{#if yo}{liga.status === 'open' ? 'Vas' : 'Saliste'} {puesto(yo.posicion)}{:else if liga.status === 'closed'}Terminada{:else}{torneos === 0 ? 'Sin torneos' : plural(torneos, 'torneo', 'torneos')}{/if}</span>
	</a>
</li>

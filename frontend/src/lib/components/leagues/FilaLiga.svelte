<script lang="ts">
	import { tablaLiga } from '$lib/liga/tabla';
	import { plural, puesto } from '$lib/textos';
	import type { League } from '$lib/types/firebase';

	let { liga, uid } = $props<{ liga: League; uid: string }>();
	const yo = $derived(tablaLiga(liga).find((f) => f.id === uid));
	const torneos = $derived(Object.keys(liga.tournaments).length);
</script>

<li>
	<a href="/leagues/{liga.id}" class="-mx-2 flex min-h-11 items-center gap-4 rounded-field px-2 hover:bg-base-200 active:bg-base-300">
		<span class="min-w-0 flex-1 truncate {liga.status === 'open' ? 'font-medium' : 'text-tenue'}" title={liga.name}>{liga.name}</span>
		<span class="shrink-0 text-sm text-tenue tabular-nums">{#if yo}{liga.status === 'open' ? 'Vas' : 'Saliste'} {puesto(yo.posicion)}{:else if liga.status === 'closed'}Terminada{:else}{torneos === 0 ? 'Sin torneos' : plural(torneos, 'torneo', 'torneos')}{/if}</span>
	</a>
</li>

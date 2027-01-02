<script lang="ts">
	import { onMount } from 'svelte';
	import { avisar, mensajeDe } from '$lib/avisos.svelte';
	import { enOrden } from '$lib/liga/tabla';
	import { getTorneosSueltos, leagueApi } from '$lib/services/league';
	import { estado } from '$lib/textos';
	import type { Tournament } from '$lib/types/firebase';
	import Dialogo from '$lib/components/ui/Dialogo.svelte';

	let { ligaId, onClose } = $props<{ ligaId: string; onClose: () => void }>();
	let torneos = $state<Tournament[] | null>(null);
	let sumando = $state('');
	let error = $state('');

	onMount(async () => {
		try {
			const sueltos = await getTorneosSueltos();
			// Del más nuevo al más viejo.
			torneos = enOrden(Object.fromEntries(sueltos.map((t) => [t.id, { ...t, done: false, players: [] }]))).reverse().map(({ id }) => sueltos.find((t) => t.id === id)!);
		} catch (e) {
			console.error(e);
			error = 'No se pudieron leer tus torneos. Revisá internet y probá de nuevo.';
		}
	});

	async function sumar(t: Tournament) {
		if (sumando) return;
		sumando = t.id;
		error = '';
		try {
			await leagueApi.addTournament(ligaId, t.id);
			avisar(`«${t.name}» ya es de la liga.`);
			onClose();
		} catch (e) {
			error = mensajeDe(e);
		} finally {
			sumando = '';
		}
	}
</script>

<Dialogo titulo="Sumar un torneo" {onClose}>
	{#if error}<p class="text-error" role="alert">{error}</p>{/if}
	{#if torneos}
		{#if torneos.length === 0}
			<p class="text-tenue">No tenés torneos sueltos. Acá aparecen los que organizás y no están en ninguna liga.</p>
		{:else}
			<p class="text-sm text-tenue">Sus resultados no cambian. Si ya terminó, suma enseguida.</p>
			<ul>
				{#each torneos as t (t.id)}
					<li>
						<button class="-mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-4 rounded-field px-2 text-left hover:bg-base-200 active:bg-base-300" disabled={!!sumando} onclick={() => sumar(t)}>
							<span class="min-w-0 flex-1 truncate font-medium" title={t.name}>{t.name}</span>
							{#if sumando === t.id}<span class="loading loading-spinner loading-xs"></span>{:else}<span class="shrink-0 text-sm text-tenue">{estado(t)}</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{:else if !error}
		<p class="py-3 text-tenue" role="status"><span class="loading loading-spinner loading-sm mr-2"></span>Buscando tus torneos…</p>
	{/if}
	{#snippet acciones()}<button class="btn btn-ghost" onclick={onClose}>Cancelar</button>{/snippet}
</Dialogo>

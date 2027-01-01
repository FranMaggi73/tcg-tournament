<script lang="ts">
	import { avisar, avisarError } from '$lib/avisos.svelte';
	import { enOrden } from '$lib/liga/tabla';
	import { leagueApi } from '$lib/services/league';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { estado } from '$lib/textos';
	import type { League, LeaguePlayer, Tournament } from '$lib/types/firebase';
	import CreateTournamentModal from '$lib/components/tournaments/CreateTournamentModal.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';
	import SumarTorneo from './SumarTorneo.svelte';

	let { liga, enCurso, organiza, abierta } = $props<{
		liga: League;
		/** Los que no terminaron, como están ahora. */
		enCurso: Record<string, Tournament>;
		organiza: boolean;
		/** La liga se puede cambiar. */
		abierta: boolean;
	}>();

	// Del más nuevo al más viejo.
	const torneos = $derived(enOrden(liga.tournaments).reverse());
	let creando = $state(false);
	let sumando = $state(false);
	let sacando = $state('');

	function ganadores(players: LeaguePlayer[]) {
		const primeros = players.filter((p) => p.rank === 1).map((p) => p.name);
		return primeros.length === 0 ? 'Sin resultados' : `Ganó ${new Intl.ListFormat('es').format(primeros)}`;
	}
	const detalle = (t: (typeof torneos)[number]) => {
		if (t.done) return ganadores(t.players);
		const ahora = enCurso[t.id];
		if (!ahora) return 'Sin terminar';
		return ahora.status === 'completed' ? 'Terminado, falta que el organizador abra la liga' : estado(ahora);
	};

	async function sacar(id: string, nombre: string) {
		if (sacando) return;
		sacando = id;
		try {
			await leagueApi.removeTournament(liga.id, id);
			olvidarMisTorneos();
			avisar(`«${nombre}» ya no suma en la liga. El torneo sigue en tu inicio.`, {
				texto: 'Deshacer',
				hacer: () => void leagueApi.addTournament(liga.id, id).catch(avisarError)
			});
		} catch (e) {
			avisarError(e);
		} finally {
			sacando = '';
		}
	}
</script>

{#if organiza && abierta}
	<div class="-ml-2 flex flex-wrap">
		<button class="btn btn-ghost btn-sm toque gap-1.5 px-2 text-marca" onclick={() => (creando = true)}><Icono nombre="mas" class="size-4" />Crear torneo</button>
		<button class="btn btn-ghost btn-sm toque px-2 text-marca" onclick={() => (sumando = true)}>Sumar uno que ya existe</button>
	</div>
{/if}
{#if torneos.length === 0}
	<Vacio titulo="La liga no tiene torneos">{#if organiza && abierta}<p>Creá el primero o sumá uno tuyo que ya exista, también si está terminado.</p>{/if}</Vacio>
{:else}
	<ul>
		{#each torneos as t (t.id)}
			<li class="flex items-center">
				<a href="/tournaments/{t.id}{organiza ? '/manage' : ''}" class="-ml-2 flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded-field px-2 py-1 hover:bg-base-200 active:bg-base-300">
					<span class="truncate leading-5 font-medium" title={t.name}>{enCurso[t.id]?.name ?? t.name}</span>
					<span class="text-sm leading-4.5 text-tenue">{detalle(t)}</span>
				</a>
				{#if organiza && abierta}<button class="boton-icono -mr-3" disabled={!!sacando} aria-label="Sacar {t.name} de la liga" title="Sacar de la liga" onclick={() => sacar(t.id, t.name)}><Icono nombre="cerrar" class="size-4" /></button>{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if creando}<CreateTournamentModal ligaId={liga.id} onClose={() => (creando = false)} />{/if}
{#if sumando}<SumarTorneo ligaId={liga.id} onClose={() => (sumando = false)} />{/if}

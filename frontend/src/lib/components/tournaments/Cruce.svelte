<script lang="ts">
	import { plural, puesto } from '$lib/textos';
	import { outcomeOf } from '$lib/torneo/suizo';
	import Recorrido from '$lib/components/ui/Recorrido.svelte';
	import { enPalabras, recorrido } from '$lib/torneo/recorrido';
	import Demora from '$lib/components/ui/Demora.svelte';
	import type { Match, Player, Tournament } from '$lib/types/firebase';

	// Lo primero que se busca al abrir el torneo: contra quién y en qué mesa.
	let { torneo, yo, jugadores, partida, mesa, porTiempo, cerradas } = $props<{
		torneo: Tournament;
		yo: Player;
		jugadores: Player[];
		/** Mi partida de esta ronda; `undefined` si no juego y `null` mientras se lee o si no hay señal. */
		partida: Match | undefined | null;
		mesa: number | null;
		/** El tiempo de la ronda se cumplió: sin resultado, es doble derrota. */
		porTiempo: boolean;
		/** Rondas que ya cuentan en la tabla. */
		cerradas: number | null;
	}>();

	const soyElPrimero = $derived(partida?.player1Id === yo.id);
	const rival = $derived(partida ? jugadores.find((p: Player) => p.id === (soyElPrimero ? partida.player2Id : partida.player1Id)) : null);
	const libre = $derived(partida?.player2Id === 'BYE');

	const miRecorrido = $derived(recorrido(yo, cerradas));
	const como = (p: Player) => (p.rank ? `${puesto(p.rank)} con ${plural(p.totalScore, 'punto', 'puntos')}` : '');

	const resultado = $derived.by(() => {
		if (!partida || libre) return '';
		const r = outcomeOf(partida);
		if (!r) return porTiempo ? 'Doble derrota por tiempo con' : '';
		const [mios, suyos] = soyElPrimero ? [partida.player1Score, partida.player2Score] : [partida.player2Score, partida.player1Score];
		if (r === 'double_loss') return `Doble derrota ${mios}–${suyos} con`;
		return `${(r === 'player1') === soyElPrimero ? 'Le ganaste' : 'Perdiste'} ${mios}–${suyos} ${(r === 'player1') === soyElPrimero ? 'a' : 'con'}`;
	});
</script>

{#snippet titular(texto: string, detalle = '')}
	<p class="text-2xl leading-7.5 font-semibold text-balance wrap-anywhere sm:text-3xl sm:leading-9">{texto}</p>
	{#if detalle}<p class="text-sm text-tenue">{detalle}</p>{/if}
{/snippet}

{#snippet marcha(quien: string, p: Player)}
	<dt class="text-tenue">{quien}</dt>
	<dd class="contents"><Recorrido jugador={p} {cerradas} propio={p.id === yo.id} total={torneo.totalRounds} alto={20} /><span class="tabular-nums">{como(p)}</span></dd>
{/snippet}

<!-- Lo único destacado de la pantalla: una frase que se entiende sola, y cómo viene cada uno. -->
<section class="mt-1 mb-1.5 sm:mt-2 sm:mb-3" aria-label="Tu partida">
	{#if torneo.status === 'completed'}
		{@render titular(yo.rank ? `Saliste ${puesto(yo.rank)} de ${jugadores.length}, con ${plural(yo.totalScore, 'punto', 'puntos')}` : 'El torneo terminó')}
		{#if yo.rank}<p class="mt-2 flex items-center gap-3 text-tenue"><Recorrido jugador={yo} propio {cerradas} total={torneo.totalRounds} alto={26} />{#if miRecorrido?.length}<span aria-hidden="true">{enPalabras(miRecorrido, 'Ganaste', 'perdiste').replace(/^p/, 'P')}</span>{/if}</p>{/if}
	{:else if yo.status === 'dropped'}
		{@render titular('Te retiraste', 'Si fue un error, avisale al juez.')}
	{:else if torneo.status === 'registration' || torneo.currentRound === 0}
		{@render titular('Ya estás anotado', 'Tu rival aparece acá cuando el juez arme la ronda 1.')}
	{:else if partida === null}
		<p class="text-xl leading-7 font-semibold text-tenue">Buscando tu partida…</p>
		<Demora />
	{:else if !partida}
		{@render titular('No jugás esta ronda', 'Entrás en la próxima que arme el juez.')}
	{:else if libre}
		{@render titular('Tenés la ronda libre', 'Es el BYE: ya sumaste los 3 puntos.')}
	{:else}
		{@render titular(resultado ? `${resultado} ${rival?.name ?? 'Jugador'}` : `Mesa ${mesa}, contra ${rival?.name ?? 'Jugador'}`)}
		{#if rival?.rank && yo.rank}
			<dl class="mt-2 grid w-fit grid-cols-[auto_auto_auto] items-center gap-x-3 gap-y-0.5">{@render marcha('Tu rival', rival)}{@render marcha('Vos', yo)}</dl>
		{/if}
	{/if}
</section>

<script lang="ts">
	import { plural, puesto } from '$lib/textos';
	import { outcomeOf } from '$lib/torneo/suizo';
	import Demora from '$lib/components/ui/Demora.svelte';
	import type { Match, Player, Tournament } from '$lib/types/firebase';

	// La mesa vista desde tu silla: el rival enfrente, vos abajo.
	let { torneo, yo, jugadores, partida, mesa } = $props<{
		torneo: Tournament;
		yo: Player;
		jugadores: Player[];
		/** Mi partida de esta ronda; `undefined` si no juego y `null` mientras se lee o si no hay señal. */
		partida: Match | undefined | null;
		mesa: number | null;
	}>();

	const soyElPrimero = $derived(partida?.player1Id === yo.id);
	const rival = $derived(partida ? jugadores.find((p: Player) => p.id === (soyElPrimero ? partida.player2Id : partida.player1Id)) : null);
	const libre = $derived(partida?.player2Id === 'BYE');

	const como = (p: Player, verbo: string) => (p.rank ? `${verbo} ${puesto(p.rank)} de ${jugadores.length}, con ${plural(p.totalScore, 'punto', 'puntos')}` : 'Sin puntos todavía');

	const resultado = $derived.by(() => {
		if (!partida || libre) return '';
		const r = outcomeOf(partida);
		if (!r) return '';
		const [mios, suyos] = soyElPrimero ? [partida.player1Score, partida.player2Score] : [partida.player2Score, partida.player1Score];
		if (r === 'double_loss') return `Doble derrota ${mios}–${suyos}`;
		return `${(r === 'player1') === soyElPrimero ? 'Ganaste' : 'Perdiste'} ${mios}–${suyos}`;
	});
</script>

<section class="mb-6 overflow-hidden rounded-box border border-base-300 bg-base-200" aria-label="Tu partida">
	{#if torneo.status === 'completed'}
		<div class="px-5 pt-5 pb-3">
			<p class="text-tenue">El torneo terminó</p>
			<p class="titulo mt-1 text-4xl">{yo.rank ? `Saliste ${puesto(yo.rank)} de ${jugadores.length}` : 'Gracias por jugar'}</p>
		</div>
	{:else if yo.status === 'dropped'}
		<div class="px-5 pt-5 pb-3">
			<p class="titulo text-3xl">Te retiraste del torneo</p>
			<p class="mt-1 text-tenue">Si fue un error, avisale al juez: te puede volver a sumar.</p>
		</div>
	{:else if torneo.status === 'registration' || torneo.currentRound === 0}
		<div class="px-5 pt-5 pb-3">
			<p class="titulo text-3xl">Ya estás anotado</p>
			<p class="mt-1 text-tenue">Cuando el juez arme la ronda 1, acá vas a ver contra quién jugás. No hace falta recargar.</p>
		</div>
	{:else if partida === null}
		<div class="px-5 pt-5 pb-3"><p class="text-tenue">Ronda {torneo.currentRound}</p><p class="titulo mt-1 text-4xl text-tenue">Buscando tu partida…</p><Demora /></div>
	{:else if !partida}
		<div class="px-5 pt-5 pb-3">
			<p class="titulo text-3xl">No jugás esta ronda</p>
			<p class="mt-1 text-tenue">Entrás en la próxima que arme el juez.</p>
		</div>
	{:else if libre}
		<div class="px-5 pt-5 pb-3">
			<p class="text-tenue">Ronda {torneo.currentRound}</p>
			<p class="titulo mt-1 text-4xl">Tenés la ronda libre</p>
			<p class="mt-1 text-tenue">Son impares y te tocó descansar (BYE). Ya sumaste los 3 puntos.</p>
		</div>
	{:else}
		<div class="px-5 pt-5 pb-3">
			<p class="flex justify-between gap-3 text-tenue"><span>Ronda {torneo.currentRound}: jugás contra</span><strong class="text-base-content">Mesa {mesa}</strong></p>
			<p class="titulo mt-1 text-4xl sm:text-5xl">{rival?.name ?? 'Jugador'}</p>
			{#if rival}<p class="mt-1 text-tenue">{como(rival, 'Va')}</p>{/if}
		</div>
	{/if}

	<div class="lado-propio flex flex-wrap items-end justify-between gap-x-4 gap-y-1 bg-primary px-5 pt-10 pb-4 text-primary-content">
		<div class="min-w-0">
			<p class="text-sm">Vos</p>
			<p class="titulo text-2xl">{yo.name}</p>
		</div>
		{#if resultado && torneo.status === 'playing'}<p class="titulo text-3xl">{resultado}</p>{/if}
		{#if torneo.status !== 'registration'}<p class="w-full text-sm font-semibold">{torneo.status === 'completed' ? plural(yo.totalScore, 'punto', 'puntos') : como(yo, 'Vas')}</p>{/if}
	</div>
</section>

<style>
	.lado-propio {
		clip-path: polygon(0 1.75rem, 100% 0, 100% 100%, 0 100%);
	}
</style>

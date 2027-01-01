<script lang="ts">
	import { onDestroy } from 'svelte';
	import { avisar, avisarError, confirmar, mensajeDe } from '$lib/avisos.svelte';
	import { miNombre } from '$lib/services/anotarse';
	import { subscribeToEmails } from '$lib/services/tournament';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { authStore } from '$lib/stores/auth.svelte';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { plural } from '$lib/textos';
	import type { Tournament, Player } from '$lib/types/firebase';
	import Icono from '$lib/components/ui/Icono.svelte';

	let { tournament, players } = $props<{ tournament: Tournament; players: Player[] }>();

	let ocupado = $state<Record<string, boolean>>({});
	let isJoining = $state(false);
	let guestName = $state('');
	let emails = $state<Record<string, string> | null>(null);
	let dejarDeLeer: (() => void) | undefined;
	onDestroy(() => dejarDeLeer?.());

	const abierta = $derived(tournament.status === 'registration');
	const yaJuego = $derived(players.some((p: Player) => p.uid === authStore.user?.uid));
	const ordenados = $derived([...players].sort((a: Player, b: Player) => Number(a.status === 'dropped') - Number(b.status === 'dropped') || a.name.localeCompare(b.name)));
	const retirados = $derived(players.filter((p: Player) => p.status === 'dropped').length);

	/** Solo los ve el juez, y se leen recién cuando los pide. */
	function verEmails() {
		dejarDeLeer = subscribeToEmails(tournament.id, (e) => (emails = e));
	}

	async function jugarYo() {
		isJoining = true;
		try {
			await tournamentApi.joinOwnTournament(tournament.id, await miNombre());
			olvidarMisTorneos();
		} catch (e) {
			avisarError(e);
		} finally {
			isJoining = false;
		}
	}

	async function handleAddGuest() {
		const name = guestName.trim();
		if (!name) return;
		// Se vacía ya y no se espera: se puede cargar la lista entera de corrido.
		guestName = '';
		try {
			await tournamentApi.addGuest(tournament.id, name);
		} catch (e) {
			guestName ||= name;
			avisar(`No se agregó a ${name}. ${mensajeDe(e)}`, undefined, 'error');
		}
	}

	async function hacer(p: Player, accion: () => Promise<void>) {
		if (ocupado[p.id]) return;
		ocupado[p.id] = true;
		try {
			await accion();
		} catch (e) {
			avisarError(e);
		} finally {
			ocupado[p.id] = false;
		}
	}

	async function sacar(p: Player) {
		const si = await confirmar({ titulo: `¿Sacar a ${p.name}?`, texto: 'Se borra de la inscripción. Para volver tiene que anotarse de nuevo.', boton: 'Sacar del torneo', peligro: true });
		if (si) await hacer(p, () => tournamentApi.removeParticipant(tournament.id, p.id));
	}

	// Se puede deshacer, así que no pregunta antes.
	const retirar = (p: Player) =>
		hacer(p, async () => {
			await tournamentApi.setPlayerStatus(tournament.id, p.id, 'dropped');
			avisar(`${p.name} no juega las rondas que siguen.`, { texto: 'Deshacer', hacer: () => volver(p) });
		});

	const volver = (p: Player) => hacer(p, () => tournamentApi.setPlayerStatus(tournament.id, p.id, 'active'));
</script>

<section aria-labelledby="t-jugadores">
	<div class="flex min-h-11 items-center justify-between gap-2">
		<h2 id="t-jugadores" class="text-lg">{plural(players.length, 'jugador', 'jugadores')}{#if retirados > 0}<span class="text-base font-normal text-tenue">, {plural(retirados, 'retirado', 'retirados')}</span>{/if}</h2>
		{#if abierta && !yaJuego}
			<button class="btn btn-suave btn-sm toque" disabled={isJoining} onclick={jugarYo}>
				{#if isJoining}<span class="loading loading-spinner loading-xs"></span>{/if}
				Yo también juego
			</button>
		{/if}
	</div>

	{#if abierta}
		<div class="relative mb-1">
			<input
				type="text"
				bind:value={guestName}
				maxlength="60"
				placeholder="Sumar a alguien sin cuenta"
				aria-label="Nombre de alguien sin cuenta"
				enterkeyhint="done"
				class="campo pr-24"
				onkeydown={(e) => e.key === 'Enter' && handleAddGuest()}
			/>
			{#if guestName.trim()}<button class="btn btn-primary btn-sm toque absolute top-1 right-1" onclick={handleAddGuest}>Agregar</button>{/if}
		</div>
	{/if}

	{#if players.length > 0}
		<ul class="gap-x-8 {abierta ? 'sm:columns-2' : 'lg:columns-2'}">
			{#each ordenados as p (p.id)}
				<li class="flex min-h-11 break-inside-avoid items-center gap-2">
					<div class="min-w-0 flex-1 py-1 leading-tight wrap-anywhere">
						<span class={p.status === 'dropped' ? 'text-tenue line-through' : 'font-medium'}>{p.name}</span>{#if p.uid === ''}<span class="text-sm text-tenue">, sin cuenta</span>{/if}
						{#if emails?.[p.id]}<span class="block text-sm break-all text-tenue">{emails[p.id]}</span>{/if}
					</div>
					{#if abierta && p.status === 'active'}
						<button class="boton-icono sm:-mr-3" disabled={ocupado[p.id]} aria-label="Sacar a {p.name}" onclick={() => sacar(p)}><Icono nombre="cerrar" class="size-4" /></button>
					{:else if p.status === 'dropped' && tournament.status !== 'completed'}
						<button class="btn btn-ghost btn-sm toque px-2 text-marca" disabled={ocupado[p.id]} aria-label="Volver a sumar a {p.name}" onclick={() => volver(p)}>Volver a sumar</button>
					{:else if tournament.status === 'playing'}
						<button class="btn btn-ghost btn-sm toque px-2 font-normal text-tenue" disabled={ocupado[p.id]} aria-label="Retirar a {p.name}" onclick={() => retirar(p)}>Retirar</button>
					{/if}
				</li>
			{/each}
		</ul>
		{#if tournament.status === 'playing'}
			<p class="mt-2 text-sm text-tenue">Quien se retira (drop) no entra en las rondas que siguen, y sus resultados quedan.</p>
		{/if}
		{#if !emails && players.some((p: Player) => p.uid && p.uid !== tournament.createdBy)}
			<button class="btn btn-ghost btn-sm toque -ml-2 px-2 font-normal text-tenue" onclick={verEmails}>Ver los emails</button>
		{/if}
	{:else}
		<p class="py-2 text-tenue">Todavía no se anotó nadie.</p>
	{/if}
</section>

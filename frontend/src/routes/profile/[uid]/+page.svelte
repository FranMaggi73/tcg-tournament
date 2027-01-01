<script lang="ts">
	import { onMount } from 'svelte'
	import { page } from '$app/state'
	import { db } from '$lib/services/firebase'
	import { fotoVisible } from '$lib/fotos'
	import { doc, getDoc } from 'firebase/firestore'
	import { getPlayers } from '$lib/services/tournament'
	import { cargarMisTorneos, misTorneos } from '$lib/stores/misTorneos.svelte'
	import { rondasCerradas } from '$lib/torneo/recorrido'
	import { compareStandings } from '$lib/torneo/suizo'
	import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
	import { avisar, avisarError } from '$lib/avisos.svelte'
	import { friendshipApi } from '$lib/services/friends'
	import { estado, formato, plural, puesto } from '$lib/textos'
	import Avatar from '$lib/components/ui/Avatar.svelte'
	import Cargando from '$lib/components/ui/Cargando.svelte'
	import Recorrido from '$lib/components/ui/Recorrido.svelte'
	import Vacio from '$lib/components/ui/Vacio.svelte'
	import type { Player, Tournament, UserProfile } from '$lib/types/firebase'

	interface TournamentEntry extends Tournament {
		yo: Player
		position: number | null
		totalPlayers: number
		/** Para el recorrido: se sabe cuando se leen los jugadores. */
		cerradas: number | null
	}

	let uid = $derived(page.params.uid as string)
	let profile = $state<UserProfile | null>(null)
	let tournaments = $state<TournamentEntry[]>([])
	let isLoading = $state(true)
	let notFound = $state(false)
	let fallo = $state(false)
	let agregando = $state(false)
	let isOwnProfile = $derived(authStore.user?.uid === uid)

	let totalWins = $derived(tournaments.reduce((s, t) => s + t.yo.wins, 0))
	let totalLosses = $derived(tournaments.reduce((s, t) => s + t.yo.losses, 0))
	let winrate = $derived.by(() => {
		const total = totalWins + totalLosses
		if (total === 0) return null
		return Math.round((totalWins / total) * 100)
	})

	onMount(async () => {
		await waitForAuth()
		await loadProfile()
	})

	async function loadProfile() {
		isLoading = true
		notFound = false
		fallo = false
		try {
			const userDoc = await getDoc(doc(db, 'users', uid))
			if (!userDoc.exists()) {
				notFound = true
				return
			}
			const datos = userDoc.data()
			profile = { ...datos, uid, photoURL: fotoVisible(datos.photoURL) } as UserProfile
			// El historial es privado: cada persona ve solo el suyo.
			if (isOwnProfile) await loadTournaments()
		} catch {
			fallo = true
		} finally {
			isLoading = false
		}
	}

	async function loadTournaments() {
		try {
			// La misma lista del inicio: si ya está leída, no se lee de nuevo.
			await cargarMisTorneos()
			if (misTorneos.fallo || !misTorneos.lista) throw new Error('sin lista')
			const entradas: TournamentEntry[] = misTorneos.lista.flatMap(({ tournament, me }) =>
				me ? [{ ...tournament, yo: me, position: null, totalPlayers: 0, cerradas: null }] : []
			)
			// El puesto pide leer a los jugadores: solo en los terminados y hasta 5, todos a la vez.
			await Promise.all(
				entradas.filter((e) => e.status === 'completed').slice(0, 5).map(async (e) => {
					const jugadores = await getPlayers(e.id).catch(() => null)
					if (!jugadores) return
					e.totalPlayers = jugadores.length
					e.cerradas = rondasCerradas(e, jugadores, null)
					const lugar = jugadores.sort(compareStandings).findIndex((p) => p.uid === uid)
					if (lugar !== -1) e.position = jugadores[lugar].rank || lugar + 1
				})
			)
			const orden = { playing: 0, completed: 1, registration: 2 }
			tournaments = entradas.sort((a, b) => orden[a.status] - orden[b.status])
		} catch (e) {
			console.error('Error al leer el historial:', e)
			fallo = true
		}
	}

	async function agregar() {
		if (agregando) return
		agregando = true
		try {
			await friendshipApi.addFriend(uid)
			avisar('Solicitud enviada.')
		} catch (e) {
			avisarError(e)
		} finally {
			agregando = false
		}
	}
</script>

<svelte:head><title>{profile?.displayName ?? 'Perfil'} · YGO Hub</title></svelte:head>

<div class="pagina">
	{#if isLoading}
		<Cargando texto="Abriendo el perfil…" />
	{:else if notFound}
		<Vacio principal titulo="No encontramos a esta persona"><p>El perfil no existe o el link está mal escrito.</p><a href="/" class="btn btn-primary">Ir a mis torneos</a></Vacio>
	{:else if !profile}
		<Vacio principal titulo="No se pudo abrir el perfil"><p>Revisá internet y probá de nuevo.</p><button class="btn btn-primary" onclick={loadProfile}>Probar de nuevo</button></Vacio>
	{:else}
		<div class="grid max-w-2xl grid-cols-1 gap-3 pt-1 sm:pt-3">
			<header class="flex items-center gap-3">
				<Avatar nombre={profile.displayName} foto={profile.photoURL} class="size-14 text-2xl" />
				<div class="min-w-0">
					<h1 class="text-xl leading-6.5 wrap-anywhere">{profile.displayName}</h1>
					{#if isOwnProfile && winrate !== null}<p class="text-tenue">Ganaste {totalWins} de {totalWins + totalLosses} partidas, el {winrate} %</p>{/if}
				</div>
			</header>
			{#if !isOwnProfile}
				{#if profile.bio}<p class="whitespace-pre-line wrap-anywhere">{profile.bio}</p>{/if}
				<button class="btn btn-primary justify-self-start" onclick={agregar} disabled={agregando}>
					{#if agregando}<span class="loading loading-spinner loading-sm"></span>{/if}Agregar a mis amigos
				</button>
			{:else if fallo && tournaments.length === 0}
				<Vacio titulo="No se pudo leer el historial"><button class="btn btn-primary" onclick={loadProfile}>Probar de nuevo</button></Vacio>
			{:else if tournaments.length === 0}
				<Vacio titulo="Todavía no jugaste ningún torneo"><p>Cuando juegues, acá queda cómo te fue.</p></Vacio>
			{:else}
				<section aria-labelledby="t-historial">
					<h2 id="t-historial" class="text-lg">{plural(tournaments.length, 'torneo', 'torneos')}</h2>
					<ul>
						{#each tournaments as t (t.id)}
							<li>
								<a href="/tournaments/{t.id}" class="-mx-2 flex min-h-13 items-center gap-4 rounded-field px-2 py-1 hover:bg-base-200 active:bg-base-300">
									<span class="min-w-0 flex-1">
										<span class="block truncate font-medium" title={t.name}>{t.name}</span>
										<span class="flex items-center gap-2 text-sm text-tenue">{#if t.status !== 'registration'}<Recorrido jugador={t.yo} cerradas={t.cerradas} total={t.totalRounds} />{/if}{estado(t)}, {formato(t.format).toLowerCase()}</span>
									</span>
									{#if t.position !== null}<span class="shrink-0 text-right text-sm text-tenue"><span class="text-lg font-semibold text-base-content">{puesto(t.position)}</span> de {t.totalPlayers}</span>{/if}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	{/if}
</div>

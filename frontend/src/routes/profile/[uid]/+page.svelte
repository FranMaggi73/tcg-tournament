<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/state'
  import { db } from '$lib/services/firebase'
  import { fotoVisible } from '$lib/fotos'
  import { doc, getDoc } from 'firebase/firestore'
  import { getPlayers } from '$lib/services/tournament'
  import { cargarMisTorneos, misTorneos } from '$lib/stores/misTorneos.svelte'
  import { compareStandings } from '$lib/torneo/suizo'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { avisar, avisarError } from '$lib/avisos.svelte'
  import { friendshipApi } from '$lib/services/friends'
  import { estado, formato, plural, puesto } from '$lib/textos'
  import Avatar from '$lib/components/ui/Avatar.svelte'
  import Cargando from '$lib/components/ui/Cargando.svelte'
  import Vacio from '$lib/components/ui/Vacio.svelte'
  import type { UserProfile } from '$lib/types/firebase'

  interface TournamentEntry {
    id: string
    name: string
    format: 'BO1' | 'BO3'
    status: 'registration' | 'playing' | 'completed'
    currentRound: number
    totalRounds: number
    position: number | null
    totalPlayers: number
    wins: number
    losses: number
    totalScore: number
  }

  let uid = $derived(page.params.uid as string)
  let profile = $state<UserProfile | null>(null)
  let tournaments = $state<TournamentEntry[]>([])
  let isLoading = $state(true)
  let notFound = $state(false)
  let fallo = $state(false)
  let agregando = $state(false)
  let isOwnProfile = $derived(authStore.user?.uid === uid)

  let totalWins = $derived(tournaments.reduce((s, t) => s + t.wins, 0))
  let totalLosses = $derived(tournaments.reduce((s, t) => s + t.losses, 0))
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
        const baseEntries: TournamentEntry[] = misTorneos.lista.flatMap(({ tournament: t, me }) =>
            me ? [{
                id: t.id, name: t.name, format: t.format, status: t.status, currentRound: t.currentRound, totalRounds: t.totalRounds,
                // El puesto se busca abajo, solo en los terminados.
                position: null, totalPlayers: 0,
                wins: me.wins, losses: me.losses, totalScore: me.totalScore
            }] : []
        )

        // FIX F5: solo llamar standings para torneos completados, máximo 5.
        // Los torneos en registration o playing muestran position: null.
        // Los fetches van en paralelo con un único Promise.all.
        const completedEntries = baseEntries
            .filter(e => e.status === 'completed')
            .slice(0, 5)

        if (completedEntries.length > 0) {
            const standingsResults = await Promise.all(
            completedEntries.map(entry =>
                getPlayers(entry.id).catch(() => null)
            )
            )

            for (let i = 0; i < completedEntries.length; i++) {
            const standings = standingsResults[i]
            if (!standings) continue

            const entry = baseEntries.find(e => e.id === completedEntries[i].id)
            if (!entry) continue

            entry.totalPlayers = standings.length
            const sorted = [...standings].sort(compareStandings)
            const idx = sorted.findIndex(p => p.uid === uid)
            if (idx !== -1) entry.position = sorted[idx].rank || idx + 1
            }
        }

        tournaments = baseEntries.sort((a, b) => {
            const order: Record<string, number> = { playing: 0, completed: 1, registration: 2 }
            return (order[a.status] ?? 2) - (order[b.status] ?? 2)
        })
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

<div class="pagina max-w-2xl">
  {#if isLoading}
    <Cargando texto="Abriendo el perfil…" />
  {:else if notFound}
    <Vacio principal titulo="No encontramos a esta persona"><p>El perfil no existe o el link está mal escrito.</p><a href="/" class="btn btn-primary">Ir a mis torneos</a></Vacio>
  {:else if !profile}
    <Vacio principal titulo="No se pudo abrir el perfil"><p>Revisá internet y probá de nuevo.</p><button class="btn btn-primary" onclick={loadProfile}>Probar de nuevo</button></Vacio>
  {:else}
    <header class="mb-6 flex items-center gap-4">
      <Avatar nombre={profile.displayName} foto={profile.photoURL} class="size-20 text-5xl" />
      <div class="min-w-0">
        <h1 class="text-3xl wrap-anywhere">{profile.displayName}</h1>
        {#if profile.bio}<p class="mt-1 whitespace-pre-line text-tenue wrap-anywhere">{profile.bio}</p>{/if}
      </div>
    </header>

    {#if !isOwnProfile}
      <button class="btn btn-primary" onclick={agregar} disabled={agregando}>
        {#if agregando}<span class="loading loading-spinner loading-sm"></span>{/if}Agregar a mis amigos
      </button>
    {:else}
      {#if winrate !== null}
        <p class="papeleta mb-6 p-4 text-lg">
          Ganaste <strong class="titulo text-3xl">{totalWins}</strong> de <strong class="titulo text-3xl">{totalWins + totalLosses}</strong> partidas: el <strong class="titulo text-3xl">{winrate} %</strong>.
        </p>
      {/if}
      <h2 class="mb-2 text-xl text-tenue">Torneos que jugaste</h2>
      {#if fallo && tournaments.length === 0}
        <Vacio titulo="No se pudo leer el historial"><button class="btn btn-primary" onclick={loadProfile}>Probar de nuevo</button></Vacio>
      {:else if tournaments.length === 0}
        <Vacio titulo="Todavía no jugaste ninguno"><p>Cuando juegues, acá queda cómo te fue.</p></Vacio>
      {:else}
        <ul class="papeleta divide-y divide-base-300">
          {#each tournaments as t (t.id)}
            <li>
              <a href="/tournaments/{t.id}" class="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-base-300">
                <span class="min-w-0">
                  <span class="titulo line-clamp-2 text-xl">{t.name}</span>
                  <span class="flex flex-wrap gap-x-3 text-sm text-tenue">
                    <span>{estado(t)}</span><span>{formato(t.format)}</span>
                    {#if t.status !== 'registration'}<span>{plural(t.wins, 'ganada', 'ganadas')}, {plural(t.losses, 'perdida', 'perdidas')}</span>{/if}
                  </span>
                </span>
                {#if t.position !== null}<span class="shrink-0 text-right"><span class="titulo text-3xl {t.position === 1 ? 'text-marca' : ''}">{puesto(t.position)}</span><span class="block text-sm text-tenue">de {t.totalPlayers}</span></span>{/if}
              </a>
            </li>
          {/each}
        </ul>
        <p class="mt-3 text-sm text-tenue">{plural(tournaments.length, 'torneo', 'torneos')} en total.</p>
      {/if}
    {/if}
  {/if}
</div>

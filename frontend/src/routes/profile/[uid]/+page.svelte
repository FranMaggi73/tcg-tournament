<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { db } from '$lib/services/firebase'
  import { doc, getDoc, collectionGroup, query, where, getDocs } from 'firebase/firestore'
  import { apiRequest } from '$lib/services/api'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import type { UserProfile, Player } from '$lib/types/firebase'

  interface TournamentEntry {
    id: string
    name: string
    format: string
    status: string
    position: number | null
    totalPlayers: number
    wins: number
    losses: number
    draws: number
    totalScore: number
  }

  let uid = $derived($page.params.uid as string)
  let profile = $state<(UserProfile & { email?: string }) | null>(null)
  let tournaments = $state<TournamentEntry[]>([])
  let isLoading = $state(true)
  let notFound = $state(false)
  let isOwnProfile = $derived(authStore.user?.uid === uid)

  let totalWins = $derived(tournaments.reduce((s, t) => s + t.wins, 0))
  let totalLosses = $derived(tournaments.reduce((s, t) => s + t.losses, 0))
  let totalDraws = $derived(tournaments.reduce((s, t) => s + t.draws, 0))
  let winrate = $derived.by(() => {
    const total = totalWins + totalLosses + totalDraws
    if (total === 0) return null
    return ((totalWins / total) * 100).toFixed(1)
  })

  onMount(async () => {
    await waitForAuth()
    await loadProfile()
  })

  async function loadProfile() {
    isLoading = true
    notFound = false
    try {
      const userDoc = await getDoc(doc(db, 'users', uid))
      if (!userDoc.exists()) {
        notFound = true
        return
      }
      profile = { uid, ...userDoc.data() } as UserProfile & { email?: string }

      if (profile.email) {
        await loadTournaments(profile.email)
      }
    } catch {
      notFound = true
    } finally {
      isLoading = false
    }
  }

    async function loadTournaments(email: string) {
        try {
        const q = query(collectionGroup(db, 'players'), where('email', '==', email))
        const snap = await getDocs(q)
        if (snap.empty) return

        // Extraer tournamentId y playerData de cada doc
        const playerEntries = snap.docs.map(playerDoc => ({
            playerData: playerDoc.data() as Player,
            tournamentId: playerDoc.ref.path.split('/')[1]
        }))

        // FIX F5: fetchear todos los torneos en paralelo en lugar de secuencialmente
        const tDocs = await Promise.all(
            playerEntries.map(({ tournamentId }) =>
            getDoc(doc(db, 'tournaments', tournamentId))
            )
        )

        // Construir entradas base usando win/loss/draw/totalScore del documento
        // del jugador directamente — sin llamar a standings todavía
        const baseEntries: TournamentEntry[] = []
        for (let i = 0; i < playerEntries.length; i++) {
            const tDoc = tDocs[i]
            if (!tDoc.exists()) continue
            const t = tDoc.data()
            const { playerData, tournamentId } = playerEntries[i]

            baseEntries.push({
            id: tournamentId,
            name: t.name,
            format: t.format,
            status: t.status,
            // FIX F5: position null para torneos no completados — no hay posición final
            position: null,
            // FIX F5: usar datos del documento del jugador directamente,
            // sin necesidad de llamar al endpoint standings
            totalPlayers: 0,
            wins: playerData.wins,
            losses: playerData.losses,
            draws: playerData.draws,
            totalScore: playerData.totalScore
            })
        }

        // FIX F5: solo llamar standings para torneos completados, máximo 5.
        // Los torneos en registration o playing muestran position: null.
        // Los fetches van en paralelo con un único Promise.all.
        const completedEntries = baseEntries
            .filter(e => e.status === 'completed')
            .slice(0, 5)

        if (completedEntries.length > 0) {
            const standingsResults = await Promise.all(
            completedEntries.map(entry =>
                apiRequest<Player[]>(`/tournaments/${entry.id}/standings`).catch(() => null)
            )
            )

            for (let i = 0; i < completedEntries.length; i++) {
            const standings = standingsResults[i]
            if (!standings) continue

            const entry = baseEntries.find(e => e.id === completedEntries[i].id)
            if (!entry) continue

            entry.totalPlayers = standings.length
            const sorted = [...standings].sort((a, b) => {
                if (a.totalScore !== b.totalScore) return b.totalScore - a.totalScore
                if (a.omw !== b.omw) return b.omw - a.omw
                if (a.gw !== b.gw) return b.gw - a.gw
                return b.ogw - a.ogw
            })
            const idx = sorted.findIndex(p => p.email === email)
            if (idx !== -1) entry.position = idx + 1
            }
        }

        tournaments = baseEntries.sort((a, b) => {
            const order: Record<string, number> = { playing: 0, completed: 1, registration: 2 }
            return (order[a.status] ?? 2) - (order[b.status] ?? 2)
        })
        } catch {}
    }

  function positionLabel(pos: number | null, total: number): string {
    if (pos === null) return '—'
    return `${pos} / ${total}`
  }

  function positionBadge(pos: number | null): string {
    if (pos === 1) return 'badge-primary'
    if (pos === 2) return 'badge-secondary'
    if (pos === 3) return 'badge-accent'
    return 'badge-ghost'
  }

  function statusLabel(status: string): string {
    const m: Record<string, string> = {
      registration: 'Registro', playing: 'En curso', completed: 'Finalizado'
    }
    return m[status] ?? status
  }

  function statusBadge(status: string): string {
    const m: Record<string, string> = {
      registration: 'badge-info', playing: 'badge-warning', completed: 'badge-ghost'
    }
    return m[status] ?? 'badge-ghost'
  }
</script>

<div class="min-h-screen p-6 lg:p-10">
  {#if isLoading}
    <div class="max-w-4xl mx-auto space-y-6">
      <!-- Skeleton header -->
      <div class="flex items-center gap-5">
        <div class="skeleton w-24 h-24 rounded-full shrink-0"></div>
        <div class="space-y-3 flex-1">
          <div class="skeleton h-6 w-48"></div>
          <div class="skeleton h-4 w-72"></div>
        </div>
      </div>
      <!-- Skeleton stats -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {#each [1,2,3,4] as _}
          <div class="skeleton h-20 rounded-xl"></div>
        {/each}
      </div>
      <!-- Skeleton torneos -->
      <div class="space-y-3">
        {#each [1,2,3] as _}
          <div class="skeleton h-16 rounded-xl"></div>
        {/each}
      </div>
    </div>

  {:else if notFound}
    <div class="flex flex-col items-center justify-center min-h-[60vh] text-center">
      <p class="text-5xl mb-4">🕵️</p>
      <h2 class="text-2xl font-bold mb-2">Usuario no encontrado</h2>
      <p class="text-base-content/50 text-sm mb-6">Este perfil no existe o fue eliminado.</p>
      <a href="/" class="btn btn-outline btn-sm">Volver al inicio</a>
    </div>

  {:else if profile}
    <div class="max-w-4xl mx-auto">
      <!-- ── Header del perfil ──────────────────────────────── -->
      <div class="flex flex-col sm:flex-row items-center sm:items-start gap-5 mb-8">
        <div class="w-24 h-24 rounded-full ring-2 ring-primary ring-offset-2 ring-offset-base-100 overflow-hidden bg-base-300 flex items-center justify-center shrink-0">
          {#if profile.photoURL}
            <img src={profile.photoURL} alt="Avatar" class="w-full h-full object-cover" />
          {:else}
            <span class="text-3xl font-bold text-primary">
              {profile.displayName?.charAt(0).toUpperCase() || '?'}
            </span>
          {/if}
        </div>

        <div class="flex-1 text-center sm:text-left">
          <div class="flex flex-col sm:flex-row sm:items-center gap-2 mb-1">
            <h1 class="text-2xl font-bold">{profile.displayName}</h1>
            {#if isOwnProfile}
              <span class="badge badge-primary badge-sm">Vos</span>
            {/if}
          </div>
          {#if profile.bio}
            <p class="text-sm text-base-content/60 italic mb-2">"{profile.bio}"</p>
          {/if}
          <p class="text-xs text-base-content/40">
            {tournaments.length} torneo{tournaments.length !== 1 ? 's' : ''} jugado{tournaments.length !== 1 ? 's' : ''}
          </p>
        </div>

        {#if isOwnProfile}
          <a href="/profile" class="btn btn-outline btn-sm shrink-0">Editar perfil</a>
        {/if}
      </div>

      <!-- ── Stats globales ─────────────────────────────────── -->
      {#if tournaments.length > 0}
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          <div class="bg-base-200 border border-base-300 rounded-xl p-4 text-center">
            <p class="text-2xl font-black text-primary">{totalWins}</p>
            <p class="text-xs text-base-content/50 mt-0.5">Victorias</p>
          </div>
          <div class="bg-base-200 border border-base-300 rounded-xl p-4 text-center">
            <p class="text-2xl font-black text-error/80">{totalLosses}</p>
            <p class="text-xs text-base-content/50 mt-0.5">Derrotas</p>
          </div>
          <div class="bg-base-200 border border-base-300 rounded-xl p-4 text-center">
            <p class="text-2xl font-black text-base-content/60">{totalDraws}</p>
            <p class="text-xs text-base-content/50 mt-0.5">Empates</p>
          </div>
          <div class="bg-base-200 border border-base-300 rounded-xl p-4 text-center">
            {#if winrate !== null}
              <p class="text-2xl font-black text-success">{winrate}%</p>
            {:else}
              <p class="text-2xl font-black text-base-content/30">—</p>
            {/if}
            <p class="text-xs text-base-content/50 mt-0.5">Winrate</p>
          </div>
        </div>
      {/if}

      <!-- ── Historial de torneos ────────────────────────────── -->
      <section>
        <h2 class="text-lg font-bold text-primary mb-4">Historial de Torneos</h2>

        {#if tournaments.length === 0}
          <div class="flex flex-col items-center justify-center py-16 bg-base-200 rounded-xl border border-base-300 text-center">
            <p class="text-4xl mb-3">🃏</p>
            <p class="text-sm text-base-content/50">
              {isOwnProfile ? 'Todavía no jugaste ningún torneo.' : 'Este jugador todavía no tiene torneos.'}
            </p>
          </div>
        {:else}
          <div class="space-y-3">
            {#each tournaments as t (t.id)}
              <div class="flex items-center gap-4 p-4 bg-base-200 border border-base-300 rounded-xl hover:border-primary/40 transition-colors">

                <!-- Posición -->
                <div class="shrink-0 text-center w-16">
                  {#if t.status === 'completed' && t.position !== null}
                    <div class="badge {positionBadge(t.position)} badge-lg font-black">
                      #{t.position}
                    </div>
                    <p class="text-xs opacity-40 mt-1">de {t.totalPlayers}</p>
                  {:else if t.status === 'playing'}
                    <div class="badge badge-warning badge-sm">Live</div>
                  {:else}
                    <div class="badge badge-ghost badge-sm">—</div>
                  {/if}
                </div>

                <!-- Info torneo -->
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <a
                      href="/tournaments/{t.id}"
                      class="font-bold text-sm hover:text-primary transition-colors truncate"
                    >
                      {t.name}
                    </a>
                    <span class="badge badge-ghost badge-xs">{t.format}</span>
                    <span class="badge {statusBadge(t.status)} badge-xs">{statusLabel(t.status)}</span>
                  </div>
                  <div class="flex items-center gap-3 mt-1 text-xs text-base-content/50">
                    <span class="text-success">{t.wins}V</span>
                    <span class="text-error/70">{t.losses}D</span>
                    {#if t.draws > 0}
                      <span>{t.draws}E</span>
                    {/if}
                    <span class="text-primary font-medium">{t.totalScore} pts</span>
                  </div>
                </div>

              </div>
            {/each}
          </div>
        {/if}
      </section>

    </div>
  {/if}
</div>
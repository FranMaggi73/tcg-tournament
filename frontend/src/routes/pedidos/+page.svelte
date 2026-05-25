<script lang="ts">
  import { onMount } from 'svelte'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import type { Pedido } from '$lib/types/pedidos'

  const MAX_VISIBLE = 6

  let allPedidos = $state<Pedido[]>([])
  let isLoading = $state(true)
  let errorMessage = $state('')
  let busqueda = $state('')
  let deletingId = $state<string | null>(null)
  let activeTab = $state<'activos' | 'finalizados'>('activos')
  let showFinalizados = $state(false)

  let uid = $derived(authStore.user?.uid ?? '')

  let filtrados = $derived(
    busqueda.trim().length < 1
      ? allPedidos
      : allPedidos.filter(p =>
          p.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
          p.vendedor.toLowerCase().includes(busqueda.toLowerCase())
        )
  )

  let misActivos = $derived(
    filtrados.filter(p => p.organizadorId === uid && p.estado !== 'entregado')
  )
  let misFinalizados = $derived(
    filtrados.filter(p => p.organizadorId === uid && p.estado === 'entregado')
  )
  let participoActivos = $derived(
    filtrados.filter(p => p.organizadorId !== uid && p.estado !== 'entregado')
  )
  let participoFinalizados = $derived(
    filtrados.filter(p => p.organizadorId !== uid && p.estado === 'entregado')
  )

  async function loadPedidos() {
    isLoading = true
    errorMessage = ''
    try {
      await waitForAuth()
      if (!authStore.user) return
      const result = await pedidosApi.listarPedidos()
      allPedidos = Array.isArray(result) ? (result as Pedido[]) : []
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isLoading = false
    }
  }

  onMount(loadPedidos)

  async function handleEliminar(pedido: Pedido) {
    if (!confirm(`¿Eliminar "${pedido.nombre}"? Se borrará para todos los participantes.`)) return
    deletingId = pedido.id
    try {
      await pedidosApi.eliminarPedido(pedido.id)
      allPedidos = allPedidos.filter(p => p.id !== pedido.id)
    } catch (e: any) {
      alert(`Error: ${e.message}`)
    } finally {
      deletingId = null
    }
  }

  function estadoBadge(estado: Pedido['estado']): string {
    const m: Record<Pedido['estado'], string> = {
      abierto: 'badge-success', cerrado: 'badge-warning',
      en_camino: 'badge-info', entregado: 'badge-ghost'
    }
    return m[estado] ?? 'badge-ghost'
  }

  function estadoLabel(estado: Pedido['estado']): string {
    const m: Record<Pedido['estado'], string> = {
      abierto: 'Abierto', cerrado: 'Cerrado',
      en_camino: 'En camino', entregado: 'Entregado'
    }
    return m[estado] ?? estado
  }

  function estadoIcon(estado: Pedido['estado']): string {
    const m: Record<Pedido['estado'], string> = {
      abierto: '📋', cerrado: '🔒', en_camino: '🚚', entregado: '✅'
    }
    return m[estado] ?? '📦'
  }
</script>

<div class="p-6 lg:p-8 max-w-6xl mx-auto">

  <!-- Header -->
  <header class="flex flex-col sm:flex-row sm:items-center gap-4 mb-8">
    <div class="flex-1">
      <h1 class="text-3xl font-bold text-primary">Pedidos</h1>
      <p class="text-base-content/60 text-sm mt-0.5">Pedidos grupales de cartas Yu-Gi-Oh</p>
    </div>
    <a href="/pedidos/nuevo" class="btn btn-primary shrink-0">
      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
        <path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 010 2h-3v3a1 1 0 01-2 0v-3H6a1 1 0 010-2h3V6a1 1 0 011-1z" clip-rule="evenodd" />
      </svg>
      Nuevo Pedido
    </a>
  </header>

  <!-- Search -->
  <div class="mb-8">
    <div class="relative max-w-md">
      <svg xmlns="http://www.w3.org/2000/svg" class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-base-content/40 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
      <input
        type="text"
        bind:value={busqueda}
        placeholder="Buscar por nombre o vendedor..."
        class="input input-bordered w-full pl-10 pr-9"
      />
      {#if busqueda}
        <button
          class="absolute right-3 top-1/2 -translate-y-1/2 text-base-content/40 hover:text-base-content transition-colors"
          onclick={() => busqueda = ''}
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      {/if}
    </div>
  </div>

  {#if errorMessage}
    <div class="alert alert-error mb-6"><span>{errorMessage}</span></div>
  {/if}

  {#if isLoading}
    <div class="flex justify-center py-24">
      <span class="loading loading-ring loading-lg text-primary"></span>
    </div>
  {:else}
    <div class="space-y-6">
      <!-- Tabs -->
      <div class="tabs tabs-boxed bg-base-200 inline-flex p-1">
        <button
          class="tab {activeTab === 'activos' ? 'tab-active' : ''}"
          onclick={() => { activeTab = 'activos' }}
        >
          Activos
        </button>
        <button
          class="tab {activeTab === 'finalizados' ? 'tab-active' : ''}"
          onclick={() => { activeTab = 'finalizados'; showFinalizados = true }}
        >
          Finalizados
        </button>
      </div>

      {#if activeTab === 'activos'}
        <!-- ── Mis Pedidos Activos ───────────────────────────── -->
        <section>
          <div class="flex items-center gap-2 mb-3">
            <h2 class="text-lg font-bold text-primary">Mis Pedidos</h2>
            {#if misActivos.length > 0}
              <span class="badge badge-ghost badge-sm">{misActivos.length}</span>
            {/if}
          </div>
          {#if misActivos.length === 0}
            <div class="flex flex-col items-center justify-center py-10 text-center bg-base-200 rounded-xl border border-base-300">
              <p class="text-base-content/50 text-sm">No tenés pedidos activos.</p>
              <a href="/pedidos/nuevo" class="btn btn-sm btn-outline btn-primary mt-3">Crear tu primer pedido</a>
            </div>
          {:else}
            <div class="overflow-y-auto" style="max-height: {misActivos.length > MAX_VISIBLE ? '480px' : 'none'}">
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-1 pr-1">
                {#each misActivos as p (p.id)}
                  <div class="card bg-base-200 border border-base-300 hover:border-primary transition-colors group">
                    <div class="card-body p-4 gap-3">
                      <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="text-base shrink-0">{estadoIcon(p.estado)}</span>
                          <h3 class="font-bold text-sm leading-tight truncate group-hover:text-primary transition-colors">{p.nombre}</h3>
                        </div>
                        <span class="badge {estadoBadge(p.estado)} badge-sm shrink-0">{estadoLabel(p.estado)}</span>
                      </div>
                      <p class="text-xs text-base-content/50 truncate"><span class="font-medium">Vendedor:</span> {p.vendedor}</p>
                      <div class="flex gap-2 mt-1">
                        <a href="/pedidos/{p.id}" class="btn btn-outline btn-xs flex-1">Ver Pedido</a>
                        {#if p.estado === 'abierto'}
                          <button
                            class="btn btn-error btn-xs btn-outline"
                            disabled={deletingId === p.id}
                            onclick={() => handleEliminar(p)}
                            title="Eliminar pedido"
                          >
                            {#if deletingId === p.id}
                              <span class="loading loading-spinner loading-xs"></span>
                            {:else}
                              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            {/if}
                          </button>
                        {/if}
                      </div>
                    </div>
                  </div>
                {/each}
              </div>
            </div>
            {#if misActivos.length > MAX_VISIBLE}
              <p class="text-xs text-base-content/40 mt-2 text-center">Scrolleá para ver los {misActivos.length} pedidos</p>
            {/if}
          {/if}
        </section>

        <!-- ── Pedidos en los que Participo (Activos) ────────── -->
        <section>
          <div class="flex items-center gap-2 mb-3">
            <h2 class="text-lg font-bold text-accent">Pedidos en los que Participo</h2>
            {#if participoActivos.length > 0}
              <span class="badge badge-ghost badge-sm">{participoActivos.length}</span>
            {/if}
          </div>
          {#if participoActivos.length === 0}
            <div class="flex flex-col items-center justify-center py-10 text-center bg-base-200 rounded-xl border border-base-300">
              <p class="text-base-content/50 text-sm">No participás en ningún pedido activo.</p>
              <p class="text-xs text-base-content/40 mt-1">Usá un link de invitación para unirte.</p>
            </div>
          {:else}
            <div class="overflow-y-auto" style="max-height: {participoActivos.length > MAX_VISIBLE ? '480px' : 'none'}">
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-1 pr-1">
                {#each participoActivos as p (p.id)}
                  <div class="card bg-base-200 border border-base-300 hover:border-accent transition-colors group">
                    <div class="card-body p-4 gap-3">
                      <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="text-base shrink-0">{estadoIcon(p.estado)}</span>
                          <h3 class="font-bold text-sm leading-tight truncate group-hover:text-accent transition-colors">{p.nombre}</h3>
                        </div>
                        <span class="badge {estadoBadge(p.estado)} badge-sm shrink-0">{estadoLabel(p.estado)}</span>
                      </div>
                      <p class="text-xs text-base-content/50 truncate"><span class="font-medium">Vendedor:</span> {p.vendedor}</p>
                      <a href="/pedidos/{p.id}" class="btn btn-outline btn-xs w-full mt-1">Ver Pedido</a>
                    </div>
                  </div>
                {/each}
              </div>
            </div>
            {#if participoActivos.length > MAX_VISIBLE}
              <p class="text-xs text-base-content/40 mt-2 text-center">Scrolleá para ver los {participoActivos.length} pedidos</p>
            {/if}
          {/if}
        </section>
      {:else}
        <!-- Tab Finalizados -->
        {#if showFinalizados}
          <!-- ── Mis Pedidos Finalizados ───────────────────── -->
          {#if misFinalizados.length > 0 || participoFinalizados.length > 0}
            <div class="flex items-center justify-between mb-4">
              <h2 class="text-lg font-bold text-base-content/70">Pedidos Finalizados</h2>
              <button
                class="btn btn-sm btn-ghost"
                onclick={() => showFinalizados = false}
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7" />
                </svg>
                Ocultar
              </button>
            </div>

            {#if misFinalizados.length > 0}
              <section class="mb-8">
                <div class="flex items-center gap-2 mb-3">
                  <h3 class="text-base font-semibold text-base-content/70">Mis Pedidos Entregados</h3>
                  <span class="badge badge-ghost badge-sm">{misFinalizados.length}</span>
                </div>
                <div class="overflow-y-auto" style="max-height: {misFinalizados.length > MAX_VISIBLE ? '480px' : 'none'}">
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-1 pr-1">
                    {#each misFinalizados as p (p.id)}
                      <div class="card bg-base-200 border border-base-300 hover:border-primary transition-colors group opacity-60 hover:opacity-100">
                        <div class="card-body p-4 gap-3">
                          <div class="flex items-start justify-between gap-2">
                            <div class="flex items-center gap-2 min-w-0">
                              <span class="text-base shrink-0">{estadoIcon(p.estado)}</span>
                              <h3 class="font-bold text-sm leading-tight truncate group-hover:text-primary transition-colors">{p.nombre}</h3>
                            </div>
                            <span class="badge {estadoBadge(p.estado)} badge-sm shrink-0">{estadoLabel(p.estado)}</span>
                          </div>
                          <p class="text-xs text-base-content/50 truncate"><span class="font-medium">Vendedor:</span> {p.vendedor}</p>
                          <a href="/pedidos/{p.id}" class="btn btn-outline btn-xs w-full mt-1">Ver Pedido</a>
                        </div>
                      </div>
                    {/each}
                  </div>
                </div>
              </section>
            {/if}

            {#if participoFinalizados.length > 0}
              <section>
                <div class="flex items-center gap-2 mb-3">
                  <h3 class="text-base font-semibold text-base-content/70">Pedidos en los que Participé (Entregados)</h3>
                  <span class="badge badge-ghost badge-sm">{participoFinalizados.length}</span>
                </div>
                <div class="overflow-y-auto" style="max-height: {participoFinalizados.length > MAX_VISIBLE ? '480px' : 'none'}">
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-1 pr-1">
                    {#each participoFinalizados as p (p.id)}
                      <div class="card bg-base-200 border border-base-300 hover:border-accent transition-colors group opacity-60 hover:opacity-100">
                        <div class="card-body p-4 gap-3">
                          <div class="flex items-start justify-between gap-2">
                            <div class="flex items-center gap-2 min-w-0">
                              <span class="text-base shrink-0">{estadoIcon(p.estado)}</span>
                              <h3 class="font-bold text-sm leading-tight truncate group-hover:text-accent transition-colors">{p.nombre}</h3>
                            </div>
                            <span class="badge {estadoBadge(p.estado)} badge-sm shrink-0">{estadoLabel(p.estado)}</span>
                          </div>
                          <p class="text-xs text-base-content/50 truncate"><span class="font-medium">Vendedor:</span> {p.vendedor}</p>
                          <a href="/pedidos/{p.id}" class="btn btn-outline btn-xs w-full mt-1">Ver Pedido</a>
                        </div>
                      </div>
                    {/each}
                  </div>
                </div>
              </section>
            {/if}
          {:else}
            <div class="flex flex-col items-center justify-center py-16 text-center">
              <div class="text-6xl mb-4">✅</div>
              <p class="text-base-content/50 mb-4">No tenés pedidos finalizados.</p>
              <button class="btn btn-sm btn-outline" onclick={() => { activeTab = 'activos' }}>
                Ver pedidos activos
              </button>
            </div>
          {/if}
        {:else}
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <div class="text-6xl mb-4">✅</div>
            <p class="text-base-content/50 mb-4">Los pedidos finalizados están ocultos.</p>
            <button
              class="btn btn-sm btn-primary"
              onclick={() => showFinalizados = true}
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
              Mostrar Pedidos Finalizados
            </button>
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>
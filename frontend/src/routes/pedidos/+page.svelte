<script lang="ts">
  import { onMount } from 'svelte'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import type { Pedido } from '$lib/types/pedidos'

  let organizados = $state<Pedido[]>([])
  let participo = $state<Pedido[]>([])
  let isLoading = $state(true)
  let errorMessage = $state('')

  async function loadPedidos() {
    isLoading = true
    errorMessage = ''
    try {
      await waitForAuth()
      if (!authStore.user) return

      const result = await pedidosApi.listarPedidos()
      const uid = authStore.user.uid
      const pedidos: Pedido[] = Array.isArray(result) ? result : []
      organizados = pedidos.filter((p: Pedido) => p.organizadorId === uid)
      participo = pedidos.filter((p: Pedido) => p.organizadorId !== uid)
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isLoading = false
    }
  }

  onMount(loadPedidos)

  function getEstadoBadge(estado: Pedido['estado']) {
    const badges: Record<Pedido['estado'], string> = {
      abierto: 'badge-success',
      cerrado: 'badge-warning',
      en_camino: 'badge-info',
      entregado: 'badge-ghost'
    }
    return badges[estado] ?? 'badge-ghost'
  }
</script>

<div class="p-8 max-w-5xl mx-auto">
  <header class="flex justify-between items-center mb-8">
    <div>
      <h1 class="text-3xl font-bold text-primary">Pedidos</h1>
      <p class="text-base-content/60">Gestiona tus pedidos de cartas Yu-Gi-Oh</p>
    </div>

    <!-- FIX Bug 6: navegar a /pedidos/nuevo en lugar de abrir modal inline -->
    <a href="/pedidos/nuevo" class="btn btn-primary">
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
        <path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 010 2h-3v4a1 1 0 01-1 1V12H6a1 1 0 010-2h3V6a1 1 0 011-1z" clip-rule="evenodd" />
      </svg>
      Nuevo Pedido
    </a>
  </header>

  {#if errorMessage}
    <div class="alert alert-error mb-6">
      <span>{errorMessage}</span>
    </div>
  {/if}

  {#if isLoading}
    <div class="flex justify-center py-20">
      <span class="loading loading-ring loading-lg text-primary"></span>
    </div>
  {:else}
    <section class="mb-10">
      <h2 class="text-xl font-bold text-primary mb-4">Mis Pedidos</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {#each organizados as p}
          <div class="card bg-base-200 shadow-md border border-base-300 hover:border-primary transition-colors group">
            <div class="card-body">
              <div class="flex justify-between items-start">
                <h3 class="card-title text-xl group-hover:text-primary transition-colors">{p.nombre}</h3>
                <div class="badge {getEstadoBadge(p.estado)}">{p.estado}</div>
              </div>
              <p class="text-sm text-base-content/60 mt-2">Vendedor: {p.vendedor}</p>
              <div class="card-actions justify-end mt-4">
                <a href="/pedidos/{p.id}" class="btn btn-outline btn-sm">Ver Pedido</a>
              </div>
            </div>
          </div>
        {/each}
        {#if organizados.length === 0}
          <div class="flex flex-col items-center justify-center py-16 text-center col-span-full">
            <p class="text-base-content/70">No has creado ningún pedido todavía.</p>
            <a href="/pedidos/nuevo" class="btn btn-primary btn-sm mt-4">Crear tu primer pedido</a>
          </div>
        {/if}
      </div>
    </section>

    <section>
      <h2 class="text-xl font-bold text-primary mb-4">Pedidos en los que Participo</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {#each participo as p}
          <div class="card bg-base-200 shadow-md border border-base-300 hover:border-accent transition-colors group">
            <div class="card-body">
              <div class="flex justify-between items-start">
                <h3 class="card-title text-xl group-hover:text-accent transition-colors">{p.nombre}</h3>
                <div class="badge {getEstadoBadge(p.estado)}">{p.estado}</div>
              </div>
              <p class="text-sm text-base-content/60 mt-2">Vendedor: {p.vendedor}</p>
              <div class="card-actions justify-end mt-4">
                <a href="/pedidos/{p.id}" class="btn btn-outline btn-sm">Ver Pedido</a>
              </div>
            </div>
          </div>
        {/each}
        {#if participo.length === 0}
          <div class="flex flex-col items-center justify-center py-16 text-center col-span-full">
            <p class="text-base-content/70">No participas en ningún pedido todavía.</p>
            <p class="text-sm text-base-content/50">Usá un link de invitación para unirte.</p>
          </div>
        {/if}
      </div>
    </section>
  {/if}
</div>
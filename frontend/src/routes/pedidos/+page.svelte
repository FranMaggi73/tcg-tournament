<script lang="ts">
  import { onMount } from 'svelte'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import type { Pedido } from '$lib/types/pedidos'

  let organizados = $state<Pedido[]>([])
  let participo = $state<Pedido[]>([])
  let isCreateModalOpen = $state(false)
  let isLoading = $state(true)
  let errorMessage = $state('')

  let nuevoNombre = $state('')
  let nuevoVendedor = $state('')
  let isCreating = $state(false)

  async function loadPedidos() {
    isLoading = true
    errorMessage = ''
    try {
      await waitForAuth()
      if (!authStore.user) return

      const result = await pedidosApi.listarPedidos()
      // Asumimos que la API devuelve todos los pedidos con organizadorId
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

  async function handleCreate() {
    if (!nuevoNombre || !nuevoVendedor) {
      errorMessage = 'Nombre y vendedor son obligatorios'
      return
    }

    isCreating = true
    errorMessage = ''

    try {
      await pedidosApi.crearPedido(nuevoNombre, nuevoVendedor)
      isCreateModalOpen = false
      nuevoNombre = ''
      nuevoVendedor = ''
      loadPedidos()
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isCreating = false
    }
  }

  function getEstadoBadge(estado: Pedido['estado']) {
    const badges = {
      abierto: 'badge-success',
      cerrado: 'badge-warning',
      en_camino: 'badge-info',
      entregado: 'badge-ghost'
    }
    return badges[estado] || 'badge-ghost'
  }
</script>

<div class="p-8 max-w-5xl mx-auto">
  <header class="flex justify-between items-center mb-8">
    <div>
      <h1 class="text-3xl font-bold text-primary">Pedidos</h1>
      <p class="text-base-content/60">Gestiona tus pedidos de cartas Yu-Gi-Oh</p>
    </div>

    <button class="btn btn-primary" onclick={() => isCreateModalOpen = true}>
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
        <path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 010 2h-3v4a1 1 0 01-1 1V12H6a1 1 0 010-2h3V6a1 1 0 011-1z" clip-rule="evenodd" />
      </svg>
      Nuevo Pedido
    </button>
  </header>

  {#if isLoading}
    <div class="justify-center py-20">
      <span class="loading loading-ring loading-lg text-primary"></span>
    </div>
  {:else}
    <!-- Mis Pedidos (como organizador) -->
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
              <div class="flex items-center gap-4 mt-2 text-sm text-base-content/60">
                <span>Vendedor: {p.vendedor}</span>
              </div>
              <div class="card-actions justify-end mt-4">
                <a href="/pedidos/{p.id}" class="btn btn-outline btn-sm">Ver Pedido</a>
              </div>
            </div>
          </div>
        {/each}
        {#if organizados.length === 0}
          <div class="flex flex-col items-center justify-center py-16 text-center col-span-full">
            <p class="text-base-content/70">No has creado ningun pedido todavia.</p>
            <p class="text-sm text-base-content/50">Crea uno con el boton de arriba.</p>
          </div>
        {/if}
      </div>
    </section>

    <!-- Pedidos donde Participo -->
    <section>
      <h2 class="text-xl font-bold text-primary mb-4">Pedidos que Participo</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {#each participo as p}
          <div class="card bg-base-200 shadow-md border border-base-300 hover:border-accent transition-colors group">
            <div class="card-body">
              <div class="flex justify-between items-start">
                <h3 class="card-title text-xl group-hover:text-accent transition-colors">{p.nombre}</h3>
                <div class="badge {getEstadoBadge(p.estado)}">{p.estado}</div>
              </div>
              <div class="flex items-center gap-4 mt-2 text-sm text-base-content/60">
                <span>Vendedor: {p.vendedor}</span>
              </div>
              <div class="card-actions justify-end mt-4">
                <a href="/pedidos/{p.id}" class="btn btn-outline btn-sm">Ver Pedido</a>
              </div>
            </div>
          </div>
        {/each}
        {#if participo.length === 0}
          <div class="flex flex-col items-center justify-center py-16 text-center col-span-full">
            <p class="text-base-content/70">No has participado de ningun pedido todavia.</p>
            <p class="text-sm text-base-content/50">Usa un codigo de invitacion.</p>
          </div>
        {/if}
      </div>
    </section>
  {/if}

  {#if isCreateModalOpen}
    <div class="modal modal-open">
      <div class="modal-box bg-base-200 border border-base-300">
        <h3 class="text-lg font-bold text-primary mb-4">Crear Nuevo Pedido</h3>

        <div class="form-control w-full mb-4">
          <label class="label" for="pedido-nombre">
            <span class="label-text font-bold">Nombre del Pedido</span>
          </label>
          <input
            id="pedido-nombre"
            type="text"
            bind:value={nuevoNombre}
            placeholder="Ej. Pedido Agosto - MagicCard"
            class="input input-bordered w-full"
          />
        </div>

        <div class="form-control w-full mb-6">
          <label class="label" for="pedido-vendedor">
            <span class="label-text font-bold">Vendedor</span>
          </label>
          <input
            id="pedido-vendedor"
            type="text"
            bind:value={nuevoVendedor}
            placeholder="Nombre del vendedor"
            class="input input-bordered w-full"
          />
        </div>

        {#if errorMessage}
          <div class="alert alert-error mb-4 py-2 text-xs">
            <span>{errorMessage}</span>
          </div>
        {/if}

        <div class="modal-action">
          <button class="btn btn-ghost" onclick={() => isCreateModalOpen = false} disabled={isCreating}>Cancelar</button>
          <button class="btn btn-primary" onclick={handleCreate} disabled={isCreating}>
            {#if isCreating}
              <span class="loading loading-spinner"></span>
            {/if}
            Crear
          </button>
        </div>
      </div>
      <div class="modal-backdrop" role="button" tabindex="0" onclick={() => isCreateModalOpen = false}></div>
    </div>
  {/if}
</div>
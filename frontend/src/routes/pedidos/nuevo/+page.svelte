<script lang="ts">
  import { goto } from '$app/navigation'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import { onMount } from 'svelte'

  let nombre = $state('')
  let vendedor = $state('')
  let isCreating = $state(false)
  let errorMessage = $state('')

  onMount(async () => {
    await waitForAuth()
    if (!authStore.user) goto('/')
  })

  async function handleCreate() {
    if (!nombre.trim() || !vendedor.trim()) {
      errorMessage = 'Nombre y vendedor son obligatorios'
      return
    }

    isCreating = true
    errorMessage = ''

    try {
      const result = await pedidosApi.crearPedido(nombre.trim(), vendedor.trim()) as { id: string }
      goto(`/pedidos/${result.id}`)
    } catch (e: any) {
      errorMessage = e.message
      isCreating = false
    }
  }
</script>

<div class="p-8 max-w-lg mx-auto">
  <header class="mb-8">
    <a href="/pedidos" class="btn btn-ghost btn-sm mb-4">← Volver a Pedidos</a>
    <h1 class="text-3xl font-bold text-primary">Nuevo Pedido</h1>
    <p class="text-base-content/60">Crea un pedido grupal de cartas Yu-Gi-Oh</p>
  </header>

  <div class="card bg-base-200 shadow-xl border border-base-300">
    <div class="card-body space-y-4">
      <div class="form-control w-full">
        <label class="label" for="pedido-nombre">
          <span class="label-text font-bold">Nombre del Pedido</span>
        </label>
        <input
          id="pedido-nombre"
          type="text"
          bind:value={nombre}
          placeholder="Ej. Pedido Agosto - MagicCard"
          class="input input-bordered w-full"
        />
      </div>

      <div class="form-control w-full">
        <label class="label" for="pedido-vendedor">
          <span class="label-text font-bold">Vendedor</span>
        </label>
        <input
          id="pedido-vendedor"
          type="text"
          bind:value={vendedor}
          placeholder="Nombre del vendedor o tienda"
          class="input input-bordered w-full"
        />
      </div>

      {#if errorMessage}
        <div class="alert alert-error py-2 text-sm">
          <span>{errorMessage}</span>
        </div>
      {/if}

      <div class="flex gap-3 pt-2">
        <a href="/pedidos" class="btn btn-ghost flex-1" aria-disabled={isCreating}>Cancelar</a>
        <button
          class="btn btn-primary flex-1"
          onclick={handleCreate}
          disabled={isCreating}
        >
          {#if isCreating}
            <span class="loading loading-spinner"></span>
          {/if}
          Crear Pedido
        </button>
      </div>
    </div>
  </div>
</div>
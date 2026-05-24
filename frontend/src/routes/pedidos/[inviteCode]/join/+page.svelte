<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { goto } from '$app/navigation'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'

  // FIX Bug 2: tipo local que refleja exactamente lo que devuelve
  // GET /pedidos/join/:inviteCode (no devuelve el Pedido completo)
  interface PedidoPublico {
    id: string
    nombre: string
    vendedor: string
    estado: string
    inviteCode: string
  }

  let inviteCode = $derived($page.params.inviteCode as string)
  let pedido = $state<PedidoPublico | null>(null)
  let isLoading = $state(true)
  let isJoining = $state(false)
  let errorMessage = $state('')

  async function loadPedido() {
    try {
      isLoading = true
      const result = await pedidosApi.obtenerPorInviteCode(inviteCode)
      pedido = result as PedidoPublico
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isLoading = false
    }
  }

  onMount(async () => {
    await waitForAuth()
    loadPedido()
  })

  async function handleUnirse() {
    if (!pedido) return

    isJoining = true
    errorMessage = ''

    try {
      await pedidosApi.unirseAPedido(pedido.id, inviteCode)
      goto(`/pedidos/${pedido.id}`)
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isJoining = false
    }
  }
</script>

<div class="flex items-center justify-center min-h-screen p-4">
  <div class="card w-full max-w-md bg-base-200 shadow-xl border border-base-300">
    <div class="card-body">
      <h2 class="card-title text-primary text-2xl mb-4">Unirse al Pedido</h2>

      {#if isLoading}
        <div class="flex justify-center py-8">
          <span class="loading loading-ring loading-lg text-primary"></span>
        </div>
      {:else if errorMessage && !pedido}
        <div class="alert alert-error mb-4">
          <span>{errorMessage}</span>
        </div>
        <p class="text-base-content/60 text-sm mt-4">Verifica que el código de invitación sea correcto.</p>
      {:else if pedido}
        <div class="space-y-4 mb-6">
          <div>
            <p class="text-sm opacity-60">Nombre del Pedido</p>
            <p class="font-bold text-lg">{pedido.nombre}</p>
          </div>
          <div>
            <p class="text-sm opacity-60">Vendedor</p>
            <p class="font-medium">{pedido.vendedor}</p>
          </div>
          <div>
            <p class="text-sm opacity-60">Estado</p>
            <div class="badge badge-success">{pedido.estado}</div>
          </div>
        </div>

        {#if !authStore.user}
          <p class="text-sm opacity-70 mb-4">Necesitás iniciar sesión para unirte.</p>
          {#await import('$lib/components/auth/LoginForm.svelte') then mod}
            <mod.default />
          {/await}
        {:else}
          {#if errorMessage}
            <div class="alert alert-error mb-4 py-2 text-xs">
              <span>{errorMessage}</span>
            </div>
          {/if}

          <button
            class="btn btn-primary w-full"
            onclick={handleUnirse}
            disabled={isJoining}
          >
            {#if isJoining}
              <span class="loading loading-spinner"></span>
            {/if}
            Unirse al Pedido
          </button>
        {/if}
      {:else}
        <p class="opacity-50">No se encontró el pedido.</p>
      {/if}
    </div>
  </div>
</div>
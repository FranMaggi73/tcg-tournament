<script lang="ts">
  import { pedidosApi } from '$lib/services/pedidos_api'

  let { pedidoId, onClose } = $props<{
    pedidoId: string
    onClose: () => void
  }>()

  let costoEnvio = $state(0)
  let isLoading = $state(false)
  let errorMessage = $state('')

  async function handleCerrar() {
    if (costoEnvio < 0) {
      errorMessage = 'El costo de envío no puede ser negativo'
      return
    }

    isLoading = true
    errorMessage = ''

    try {
      await pedidosApi.cerrarPedido(pedidoId, costoEnvio)
      onClose()
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isLoading = false
    }
  }
</script>

<div class="modal modal-open">
  <div class="modal-box bg-base-200 border border-base-300">
    <h3 class="text-lg font-bold text-primary mb-4">Cerrar Pedido</h3>
    <p class="text-sm opacity-70 mb-6">Ingresa el costo de envío para cerrar el pedido y calcular los totales.</p>

    <div class="form-control w-full mb-4">
      <label class="label" for="costo-envio">
        <span class="label-text font-bold">Costo de Envío ($)</span>
      </label>
      <input
        id="costo-envio"
        type="number"
        bind:value={costoEnvio}
        min="0"
        step="0.01"
        placeholder="0.00"
        class="input input-bordered w-full"
      />
    </div>

    {#if errorMessage}
      <div class="alert alert-error mb-4 py-2 text-xs">
        <span>{errorMessage}</span>
      </div>
    {/if}

    <div class="modal-action">
      <button class="btn btn-ghost" onclick={onClose} disabled={isLoading}>Cancelar</button>
      <button
        class="btn btn-primary"
        onclick={handleCerrar}
        disabled={isLoading}
      >
        {#if isLoading}
          <span class="loading loading-spinner"></span>
        {/if}
        Cerrar Pedido
      </button>
    </div>
  </div>
  <div class="modal-backdrop" role="button" tabindex="0" onclick={onClose} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClose(); }}></div>
</div>
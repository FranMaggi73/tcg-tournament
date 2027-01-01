<script lang="ts">
  import type { Participante } from '$lib/types/pedidos'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import { montoValido } from '$lib/pedidos/calculos'

  let { pedidoId, participantes, onClose } = $props<{
    pedidoId: string
    participantes: Participante[]
    onClose: () => void
  }>()

  let costoEnvio = $state(0)
  let isLoading = $state(false)
  let errorMessage = $state('')
  let noListos = $derived(participantes.filter((p: { listo: any; }) => !p.listo))


  async function handleCerrar() {
    if (!montoValido(costoEnvio)) {
      errorMessage = 'Poné un costo de envío válido: 0 o más'
      return
    }

    isLoading = true
    errorMessage = ''

    try {
      const { avisosFallidos } = await pedidosApi.cerrarPedido(pedidoId, costoEnvio)
      if (avisosFallidos > 0) alert(`El pedido se cerró, pero no se pudo avisar a ${avisosFallidos} participante(s). Avisales vos.`)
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
    {#if noListos.length > 0}
        <div class="alert alert-warning mb-4 py-2 text-sm">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>
                {noListos.length === 1
                    ? `${noListos[0].nombre} todavía no está listo`
                    : `${noListos.length} participantes todavía no están listos`}. Podés cerrar igual.
            </span>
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
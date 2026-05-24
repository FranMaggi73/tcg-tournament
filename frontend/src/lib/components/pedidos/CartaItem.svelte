<script lang="ts">
  import type { Carta } from '$lib/types/pedidos'

  let { carta, puedeEliminar, onEliminar } = $props<{
    carta: Carta
    puedeEliminar: boolean
    onEliminar: () => void
  }>()
</script>

<div class="flex items-center gap-4 p-3 bg-base-300 rounded-lg border border-base-300">
  <img src={carta.imagen} alt={carta.nombre} class="w-12 h-16 object-cover rounded" />
  <div class="flex-1">
    <h3 class="font-medium text-sm">{carta.nombre}</h3>
    <p class="text-xs opacity-60">{carta.cantidad} x ${carta.precioUnitario.toFixed(2)}</p>
  </div>
  <div class="text-right">
    <span class="font-bold text-primary">${carta.subtotal.toFixed(2)}</span>
  </div>
  {#if puedeEliminar}
    <button
      class="btn btn-error btn-xs"
      onclick={onEliminar}
      title="Eliminar carta"
    >
      ✕
    </button>
  {/if}
</div>
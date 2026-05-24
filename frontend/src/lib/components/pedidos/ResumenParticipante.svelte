<script lang="ts">
  let { nombre, subtotalCartas, costoEnvioPropio, total } = $props<{
    nombre: string
    subtotalCartas: number
    costoEnvioPropio?: number
    total?: number
  }>()
</script>

<div class="p-4 bg-base-300 rounded-lg border border-base-300">
  <h3 class="font-bold text-primary mb-2">{nombre}</h3>
  <div class="space-y-1 text-sm">
    <div class="flex justify-between">
      <span class="opacity-60">Subtotal cartas:</span>
      <span class="font-medium">${subtotalCartas.toFixed(2)}</span>
    </div>
    {#if costoEnvioPropio !== undefined && total !== undefined}
      <div class="flex justify-between">
        <span class="opacity-60">Envío:</span>
        <span class="font-medium">${costoEnvioPropio.toFixed(2)}</span>
      </div>
      <div class="flex justify-between pt-2 border-t border-base-100">
        <span class="font-bold">Total:</span>
        <span class="font-bold text-primary">${total.toFixed(2)}</span>
      </div>
    {/if}
  </div>
</div>
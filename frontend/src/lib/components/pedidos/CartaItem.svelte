<script lang="ts">
  import type { Carta } from '$lib/types/pedidos'
  import { cartaValida } from '$lib/pedidos/calculos'
  import { YGO_RAREZAS } from '$lib/types/pedidos'

  let { carta, puedeEditar, onEliminar, onGuardar } = $props<{
    carta: Carta
    puedeEditar: boolean
    onEliminar: () => void
    onGuardar: (cambios: { cantidad: number; precioUnitario: number; rareza: string }) => Promise<void>
  }>()

  let editando = $state(false)
  let editCantidad = $state(carta.cantidad)
  let editPrecio = $state(carta.precioUnitario)
  let editRareza = $state(carta.rareza || 'Sin especificar')
  let guardando = $state(false)

  function iniciarEdicion() {
    editCantidad = carta.cantidad
    editPrecio = carta.precioUnitario
    editRareza = carta.rareza || 'Sin especificar'
    editando = true
  }

  function cancelarEdicion() {
    editando = false
  }

  async function handleGuardar() {
    guardando = true
    try {
      await onGuardar({
        cantidad: editCantidad,
        precioUnitario: editPrecio,
        rareza: editRareza
      })
      editando = false
    } finally {
      guardando = false
    }
  }

  function rarezaColor(rareza: string): string {
    const colores: Record<string, string> = {
      'Common': 'badge-ghost',
      'Rare': 'badge-info',
      'Super Rare': 'badge-primary',
      'Ultra Rare': 'badge-warning',
      'Secret Rare': 'badge-secondary',
      'Ultimate Rare': 'badge-accent',
      'Ghost Rare': 'badge-neutral',
      'Starlight Rare': 'badge-warning',
      "Collector's Rare": 'badge-accent',
      'Prismatic Secret Rare': 'badge-secondary',
      'Quarter Century Secret Rare': 'badge-error',
      'Sin especificar': 'badge-ghost',
    }
    return colores[rareza] ?? 'badge-ghost'
  }
</script>

<div class="p-3 bg-base-300 rounded-lg border border-base-300 transition-all">
  {#if !editando}
    <div class="flex gap-3">
      <img src={carta.imagen} alt={carta.nombre} class="w-12 h-16 object-cover rounded shadow shrink-0" />

      <div class="flex-1 min-w-0 flex flex-col justify-between gap-1">
        <div class="min-w-0">
          <h3 class="font-medium text-sm leading-snug line-clamp-2">{carta.nombre}</h3>
          {#if carta.rareza && carta.rareza !== 'Sin especificar'}
            <span class="badge badge-xs {rarezaColor(carta.rareza)} mt-1">
              {carta.rareza}
            </span>
          {/if}
        </div>

        <div class="flex items-center justify-between gap-2 mt-1 pr-0.5">
          <span class="text-xs opacity-60 shrink-0">
            {carta.cantidad} x ${carta.precioUnitario.toFixed(2)}
          </span>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="font-bold text-primary text-sm">${carta.subtotal.toFixed(2)}</span>
            {#if puedeEditar}
              <button
                class="btn btn-ghost btn-xs px-2"
                onclick={iniciarEdicion}
                title="Editar carta"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
              <button
                class="btn btn-error btn-xs px-2"
                onclick={onEliminar}
                title="Eliminar carta"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            {/if}
          </div>
        </div>
      </div>
    </div>

  {:else}
    <div class="space-y-3">
      <div class="flex items-center gap-3 mb-2">
        <img src={carta.imagen} alt={carta.nombre} class="w-10 h-14 object-cover rounded shadow shrink-0" />
        <p class="font-medium text-sm line-clamp-2">{carta.nombre}</p>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div class="form-control">
          <label class="label py-0.5" for="edit-cantidad-{carta.id}">
            <span class="label-text text-xs">Cantidad</span>
          </label>
          <input
            id="edit-cantidad-{carta.id}"
            type="number"
            bind:value={editCantidad}
            min="1"
            class="input input-bordered input-sm w-full"
          />
        </div>

        <div class="form-control">
          <label class="label py-0.5" for="edit-precio-{carta.id}">
            <span class="label-text text-xs">Precio Unitario ($)</span>
          </label>
          <input
            id="edit-precio-{carta.id}"
            type="number"
            bind:value={editPrecio}
            min="0"
            step="0.01"
            class="input input-bordered input-sm w-full"
          />
        </div>
      </div>

      <div class="form-control">
        <label class="label py-0.5" for="edit-rareza-{carta.id}">
          <span class="label-text text-xs">Rareza</span>
        </label>
        <select
          id="edit-rareza-{carta.id}"
          bind:value={editRareza}
          class="select select-bordered select-sm w-full"
        >
          {#each YGO_RAREZAS as r}
            <option value={r}>{r}</option>
          {/each}
        </select>
      </div>

      <div class="flex items-center justify-between pt-2 border-t border-base-100">
        <span class="text-sm">
          <span class="opacity-60">Subtotal: </span>
          <span class="font-bold text-primary">${(editCantidad * editPrecio).toFixed(2)}</span>
        </span>
        <div class="flex gap-2">
          <button class="btn btn-ghost btn-xs" onclick={cancelarEdicion} disabled={guardando}>
            Cancelar
          </button>
          <button
            class="btn btn-primary btn-xs"
            onclick={handleGuardar}
            disabled={guardando || editPrecio <= 0 || !cartaValida({ cantidad: editCantidad, precioUnitario: editPrecio })}
          >
            {#if guardando}
              <span class="loading loading-spinner loading-xs"></span>
            {/if}
            Guardar
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>
<script lang="ts">
  import { onMount } from 'svelte'

  let { onSeleccionar } = $props<{
    onSeleccionar: (carta: { nombre: string; imagen: string; cardId: number; cantidad: number; precioUnitario: number; subtotal: number }) => void
  }>()

  let query = $state('')
  let resultados = $state<Array<{ name: string; images: { image_url_small: string }[]; id: number; type: string }>>([])
  let isLoading = $state(false)
  let error = $state('')
  let cartaSeleccionada = $state<{ name: string; images: { image_url_small: string }[]; id: number; type: string } | null>(null)
  let cantidad = $state(1)
  let precioUnitario = $state(0)

  let debounceTimer: ReturnType<typeof setTimeout>

  $effect(() => {
    query
    // Effect runs when query changes, triggering the debounce
    if (query.length < 2) {
      resultados = []
      cartaSeleccionada = null
      return
    }

    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      buscarCartas()
    }, 400)
  })

  async function buscarCartas() {
    if (query.length < 2) return

    isLoading = true
    error = ''

    try {
      const response = await fetch(
        `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${encodeURIComponent(query)}&num=10&offset=0`
      )
      if (!response.ok) throw new Error('Error en la búsqueda')
      const data = await response.json()
      resultados = data.data || []
    } catch (e: any) {
      error = e.message
      resultados = []
    } finally {
      isLoading = false
    }
  }

  function seleccionarCarta(carta: { name: string; images: { image_url_small: string }[]; id: number; type: string }) {
    cartaSeleccionada = carta
    cantidad = 1
    precioUnitario = 0
    resultados = []
    query = ''
  }

  function agregarCarta() {
    if (!cartaSeleccionada) return

    const subtotal = cantidad * precioUnitario
    onSeleccionar({
      nombre: cartaSeleccionada.name,
      imagen: cartaSeleccionada.images[0]?.image_url_small || '',
      cardId: cartaSeleccionada.id,
      cantidad,
      precioUnitario,
      subtotal
    })
    cartaSeleccionada = null
    cantidad = 1
    precioUnitario = 0
  }

  function cancelarSeleccion() {
    cartaSeleccionada = null
    cantidad = 1
    precioUnitario = 0
  }
</script>

<div class="relative">
  <div class="form-control">
    <label class="label" for="buscador-cartas">
      <span class="label-text font-bold">Buscar Carta Yu-Gi-Oh</span>
    </label>
    <input
      id="buscador-cartas"
      type="text"
      bind:value={query}
      placeholder="Escribe el nombre de la carta..."
      class="input input-bordered w-full"
    />
  </div>

  {#if isLoading}
    <div class="absolute z-10 mt-2 w-full bg-base-200 border border-base-300 rounded-lg shadow-lg p-4">
      <div class="flex justify-center">
        <span class="loading loading-spinner text-primary"></span>
      </div>
    </div>
  {/if}

  {#if error}
    <div class="alert alert-error mt-2 py-2 text-xs">
      <span>{error}</span>
    </div>
  {/if}

  {#if resultados.length > 0}
    <div class="absolute z-10 mt-2 w-full bg-base-200 border border-base-300 rounded-lg shadow-lg max-h-64 overflow-y-auto">
      {#each resultados as carta}
        <button
          class="flex items-center gap-3 w-full p-3 hover:bg-base-300 transition-colors border-b border-base-300 last:border-0"
          onclick={() => seleccionarCarta(carta)}
        >
          <img src={carta.images[0]?.image_url_small} alt={carta.name} class="w-12 h-16 object-cover rounded" />
          <div class="text-left">
            <p class="font-medium text-sm">{carta.name}</p>
            <p class="text-xs opacity-60">{carta.type}</p>
          </div>
        </button>
      {/each}
    </div>
  {/if}

  {#if cartaSeleccionada}
    <div class="mt-4 p-4 bg-base-300 rounded-lg border border-base-300">
      <div class="flex items-start gap-4 mb-4">
        <img src={cartaSeleccionada.images[0]?.image_url_small} alt={cartaSeleccionada.name} class="w-20 h-28 object-cover rounded" />
        <div>
          <h3 class="font-bold text-primary">{cartaSeleccionada.name}</h3>
          <p class="text-sm opacity-60">{cartaSeleccionada.type}</p>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-4">
        <div class="form-control">
          <label class="label" for="cantidad">
            <span class="label-text">Cantidad</span>
          </label>
          <input
            id="cantidad"
            type="number"
            bind:value={cantidad}
            min="1"
            class="input input-bordered w-full"
          />
        </div>

        <div class="form-control">
          <label class="label" for="precio">
            <span class="label-text">Precio Unitario ($)</span>
          </label>
          <input
            id="precio"
            type="number"
            bind:value={precioUnitario}
            min="0"
            step="0.01"
            class="input input-bordered w-full"
          />
        </div>
      </div>

      <div class="flex items-center justify-between mt-4 pt-4 border-t border-base-100">
        <div>
          <span class="text-sm opacity-60">Subtotal: </span>
          <span class="font-bold text-primary">${(cantidad * precioUnitario).toFixed(2)}</span>
        </div>
        <div class="flex gap-2">
          <button class="btn btn-ghost btn-sm" onclick={cancelarSeleccion}>Cancelar</button>
          <button class="btn btn-primary btn-sm" onclick={agregarCarta} disabled={precioUnitario <= 0}>Agregar</button>
        </div>
      </div>
    </div>
  {/if}
</div>
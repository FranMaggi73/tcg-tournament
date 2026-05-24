<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { page } from '$app/stores'
  import { goto } from '$app/navigation'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import { suscribirseAParticipantes, suscribirseACartasDeParticipante } from '$lib/services/pedidos_firestore'
  import type { Pedido, Participante, Carta, ResumenParticipante } from '$lib/types/pedidos'

  let id = $derived($page.params.id as string)
  let pedido = $state<Pedido | null>(null)
  let participantes = $state<Participante[]>([])
  let misCartas = $state<Carta[]>([])
  let cartasParticipantes = $state<Record<string, Carta[]>>({})
  let isLoading = $state(true)
  let errorMessage = $state('')

  let isCerrarModalOpen = $state(false)
  let isInvitarModalOpen = $state(false)
  let tracking = $state('')
  let courier = $state('')

  let unsubscribeParticipantes: (() => void) | null = null
  let unsubscribeMisCartas: (() => void) | null = null
  // FIX Bug 4: array para guardar TODAS las desuscripciones de cartas
  let unsubscribeCartasList: (() => void)[] = []

  let esOrganizador = $derived(pedido?.organizadorId === authStore.user?.uid)
  let totalPropiCartas = $derived(misCartas.reduce((sum, c) => sum + c.subtotal, 0))

  // FIX Bug 5: tipo declarado en la variable, no como genérico de $derived.by
  let resumenParticipantes: ResumenParticipante[] = $derived.by(() => {
    const resumen: ResumenParticipante[] = []
    if (!pedido || participantes.length === 0) return resumen
    const numParticipantes = participantes.length

    for (const p of participantes) {
      const cartas = cartasParticipantes[p.uid] || []
      const subtotalCartas = cartas.reduce((sum, c) => sum + c.subtotal, 0)
      const costoEnvioPropio = (pedido.costoEnvio ?? 0) / numParticipantes
      const total = subtotalCartas + (pedido.estado !== 'abierto' ? costoEnvioPropio : 0)

      resumen.push({ uid: p.uid, nombre: p.nombre, subtotalCartas, costoEnvioPropio, total })
    }

    return resumen
  })

  async function loadPedido() {
    try {
      isLoading = true
      // FIX Bug 1: el backend devuelve { pedido, participantes }, no el Pedido directamente
      const result = await pedidosApi.obtenerPedido(id) as { pedido: Pedido; participantes: Participante[] }
      pedido = result.pedido
    } catch (e: any) {
      errorMessage = e.message
    } finally {
      isLoading = false
    }
  }

  onMount(async () => {
    await waitForAuth()
    if (!authStore.user) {
      goto('/')
      return
    }

    await loadPedido()

    if (pedido) {
      unsubscribeParticipantes = suscribirseAParticipantes(id, (nuevosParticipantes) => {
        participantes = nuevosParticipantes

        for (const p of nuevosParticipantes) {
          // Solo suscribirse si aún no hay suscripción para este uid
          if (cartasParticipantes[p.uid] === undefined) {
            // Inicializar como array vacío para que el guard funcione correctamente
            cartasParticipantes[p.uid] = []
            const unsub = suscribirseACartasDeParticipante(id, p.uid, (cartas) => {
              cartasParticipantes[p.uid] = cartas
            })
            // FIX Bug 4: guardar en el array, no sobreescribir variable única
            unsubscribeCartasList.push(unsub)
          }
        }
      })

      unsubscribeMisCartas = suscribirseACartasDeParticipante(id, authStore.user.uid, (cartas) => {
        misCartas = cartas
      })
    }
  })

  onDestroy(() => {
    unsubscribeParticipantes?.()
    unsubscribeMisCartas?.()
    // FIX Bug 4: limpiar todas las suscripciones de cartas
    unsubscribeCartasList.forEach(fn => fn())
  })

  async function handleAgregarCarta(carta: {
    nombre: string; imagen: string; cardId: number
    cantidad: number; precioUnitario: number; subtotal: number
  }) {
    try {
      await pedidosApi.agregarCarta(id, {
        nombre: carta.nombre,
        imagen: carta.imagen,
        cardId: carta.cardId,
        cantidad: carta.cantidad,
        precioUnitario: carta.precioUnitario
      })
    } catch (e: any) {
      errorMessage = e.message
    }
  }

  async function handleEliminarCarta(cartaId: string) {
    try {
      await pedidosApi.eliminarCarta(id, cartaId)
    } catch (e: any) {
      errorMessage = e.message
    }
  }

  async function handleActualizarTracking() {
    try {
      await pedidosApi.actualizarTracking(id, tracking, courier)
      tracking = ''
      courier = ''
      loadPedido()
    } catch (e: any) {
      errorMessage = e.message
    }
  }

  async function handleMarcarEntregado() {
    try {
      await pedidosApi.marcarEntregado(id)
      loadPedido()
    } catch (e: any) {
      errorMessage = e.message
    }
  }

  function copiarLink() {
    if (!pedido) return
    const link = `${window.location.origin}/pedidos/${pedido.inviteCode}/join`
    navigator.clipboard.writeText(link)
    alert('¡Link copiado al portapapeles!')
  }
</script>

<div class="p-8 max-w-5xl mx-auto">
  {#if isLoading}
    <div class="flex justify-center py-20">
      <span class="loading loading-ring loading-lg text-primary"></span>
    </div>
  {:else if errorMessage}
    <div class="alert alert-error">
      <span>{errorMessage}</span>
    </div>
  {:else if pedido}
    <header class="flex justify-between items-center mb-8">
      <div>
        <h1 class="text-3xl font-bold text-primary">{pedido.nombre}</h1>
        <p class="text-base-content/60">Vendedor: {pedido.vendedor}</p>
      </div>
      <div class="badge badge-lg {
        pedido.estado === 'abierto' ? 'badge-success' :
        pedido.estado === 'cerrado' ? 'badge-warning' :
        pedido.estado === 'en_camino' ? 'badge-info' : 'badge-ghost'
      }">
        {pedido.estado}
      </div>
    </header>

    {#if pedido.estado === 'abierto'}
      <section class="mb-8">
        <div class="flex justify-between items-center mb-4">
          <h2 class="text-xl font-bold text-primary">Mis Cartas</h2>
          <p class="text-lg font-bold">Total: ${totalPropiCartas.toFixed(2)}</p>
        </div>

        {#if esOrganizador}
          <div class="flex gap-2 mb-4 flex-wrap">
            <button class="btn btn-outline btn-sm" onclick={copiarLink}>Copiar Link</button>
            <button class="btn btn-primary btn-sm" onclick={() => isInvitarModalOpen = true}>Invitar Amigos</button>
            <button class="btn btn-warning btn-sm" onclick={() => isCerrarModalOpen = true}>Cerrar Pedido</button>
          </div>
        {/if}

        <div class="divider"></div>

        <h3 class="text-lg font-bold mb-3">Buscador de Cartas</h3>
        {#await import('$lib/components/pedidos/BuscadorCartas.svelte') then mod}
          <mod.default onSeleccionar={handleAgregarCarta} />
        {/await}

        <div class="divider"></div>

        <h3 class="text-lg font-bold mb-3">Cartas Agregadas</h3>
        {#if misCartas.length === 0}
          <p class="opacity-50">Aun no has agregado cartas.</p>
        {:else}
          <div class="space-y-2">
            {#each misCartas as carta}
              {#await import('$lib/components/pedidos/CartaItem.svelte') then mod}
                <mod.default {carta} puedeEliminar={true} onEliminar={() => handleEliminarCarta(carta.id)} />
              {/await}
            {/each}
          </div>
        {/if}
      </section>

      <section>
        <h2 class="text-xl font-bold text-primary mb-4">Participantes</h2>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {#each resumenParticipantes as resumen}
            {#await import('$lib/components/pedidos/ResumenParticipante.svelte') then mod}
              <mod.default nombre={resumen.nombre} subtotalCartas={resumen.subtotalCartas} />
            {/await}
          {/each}
        </div>
      </section>

    {:else if pedido.estado === 'cerrado' || pedido.estado === 'en_camino' || pedido.estado === 'entregado'}
      <section class="mb-8">
        <h2 class="text-xl font-bold text-primary mb-4">Resumen de Pedido</h2>

        {#if esOrganizador && !pedido.tracking}
          <div class="card bg-base-300 mb-4">
            <div class="card-body">
              <h3 class="font-bold mb-2">Cargar Tracking</h3>
              <div class="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  bind:value={tracking}
                  placeholder="Numero de tracking"
                  class="input input-bordered w-full"
                />
                <select bind:value={courier} class="select select-bordered w-full">
                  <option value="">Seleccionar courier</option>
                  <option>Andreani</option>
                  <option>Correo Argentino</option>
                  <option>OCA</option>
                  <option>Otro</option>
                </select>
              </div>
              <button class="btn btn-primary btn-sm mt-2" onclick={handleActualizarTracking}>Guardar Tracking</button>
            </div>
          </div>
        {/if}

        {#if esOrganizador && pedido.estado !== 'entregado'}
          <button class="btn btn-success mb-4" onclick={handleMarcarEntregado}>Marcar como Entregado</button>
        {/if}

        {#if pedido.tracking}
          <div class="alert alert-info mb-4">
            <span>Tracking: {pedido.tracking} — {pedido.courier}</span>
          </div>
        {/if}

        <table class="table table-zebra w-full">
          <thead>
            <tr>
              <th>Participante</th>
              <th>Cartas</th>
              <th>Envío</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {#each resumenParticipantes as resumen}
              <tr>
                <td>{resumen.nombre}</td>
                <td>${resumen.subtotalCartas.toFixed(2)}</td>
                <td>${resumen.costoEnvioPropio.toFixed(2)}</td>
                <td class="font-bold">${resumen.total.toFixed(2)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/if}

    {#if isCerrarModalOpen}
      {#await import('$lib/components/pedidos/CerrarPedidoModal.svelte') then mod}
        <mod.default pedidoId={id} onClose={() => { isCerrarModalOpen = false; loadPedido() }} />
      {/await}
    {/if}

    {#if isInvitarModalOpen && pedido}
      {#await import('$lib/components/pedidos/InvitarAmigosModal.svelte') then mod}
        <mod.default {pedido} onClose={() => isInvitarModalOpen = false} />
      {/await}
    {/if}
  {/if}
</div>
<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { page } from '$app/stores'
  import { goto } from '$app/navigation'
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte'
  import { pedidosApi } from '$lib/services/pedidos_api'
  import { suscribirseAPedido, suscribirseAParticipantes, suscribirseACartasDeParticipante } from '$lib/services/pedidos_firestore'
  import { abonoEscrito, resumir } from '$lib/pedidos/calculos'
  import { db } from '$lib/services/firebase'
  import { getDocs, collection } from 'firebase/firestore'
  import type { Pedido, Participante, Carta, ResumenParticipante } from '$lib/types/pedidos'

  let id = $derived($page.params.id as string)
  let pedido = $state<Pedido | null>(null)
  let participantes = $state<Participante[]>([])
  let misCartas = $state<Carta[]>([])
  let cartasParticipantes = $state<Record<string, Carta[]>>({})
  let isLoading = $state(true)
  let errorMessage = $state('')
  let actionError = $state('')
  let isSaliendo = $state(false)
  let isReabriendo = $state(false)
  let isBorrando = $state(false)
  let snackbar = $state<{ mensaje: string; tipo: 'success' | 'error' } | null>(null)
  let snackbarTimer: ReturnType<typeof setTimeout>

  let isCerrarModalOpen = $state(false)
  let isInvitarModalOpen = $state(false)
  let tracking = $state('')
  let courier = $state('')

  // Track collapse state per participant
  let expandedParticipants = $state<Record<string, boolean>>({})
  // Track abono edit state per participant (valor en edición)
  let abonoEdits = $state<Record<string, string>>({})
  // Track saving state per participant abono
  let abonoSaving = $state<Record<string, boolean>>({})

  const cargandoCartas = new Set<string>()
  let unsubscribePedido: (() => void) | null = null
  let unsubscribeParticipantes: (() => void) | null = null
  let unsubscribeMisCartas: (() => void) | null = null

  let esOrganizador = $derived(pedido?.organizadorId === authStore.user?.uid)
  let totalPropiCartas = $derived(misCartas.reduce((sum, c) => sum + c.subtotal, 0))

  let resumenParticipantes: ResumenParticipante[] = $derived(
    pedido ? resumir(pedido, participantes, cartasParticipantes) : []
  )

  function mostrarSnackbar(mensaje: string, tipo: 'success' | 'error') {
    clearTimeout(snackbarTimer)
    snackbar = { mensaje, tipo }
    snackbarTimer = setTimeout(() => { snackbar = null }, 3000)
  }

  /** Lee las cartas de los demás. Las propias llegan solas por la suscripción. */
  async function cargarCartasAjenas(lista: Participante[]) {
    const uid = authStore.user?.uid
    await Promise.all(lista.filter(p => p.uid !== uid).map(async (p) => {
      if (cargandoCartas.has(p.uid)) return
      cargandoCartas.add(p.uid)
      try {
        const snap = await getDocs(collection(db, `pedidos/${id}/participantes/${p.uid}/cartas`))
        cartasParticipantes[p.uid] = snap.docs.map(d => ({ ...d.data(), id: d.id } as Carta))
      } catch {
        actionError = `No se pudieron leer las cartas de ${p.nombre}. Los totales pueden estar incompletos: recargá la página.`
      } finally {
        cargandoCartas.delete(p.uid)
      }
    }))
  }

  function recibirPedido(nuevo: Pedido | null) {
    if (!nuevo) {
      pedido = null
      errorMessage = 'Este pedido ya no existe.'
      isLoading = false
      return
    }
    const estadoAnterior = pedido?.estado
    const primeraVez = pedido === null
    pedido = nuevo
    isLoading = false

    // Al cerrarse, los montos tienen que salir de las cartas definitivas.
    if (estadoAnterior && estadoAnterior !== nuevo.estado) cargarCartasAjenas(participantes)

    if (primeraVez && !nuevo.borrando && nuevo.organizadorId === authStore.user?.uid) {
      // Quedó trabado si la página se cerró en medio de un cierre.
      if (nuevo.congelado) pedidosApi.descongelar(id).catch(() => {})
      if (nuevo.estado === 'abierto') pedidosApi.asegurarCodigo(nuevo).catch(() => {})
    }
  }

  onMount(async () => {
    await waitForAuth()
    if (!authStore.user) {
      goto('/')
      return
    }

    unsubscribePedido = suscribirseAPedido(id, recibirPedido, () => {
      pedido = null
      errorMessage = 'No participás en este pedido, o ya no existe.'
      isLoading = false
    })

    unsubscribeParticipantes = suscribirseAParticipantes(id, (nuevosParticipantes) => {
      participantes = nuevosParticipantes
      cargarCartasAjenas(nuevosParticipantes.filter(p => cartasParticipantes[p.uid] === undefined))
    })

    unsubscribeMisCartas = suscribirseACartasDeParticipante(id, authStore.user.uid, (cartas) => {
      misCartas = cartas
      if (authStore.user?.uid) {
        cartasParticipantes[authStore.user.uid] = cartas
      }
    })
  })

  onDestroy(() => {
    unsubscribePedido?.()
    unsubscribeParticipantes?.()
    unsubscribeMisCartas?.()
  })

  // ── Cartas ───────────────────────────────────────────────────────────────────

  async function handleAgregarCarta(carta: {
    nombre: string; imagen: string; cardId: number
    cantidad: number; precioUnitario: number; subtotal: number; rareza: string
  }) {
    actionError = ''
    try {
      await pedidosApi.agregarCarta(id, {
        nombre: carta.nombre,
        imagen: carta.imagen,
        cardId: carta.cardId,
        cantidad: carta.cantidad,
        precioUnitario: carta.precioUnitario,
        rareza: carta.rareza
      })
    } catch (e: any) {
      actionError = e.message
    }
  }

  async function handleEditarCarta(cartaId: string, cambios: {
    cantidad: number; precioUnitario: number; rareza: string
  }) {
    actionError = ''
    const carta = misCartas.find(c => c.id === cartaId)
    if (!carta) return
    try {
      await pedidosApi.editarCarta(id, cartaId, {
        nombre: carta.nombre,
        imagen: carta.imagen,
        cardId: carta.cardId,
        cantidad: cambios.cantidad,
        precioUnitario: cambios.precioUnitario,
        rareza: cambios.rareza
      })
    } catch (e: any) {
      actionError = e.message
      throw e
    }
  }

  async function handleEliminarCarta(cartaId: string) {
    actionError = ''
    try {
      await pedidosApi.eliminarCarta(id, cartaId)
    } catch (e: any) {
      actionError = e.message
    }
  }

  // ── Estado del pedido ─────────────────────────────────────────────────────────

  async function handleActualizarTracking() {
    actionError = ''
    try {
      await pedidosApi.actualizarTracking(id, tracking, courier)
      tracking = ''
      courier = ''
    } catch (e: any) {
      actionError = e.message
    }
  }

  async function handleToggleListo() {
    const yo = participantes.find(p => p.uid === authStore.user?.uid)
    if (!yo) return
    try {
        await pedidosApi.actualizarListo(id, !yo.listo)
    } catch (e: any) {
        actionError = e.message
    }
  }

  async function handleMarcarEntregado() {
    actionError = ''
    try {
      const { avisosFallidos } = await pedidosApi.marcarEntregado(id)
      if (avisosFallidos > 0) actionError = `Quedó entregado, pero no se pudo avisar a ${avisosFallidos} participante(s). Avisales vos.`
    } catch (e: any) {
      actionError = e.message
    }
  }

  async function handleReabrir() {
    if (!confirm('¿Reabrir el pedido? Se restablecerá a estado "abierto" y podrán agregarse cartas nuevamente.')) return
    isReabriendo = true
    actionError = ''
    try {
      await pedidosApi.reabrirPedido(id)
    } catch (e: any) {
      actionError = e.message
    } finally {
      isReabriendo = false
    }
  }

  async function handleTerminarDeBorrar() {
    isBorrando = true
    actionError = ''
    try {
      await pedidosApi.eliminarPedido(id)
      goto('/pedidos')
    } catch (e: any) {
      actionError = e.message
    } finally {
      isBorrando = false
    }
  }

  async function handleSalir() {
    if (!confirm('¿Seguro que querés salir del pedido? Se eliminarán todas tus cartas cargadas.')) return
    isSaliendo = true
    actionError = ''
    try {
      await pedidosApi.salirDePedido(id)
      goto('/pedidos')
    } catch (e: any) {
      actionError = e.message
    } finally {
      isSaliendo = false
    }
  }

  function copiarLink() {
    if (!pedido) return
    const link = `${window.location.origin}/pedidos/${pedido.inviteCode}/join`
    navigator.clipboard.writeText(link)
    alert('¡Link copiado al portapapeles!')
  }

  // ── Abonos ────────────────────────────────────────────────────────────────────

  async function handleGuardarAbono(uid: string) {
    const escrito = abonoEdits[uid]
    const actual = participantes.find(p => p.uid === uid)?.abono ?? 0
    const valor = abonoEscrito(escrito, actual)
    if (valor === null) {
      mostrarSnackbar('Poné un abono válido: 0 o más', 'error')
      return
    }
    if (valor === actual) {
      delete abonoEdits[uid]
      mostrarSnackbar('El abono ya estaba guardado', 'success')
      return
    }
    abonoSaving[uid] = true
    try {
      await pedidosApi.actualizarAbono(id, uid, valor)
      // Si mientras tanto se escribió otro número, se conserva.
      if (abonoEdits[uid] === escrito) delete abonoEdits[uid]
      mostrarSnackbar('Abono actualizado', 'success')
    } catch (e: any) {
      mostrarSnackbar(e.message ?? 'Error al actualizar el abono', 'error')
    } finally {
      abonoSaving[uid] = false
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  function toggleParticipant(uid: string) {
    expandedParticipants[uid] = !expandedParticipants[uid]
  }
</script>

<div class="p-4 sm:p-8 max-w-5xl mx-auto">
  {#if isLoading}
    <div class="flex justify-center py-20">
      <span class="loading loading-ring loading-lg text-primary"></span>
    </div>
  {:else if errorMessage}
    <div class="alert alert-error">
      <span>{errorMessage}</span>
    </div>
  {:else if pedido?.borrando}
    <a href="/pedidos" class="text-xs opacity-50 hover:opacity-80 mb-1 inline-block">← Volver a Pedidos</a>
    <h1 class="text-2xl sm:text-3xl font-bold text-primary mb-6">{pedido.nombre}</h1>
    {#if actionError}
      <div class="alert alert-error mb-4 py-2 text-sm">
        <span>{actionError}</span>
      </div>
    {/if}
    <div class="alert alert-warning">
      {#if esOrganizador}
        <span>Este pedido se está borrando y ya no se puede usar. Si el borrado se cortó, terminalo desde acá.</span>
        <button class="btn btn-error btn-sm" onclick={handleTerminarDeBorrar} disabled={isBorrando}>
          {#if isBorrando}
            <span class="loading loading-spinner loading-xs"></span>
          {/if}
          Terminar de borrar
        </button>
      {:else}
        <span>El organizador está borrando este pedido. Ya no se puede usar.</span>
      {/if}
    </div>
  {:else if pedido}
    <header class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mb-6">
      <div>
        <a href="/pedidos" class="text-xs opacity-50 hover:opacity-80 mb-1 inline-block">← Volver a Pedidos</a>
        <h1 class="text-2xl sm:text-3xl font-bold text-primary">{pedido.nombre}</h1>
        <p class="text-base-content/60">Vendedor: {pedido.vendedor}</p>
      </div>
      <div class="flex flex-row flex-wrap items-center gap-2">
        {#if pedido.estado === 'abierto' && !esOrganizador && participantes.some(p => p.uid === authStore.user?.uid)}
          <button
            class="btn btn-error btn-outline btn-xs gap-1"
            onclick={handleSalir}
            disabled={isSaliendo}
          >
            {#if isSaliendo}
              <span class="loading loading-spinner loading-xs"></span>
            {:else}
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Salir del pedido
            {/if}
          </button>
        {/if}

        <!-- Reabrir solo desde estado cerrado -->
        {#if pedido.estado === 'cerrado' && esOrganizador}
          <button
            class="btn btn-outline btn-sm gap-1"
            onclick={handleReabrir}
            disabled={isReabriendo}
          >
            {#if isReabriendo}
              <span class="loading loading-spinner loading-xs"></span>
            {:else}
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Reabrir Pedido
            {/if}
          </button>
        {/if}

        <div class="badge badge-md {
          pedido.estado === 'abierto' ? 'badge-success' :
          pedido.estado === 'cerrado' ? 'badge-warning' :
          pedido.estado === 'en_camino' ? 'badge-info' : 'badge-ghost'
        }">
          {pedido.estado}
        </div>
      </div>
    </header>

    {#if actionError}
      <div class="alert alert-error mb-4 py-2 text-sm">
        <span>{actionError}</span>
      </div>
    {/if}

    <!-- ── ESTADO: ABIERTO ──────────────────────────────────────────────────── -->
    {#if pedido.estado === 'abierto'}
      {#if esOrganizador}
        <div class="flex gap-2 mb-6 flex-wrap">
          <button class="btn btn-outline btn-sm flex-1 sm:flex-none" onclick={copiarLink}>
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            Copiar Link
          </button>
          <button class="btn btn-primary btn-sm flex-1 sm:flex-none" onclick={() => isInvitarModalOpen = true}>
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Invitar Amigos
          </button>
          <button class="btn btn-warning btn-sm flex-1 sm:flex-none" onclick={() => isCerrarModalOpen = true}>
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            Cerrar Pedido
          </button>
        </div>
      {/if}

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <!-- Mis cartas -->
        <section>
          <div class="flex justify-between items-center mb-4">
            <h2 class="text-xl font-bold text-primary">Mis Cartas</h2>
            <div class="text-right">
              <span class="text-xs opacity-60">{misCartas.length} carta{misCartas.length !== 1 ? 's' : ''}</span>
              <p class="font-bold text-primary">${totalPropiCartas.toFixed(2)}</p>
            </div>
          </div>

          {#await import('$lib/components/pedidos/BuscadorCartas.svelte') then mod}
            <mod.default onSeleccionar={handleAgregarCarta} />
          {/await}

          <div class="divider my-4"></div>

          {#if misCartas.length === 0}
            <p class="text-center opacity-50 italic text-sm py-4">Aún no agregaste cartas.</p>
          {:else}
            <div class="space-y-2">
              {#each misCartas as carta (carta.id)}
                {#await import('$lib/components/pedidos/CartaItem.svelte') then mod}
                  <mod.default
                    {carta}
                    puedeEditar={true}
                    onEliminar={() => handleEliminarCarta(carta.id)}
                    onGuardar={(cambios) => handleEditarCarta(carta.id, cambios)}
                  />
                {/await}
              {/each}
            </div>
          {/if}
        </section>

        <!-- Participantes -->
        <section>
          <h2 class="text-xl font-bold text-primary mb-4">
            Participantes ({participantes.length})
          </h2>

          <div class="space-y-2">
            {#each participantes as p (p.uid)}
              {@const esMio = p.uid === authStore.user?.uid}
              {@const cartasDeP = cartasParticipantes[p.uid] || []}
              {@const subtotalP = cartasDeP.reduce((s, c) => s + c.subtotal, 0)}
              {@const isExpanded = expandedParticipants[p.uid] ?? false}
              <div class="flex items-center gap-2 shrink-0 text-right ml-2">
                  <!-- Indicador visible para todos -->
                  <span class="badge badge-xs {p.listo ? 'badge-success' : 'badge-ghost'}">
                      {p.listo ? '✓ Listo' : 'Pendiente'}
                  </span>

                  <!-- Botón solo para el propio participante -->
                  {#if p.uid === authStore.user?.uid}
                      <button
                          class="btn btn-xs {p.listo ? 'btn-ghost' : 'btn-success'}"
                          onclick={handleToggleListo}
                      >
                          {p.listo ? 'Desmarcar' : 'Marcar listo'}
                      </button>
                  {/if}
              </div>
              <div class="bg-base-300 rounded-lg border border-base-300 overflow-hidden">
                <button
                  class="flex items-center justify-between w-full px-3 sm:px-4 py-3 hover:bg-base-200 transition-colors text-left"
                  onclick={() => toggleParticipant(p.uid)}
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      class="h-4 w-4 shrink-0 text-base-content/40 transition-transform {isExpanded ? 'rotate-90' : ''}"
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
                    >
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                    <span class="font-medium text-sm truncate">
                      {p.nombre}
                      {#if esMio}<span class="badge badge-primary badge-xs ml-1">Yo</span>{/if}
                    </span>
                  </div>
                  <div class="flex items-center gap-2 shrink-0 text-right ml-2">
                    <span class="text-xs opacity-50 hidden sm:inline">{cartasDeP.length} carta{cartasDeP.length !== 1 ? 's' : ''}</span>
                    <span class="font-bold text-primary text-sm">${subtotalP.toFixed(2)}</span>
                  </div>
                </button>

                <!-- Abono (solo organizador, cuando hay cartas o un abono que quizá haya que devolver) -->
                {#if esOrganizador && !esMio && (cartasDeP.length > 0 || p.abono > 0)}
                  <div class="px-3 sm:px-4 pb-2 pt-0 flex items-center gap-2 border-t border-base-100">
                    <span class="text-xs text-base-content/50 shrink-0">Abonó:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      class="input input-xs input-bordered w-24"
                      value={abonoEdits[p.uid] ?? p.abono ?? 0}
                      oninput={(e) => { abonoEdits[p.uid] = (e.target as HTMLInputElement).value }}
                    />
                    <span class="text-xs text-base-content/50">/ ${subtotalP.toFixed(2)}</span>
                    <button
                      class="btn btn-xs btn-primary ml-auto"
                      onclick={() => handleGuardarAbono(p.uid)}
                      disabled={abonoSaving[p.uid]}
                    >
                      {#if abonoSaving[p.uid]}
                        <span class="loading loading-spinner loading-xs"></span>
                      {:else}
                        Guardar
                      {/if}
                    </button>
                  </div>
                {/if}

                {#if isExpanded}
                  <div class="border-t border-base-100 px-3 sm:px-4 py-3 space-y-2">
                    {#if cartasDeP.length === 0}
                      <p class="text-xs opacity-50 italic text-center py-2">Sin cartas cargadas.</p>
                    {:else}
                      {#each cartasDeP as carta (carta.id)}
                        <div class="flex items-center gap-3 py-2 border-b border-base-100 last:border-0">
                          <img src={carta.imagen} alt={carta.nombre} class="w-8 h-11 object-cover rounded shadow shrink-0" />
                          <div class="flex-1 min-w-0">
                            <p class="text-xs font-medium truncate">{carta.nombre}</p>
                            <div class="flex items-center gap-1 mt-0.5 flex-wrap">
                              <span class="text-xs opacity-50">{carta.cantidad} x ${carta.precioUnitario.toFixed(2)}</span>
                              {#if carta.rareza && carta.rareza !== 'Sin especificar'}
                                <span class="badge badge-xs badge-ghost">{carta.rareza}</span>
                              {/if}
                            </div>
                          </div>
                          <span class="text-xs font-bold text-primary shrink-0">${carta.subtotal.toFixed(2)}</span>
                        </div>
                      {/each}
                      <div class="flex justify-between pt-2 text-xs font-bold">
                        <span>Total cartas:</span>
                        <span class="text-primary">${subtotalP.toFixed(2)}</span>
                      </div>
                    {/if}
                  </div>
                {/if}
              </div>
            {/each}

            {#if participantes.length === 0}
              <p class="opacity-50 italic text-sm text-center py-4">No hay participantes aún.</p>
            {/if}
          </div>
        </section>
      </div>

    <!-- ── ESTADO: CERRADO / EN CAMINO / ENTREGADO ──────────────────────────── -->
    {:else}
      <section class="mb-6 sm:mb-8">
        <h2 class="text-xl font-bold text-primary mb-4">Resumen del Pedido</h2>

        {#if esOrganizador && !pedido.tracking && pedido.estado !== 'entregado'}
          <div class="card bg-base-300 mb-6 border border-base-300">
            <div class="card-body py-4 px-3 sm:px-6">
              <h3 class="font-bold mb-3">Cargar Tracking</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input type="text" bind:value={tracking} placeholder="Número de tracking" class="input input-bordered w-full" />
                <select bind:value={courier} class="select select-bordered w-full">
                  <option value="">Seleccionar courier</option>
                  <option>Andreani</option>
                  <option>Correo Argentino</option>
                  <option>OCA</option>
                  <option>Otro</option>
                </select>
              </div>
              <button class="btn btn-primary btn-sm mt-3 w-full sm:w-fit" onclick={handleActualizarTracking}>
                Guardar Tracking
              </button>
            </div>
          </div>
        {/if}

        {#if pedido.tracking}
          <div class="alert alert-info mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10l2-2m0 0h10m-10 0l2 2m8-2h2" />
            </svg>
            <span class="text-sm"><strong>{pedido.courier}</strong> · Tracking: <code class="font-mono break-all">{pedido.tracking}</code></span>
          </div>
        {/if}

        {#if esOrganizador && pedido.estado !== 'entregado'}
          <button class="btn btn-success w-full sm:w-auto mb-6" onclick={handleMarcarEntregado}>
            ✓ Marcar como Entregado
          </button>
        {/if}

        <!-- Tabla resumen con abono y restante -->
        <div class="-mx-4 sm:mx-0 overflow-x-auto rounded-none sm:rounded-lg border-y sm:border border-base-300 mb-6">
          <table class="table table-zebra w-full">
            <thead>
              <tr>
                <th>Participante</th>
                <th class="text-right">Cartas</th>
                <th class="text-right">Envío</th>
                <th class="text-right">Total</th>
                <th class="text-right">Abonado</th>
                <th class="text-right font-bold">Restante</th>
                {#if esOrganizador && pedido.estado !== 'entregado'}
                  <th></th>
                {/if}
              </tr>
            </thead>
            <tbody>
              {#each resumenParticipantes as resumen (resumen.uid)}
                <tr class="{resumen.restante === 0 && (resumen.total > 0 || resumen.abono === 0) ? 'opacity-60' : ''}">
                  <td class="max-w-[100px] sm:max-w-none">
                    <span class="block truncate">{resumen.nombre}</span>
                    {#if resumen.uid === authStore.user?.uid}
                      <span class="badge badge-primary badge-xs">Yo</span>
                    {/if}
                    {#if resumen.total === 0 && resumen.abono > 0}
                      <span class="badge badge-warning badge-xs ml-1">Sin cartas: devolver</span>
                    {:else if resumen.restante === 0}
                      <span class="badge badge-success badge-xs ml-1">✓ Pagado</span>
                    {/if}
                  </td>
                  <td class="text-right">${resumen.subtotalCartas.toFixed(2)}</td>
                  <td class="text-right">${resumen.costoEnvioPropio.toFixed(2)}</td>
                  <td class="text-right">${resumen.total.toFixed(2)}</td>
                  <td class="text-right text-success">${resumen.abono.toFixed(2)}</td>
                  <td class="text-right font-bold {resumen.restante > 0 ? 'text-error' : 'text-success'}">
                    ${resumen.restante.toFixed(2)}
                  </td>
                  {#if esOrganizador && pedido.estado !== 'entregado'}
                    <td class="text-right">
                      <!-- Input abono inline -->
                      <div class="flex items-center gap-1 justify-end">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          class="input input-xs input-bordered w-20 text-right"
                          value={abonoEdits[resumen.uid] ?? resumen.abono}
                          oninput={(e) => { abonoEdits[resumen.uid] = (e.target as HTMLInputElement).value }}
                        />
                        <button
                          class="btn btn-xs btn-outline"
                          onclick={() => handleGuardarAbono(resumen.uid)}
                          disabled={abonoSaving[resumen.uid]}
                          title="Guardar abono"
                        >
                          {#if abonoSaving[resumen.uid]}
                            <span class="loading loading-spinner loading-xs"></span>
                          {:else}
                            ✓
                          {/if}
                        </button>
                      </div>
                    </td>
                  {/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <!-- Detalle por participante (collapsable) -->
        <div class="space-y-2">
          <h3 class="font-bold text-base-content/70 mb-3 text-sm uppercase tracking-wide">Detalle de cartas</h3>
          {#each participantes as p (p.uid)}
            {@const cartasDeP = cartasParticipantes[p.uid] || []}
            {@const isExpanded = expandedParticipants[p.uid] ?? false}

            <div class="bg-base-300 rounded-lg border border-base-300 overflow-hidden">
              <button
                class="flex items-center justify-between w-full px-3 sm:px-4 py-3 hover:bg-base-200 transition-colors text-left"
                onclick={() => toggleParticipant(p.uid)}
              >
                <div class="flex items-center gap-2 min-w-0">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    class="h-4 w-4 shrink-0 text-base-content/40 transition-transform {isExpanded ? 'rotate-90' : ''}"
                    fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <span class="font-medium text-sm truncate">{p.nombre}</span>
                </div>
                <span class="text-xs opacity-50 shrink-0 ml-2">{cartasDeP.length} carta{cartasDeP.length !== 1 ? 's' : ''}</span>
              </button>

              {#if isExpanded}
                <div class="border-t border-base-100 px-3 sm:px-4 py-3 space-y-2">
                  {#if cartasDeP.length === 0}
                    <p class="text-xs opacity-50 italic text-center py-2">Sin cartas.</p>
                  {:else}
                    {#each cartasDeP as carta (carta.id)}
                      <div class="flex items-center gap-3 py-2 border-b border-base-100 last:border-0">
                        <img src={carta.imagen} alt={carta.nombre} class="w-8 h-11 object-cover rounded shadow shrink-0" />
                        <div class="flex-1 min-w-0">
                          <p class="text-xs font-medium truncate">{carta.nombre}</p>
                          <div class="flex items-center gap-1 mt-0.5 flex-wrap">
                            <span class="text-xs opacity-50">{carta.cantidad} x ${carta.precioUnitario.toFixed(2)}</span>
                            {#if carta.rareza && carta.rareza !== 'Sin especificar'}
                              <span class="badge badge-xs badge-ghost">{carta.rareza}</span>
                            {/if}
                          </div>
                        </div>
                        <span class="text-xs font-bold text-primary shrink-0">${carta.subtotal.toFixed(2)}</span>
                      </div>
                    {/each}
                  {/if}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if isCerrarModalOpen}
      {#await import('$lib/components/pedidos/CerrarPedidoModal.svelte') then mod}
        <mod.default pedidoId={id} {participantes} onClose={() => { isCerrarModalOpen = false }} />
      {/await}
    {/if}

    {#if isInvitarModalOpen && pedido}
      {#await import('$lib/components/pedidos/InvitarAmigosModal.svelte') then mod}
        <mod.default {pedido} onClose={() => isInvitarModalOpen = false} />
      {/await}
    {/if}
  {/if}
  {#if snackbar}
    <div
      class="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl shadow-xl text-sm font-medium flex items-center gap-2 transition-all
        {snackbar.tipo === 'success' ? 'bg-success text-success-content' : 'bg-error text-error-content'}"
    >
      {#if snackbar.tipo === 'success'}
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      {:else}
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      {/if}
      {snackbar.mensaje}
    </div>
  {/if}
</div>
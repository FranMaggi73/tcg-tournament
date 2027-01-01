<script lang="ts">
  import { onMount } from 'svelte'
  import { friendshipApi } from '$lib/services/friends'
  import { authStore } from '$lib/stores/auth.svelte'
  import { resolveUserProfiles } from '$lib/services/user'
  import { invitarAPedido } from '$lib/services/notifications'
  import type { Friendship } from '$lib/types/firebase'
  import type { Pedido } from '$lib/types/pedidos'

  let { pedido, onClose } = $props<{
    pedido: Pedido
    onClose: () => void
  }>()

  interface FriendProfile {
    displayName: string
    photoURL: string | null
  }

  let friends = $state<Friendship[]>([])
  let friendProfiles = $state<Record<string, FriendProfile | null>>({})
  let selectedFriendIds = $state<string[]>([])
  let isLoading = $state(true)
  let isSending = $state(false)
  let errorMessage = $state('')
  let loadFailed = $state(false)
  let successCount = $state(0)

  async function loadFriends() {
    try {
      isLoading = true
      loadFailed = false
      const result = await friendshipApi.getFriends()
      friends = result ?? []
      const uids = friends.map(f =>
        f.user1Id === authStore.user?.uid ? f.user2Id : f.user1Id
      )
      const resolved = await resolveUserProfiles(uids)
      friendProfiles = resolved as Record<string, FriendProfile | null>
    } catch (e: any) {
      loadFailed = true
      errorMessage = e.message?.includes('fetch')
        ? 'No se pudo conectar al servidor.'
        : 'Error cargando amigos: ' + e.message
    } finally {
      isLoading = false
    }
  }

  onMount(loadFriends)

  async function handleSend() {
    if (selectedFriendIds.length === 0) return
    isSending = true
    errorMessage = ''
    try {
      const senderId = authStore.user?.uid
      if (!senderId) throw new Error('Usuario no autenticado')
      const organizadorNombre = authStore.user?.displayName || 'Organizador'

      const elegidos = friends.filter(f => selectedFriendIds.includes(getFriendUid(f)))
      const resultados = await Promise.allSettled(
        elegidos.map(f => invitarAPedido(getFriendUid(f), f.id, pedido, organizadorNombre))
      )
      const fallidos = elegidos.filter((_, i) => resultados[i].status === 'rejected')
      if (fallidos.length > 0) {
        // Quedan marcados solo los que fallaron.
        selectedFriendIds = fallidos.map(getFriendUid)
        const motivo = resultados.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason
        const nombres = fallidos.map(f => friendProfiles[getFriendUid(f)]?.displayName || 'Usuario').join(', ')
        throw new Error(`${nombres}: ${motivo?.message}`)
      }
      successCount = elegidos.length
      setTimeout(onClose, 1200)
    } catch (e: any) {
      errorMessage = 'No se pudo invitar a ' + e.message
    } finally {
      isSending = false
    }
  }

  function toggleFriend(uid: string) {
    selectedFriendIds = selectedFriendIds.includes(uid)
      ? selectedFriendIds.filter(id => id !== uid)
      : [...selectedFriendIds, uid]
  }

  function getFriendUid(f: Friendship) {
    return f.user1Id === authStore.user?.uid ? f.user2Id : f.user1Id
  }

  async function copiarLink() {
    const link = `${window.location.origin}/pedidos/${pedido.inviteCode}/join`
    await navigator.clipboard.writeText(link)
    alert('¡Link copiado!')
  }

  function initials(name: string) {
    return name.trim().charAt(0).toUpperCase() || '?'
  }
</script>

<!-- Backdrop: sin backdrop-blur (muy costoso en mobile) -->
<div
  class="fixed inset-0 z-40 bg-black/65"
  role="button"
  tabindex="-1"
  onclick={onClose}
  onkeydown={(e) => e.key === 'Escape' && onClose()}
></div>

<!-- Modal -->
<div class="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
  <div class="w-full max-w-sm bg-base-200 border border-base-300 rounded-xl shadow-2xl pointer-events-auto flex flex-col" style="max-height: 90vh">

    <!-- Header -->
    <div class="flex items-center justify-between px-5 pt-5 pb-4 border-b border-base-300 shrink-0">
      <div>
        <h3 class="text-base font-bold">Invitar Amigos</h3>
        <p class="text-xs text-base-content/50 mt-0.5">Pedido: <span class="text-primary font-medium">{pedido.nombre}</span></p>
      </div>
      <button class="btn btn-ghost btn-sm btn-circle" onclick={onClose}>
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <!-- Copy link -->
    <div class="px-5 pt-4 shrink-0">
      <button
        class="flex items-center gap-2 w-full px-3 py-2.5 bg-base-300 hover:bg-base-100 border border-base-300 rounded-lg text-sm"
        style="transition: background-color 0.12s"
        onclick={copiarLink}
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
        <span class="flex-1 text-left text-base-content/60 text-xs">Copiar link de invitación</span>
      </button>
    </div>

    <!-- Divider -->
    <div class="px-5 pt-3 shrink-0">
      <div class="flex items-center gap-3">
        <div class="flex-1 h-px bg-base-300"></div>
        <span class="text-xs text-base-content/30">o directo</span>
        <div class="flex-1 h-px bg-base-300"></div>
      </div>
    </div>

    <!-- Friends list -->
    <div class="flex-1 overflow-y-auto px-5 py-3 min-h-0">
      {#if isLoading}
        <div class="flex justify-center items-center py-10">
          <span class="loading loading-ring loading-md text-primary"></span>
        </div>

      {:else if loadFailed}
        <div class="text-center py-8">
          <p class="text-sm text-error/80 mb-3">{errorMessage}</p>
          <button class="btn btn-outline btn-sm" onclick={loadFriends}>Reintentar</button>
        </div>

      {:else if friends.length === 0}
        <div class="text-center py-10">
          <p class="text-2xl mb-2">🤝</p>
          <p class="text-sm text-base-content/50 mb-3">No tenés amigos aceptados aún.</p>
          <a href="/profile" class="btn btn-sm btn-outline btn-primary" onclick={onClose}>Agregar amigos</a>
        </div>

      {:else}
        <div class="space-y-1">
          {#each friends as friend (friend.id)}
            {@const friendUid = getFriendUid(friend)}
            {@const profile = friendProfiles[friendUid]}
            {@const isSelected = selectedFriendIds.includes(friendUid)}
            {@const name = profile?.displayName || 'Usuario'}

            <button
              class="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-left border {isSelected ? 'bg-primary/15 border-primary/40' : 'hover:bg-base-300 border-transparent'}"
              style="transition: background-color 0.1s"
              onclick={() => toggleFriend(friendUid)}
            >
              <div class="shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center {isSelected ? 'bg-primary border-primary' : 'border-base-content/30'}">
                {#if isSelected}
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 text-primary-content" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                {/if}
              </div>
              <div class="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold {profile?.photoURL ? '' : 'bg-primary/20 text-primary'}">
                {#if profile?.photoURL}
                  <img src={profile.photoURL} alt={name} class="w-full h-full rounded-full object-cover" />
                {:else}
                  {initials(name)}
                {/if}
              </div>
              <span class="text-sm font-medium flex-1 truncate {isSelected ? 'text-primary' : ''}">{name}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>

    {#if errorMessage && !loadFailed}
      <div class="px-5 shrink-0">
        <div class="alert alert-error py-2 text-xs"><span>{errorMessage}</span></div>
      </div>
    {/if}

    <!-- Footer -->
    <div class="px-5 py-4 border-t border-base-300 shrink-0">
      {#if successCount > 0}
        <div class="alert alert-success py-2.5 text-sm">
          ¡{successCount} invitación{successCount !== 1 ? 'es' : ''} enviada{successCount !== 1 ? 's' : ''}!
        </div>
      {:else}
        <div class="flex gap-2">
          <button class="btn btn-ghost flex-1 btn-sm" onclick={onClose} disabled={isSending}>Cancelar</button>
          <button
            class="btn btn-primary flex-1 btn-sm"
            onclick={handleSend}
            disabled={isSending || selectedFriendIds.length === 0}
          >
            {#if isSending}
              <span class="loading loading-spinner loading-xs"></span>
            {:else}
              Enviar {#if selectedFriendIds.length > 0}({selectedFriendIds.length}){/if}
            {/if}
          </button>
        </div>
      {/if}
    </div>
  </div>
</div>
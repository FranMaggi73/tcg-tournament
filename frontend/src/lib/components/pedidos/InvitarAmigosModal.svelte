<script lang="ts">
  import { onMount } from 'svelte'
  import { friendshipApi } from '$lib/services/api'
  import { authStore } from '$lib/stores/auth.svelte'
  import { resolveUserProfiles } from '$lib/services/user'
  import { db } from '$lib/services/firebase'
  import { collection, addDoc } from 'firebase/firestore'
  import type { Friendship } from '$lib/types/firebase'
  import type { Pedido } from '$lib/types/pedidos'

  let { pedido, onClose } = $props<{
    pedido: Pedido
    onClose: () => void
  }>()

  let friends = $state<Friendship[]>([])
  let friendProfiles = $state<Record<string, { displayName: string; photoURL: string | null } | null>>({})
  let selectedFriendIds = $state<string[]>([])
  let isLoading = $state(true)
  let isSending = $state(false)
  let errorMessage = $state('')
  let loadFailed = $state(false)

  async function loadFriends() {
    try {
      isLoading = true
      loadFailed = false
      const result = await friendshipApi.getFriends()
      friends = result ?? []

      const uids = friends.map(f => f.user1Id === authStore.user?.uid ? f.user2Id : f.user1Id)
      const resolved = await resolveUserProfiles(uids)
      friendProfiles = resolved as Record<string, { displayName: string; photoURL: string | null } | null>
    } catch (e: any) {
      loadFailed = true
      if (e.message?.includes('Failed to fetch') || e.message?.includes('NetworkError') || e.message?.includes('fetch')) {
        errorMessage = 'No se pudo conectar con el servidor. Verifica que el backend esté funcionando.'
      } else {
        errorMessage = 'Error cargando amigos: ' + e.message
      }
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
      const sendPromises = selectedFriendIds.map(friendId => {
        return addDoc(collection(db, `notificaciones_pedido/${friendId}/items`), {
          pedidoId: pedido.id,
          pedidoNombre: pedido.nombre,
          tipo: 'invitacion_pedido',
          inviteCode: pedido.inviteCode,
          organizadorNombre,
          leida: false,
          creadaEn: new Date()
        })
      })

      await Promise.all(sendPromises)
      alert(`¡Invitaciones enviadas a ${selectedFriendIds.length} amigos!`)
      onClose()
    } catch (e: any) {
      errorMessage = 'Error al enviar invitaciones: ' + e.message
    } finally {
      isSending = false
    }
  }

  function toggleFriend(uid: string) {
    if (selectedFriendIds.includes(uid)) {
      selectedFriendIds = selectedFriendIds.filter(id => id !== uid)
    } else {
      selectedFriendIds = [...selectedFriendIds, uid]
    }
  }

  function getFriendUid(friendship: Friendship) {
    return friendship.user1Id === authStore.user?.uid ? friendship.user2Id : friendship.user1Id
  }

  async function copiarLink() {
    const link = `${window.location.origin}/pedidos/${pedido.inviteCode}/join`
    await navigator.clipboard.writeText(link)
    alert('¡Link copiado al portapapeles!')
  }
</script>

<div class="modal modal-open">
  <div class="modal-box max-w-md bg-base-200 border border-base-300">
    <h3 class="text-xl font-bold text-primary mb-4">Invitar Amigos</h3>
    <p class="text-sm opacity-70 mb-6">Envía el código de invitación directamente a tus amigos aceptados.</p>

    <div class="flex gap-2 mb-4">
      <button class="btn btn-outline btn-sm flex-1" onclick={copiarLink}>
        Copiar Link de Invitación
      </button>
    </div>

    {#if isLoading}
      <div class="flex justify-center py-12">
        <span class="loading loading-ring loading-lg text-primary"></span>
      </div>
    {:else if loadFailed && errorMessage}
      <div class="alert alert-error mb-4 py-2 text-xs">
        <span>{errorMessage}</span>
      </div>
    {:else}
      <div class="space-y-2 max-h-64 overflow-y-auto mb-6">
        {#each friends as friend}
          {@const friendUid = getFriendUid(friend)}
          {@const profile = friendProfiles[friendUid]}
          <label class="flex items-center gap-3 p-3 bg-base-300 rounded-box cursor-pointer hover:bg-base-100 transition-colors border border-transparent {selectedFriendIds.includes(friendUid) ? 'border-primary bg-base-100' : ''}">
            <input
              type="checkbox"
              class="checkbox checkbox-primary checkbox-sm"
              checked={selectedFriendIds.includes(friendUid)}
              onchange={() => toggleFriend(friendUid)}
            />
            <div class="flex items-center gap-3">
              <div class="avatar placeholder avatar-xs">
                <div class="bg-neutral text-neutral-content rounded-full w-8">
                  <span>{profile?.displayName?.charAt(0).toUpperCase() || 'U'}</span>
                </div>
              </div>
              <span class="text-sm font-medium">{profile?.displayName || friendUid}</span>
            </div>
          </label>
        {/each}
        {#if friends.length === 0}
          <div class="text-center py-8">
            <p class="opacity-50 italic text-sm mb-4">No tienes amigos aceptados aún.</p>
            <a href="/profile" class="btn btn-sm btn-outline btn-primary">Añadir Amigos</a>
          </div>
        {/if}
      </div>

      {#if errorMessage}
        <div class="alert alert-error mb-4 py-2 text-xs">
          <span>{errorMessage}</span>
        </div>
      {/if}
    {/if}

    <div class="modal-action">
      <button class="btn btn-ghost" onclick={onClose} disabled={isSending}>Cancelar</button>
      <button
        class="btn btn-primary"
        onclick={handleSend}
        disabled={isSending || selectedFriendIds.length === 0}
      >
        {#if isSending}
          <span class="loading loading-spinner"></span>
        {/if}
        Enviar Invitaciones
      </button>
    </div>
  </div>
  <div class="modal-backdrop" role="button" tabindex="0" onclick={onClose} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClose(); }}></div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background-color: rgba(0, 0, 0, 0.5);
    z-index: 40;
  }
  .modal-box {
    z-index: 50;
  }
</style>
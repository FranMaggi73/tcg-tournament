<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { authStore, waitForAuth } from '$lib/stores/auth.svelte';
  import { getUserProfile, updateUserProfile, resolveUserProfiles } from '$lib/services/user';
  import { friendshipApi, tournamentApi } from '$lib/services/api';
  import { pedidosApi } from '$lib/services/pedidos_api';
  import { notificationService } from '$lib/services/notifications';
  import { refreshInvitationCount } from '$lib/stores/notifications.svelte';
  import { db } from '$lib/services/firebase';
  import { collection, onSnapshot, updateDoc, doc, deleteDoc, query, where, getDocs } from 'firebase/firestore';
  import { goto } from '$app/navigation';
  import type { UserProfile, Friendship, Notification } from '$lib/types/firebase';
  import type { NotificacionPedido } from '$lib/types/pedidos';

  let { data } = $props();
  let profile = $state<UserProfile | null>(null);
  let isLoading = $state(true);
  let isSaving = $state(false);
  let errorMessage = $state('');
  let copiedUid = $state(false);
  let saveSuccess = $state(false);

  // Tab activo del panel derecho
  let activeTab = $state<'invitaciones' | 'amigos' | 'pedidos'>('invitaciones');

  // Friends state
  let friends = $state<Friendship[]>([]);
  let pendingRequests = $state<Friendship[]>([]);
  let outgoingRequests = $state<Friendship[]>([]);
  let friendSearch = $state('');
  let isAddingFriend = $state(false);
  let friendProfiles = $state<Record<string, UserProfile | null>>({});

  // Notifications state
  let notifications = $state<Notification[]>([]);
  let isNotifLoading = $state(false);

  // Pedidos notifications state
  let pedidoNotifications = $state<NotificacionPedido[]>([]);
  let unsubPedidoNotifs: (() => void) | null = null;

  // Badges para tabs
  let invitacionesBadge = $derived(
    notifications.filter(n => !n.read).length +
    pendingRequests.length
  );
  let pedidosBadge = $derived(pedidoNotifications.filter(n => !n.leida).length);

  onMount(async () => {
      await waitForAuth();
      if (!authStore.user) { isLoading = false; return; }

      try {
        profile = await getUserProfile(authStore.user.uid);
        if (!profile) {
          profile = {
            uid: authStore.user.uid,
            displayName: authStore.user.displayName || 'Nuevo Jugador',
            photoURL: null,
            updatedAt: new Date()
          };
        }

        if (authStore.user?.uid) {
          const notifRef = collection(db, `notificaciones_pedido/${authStore.user.uid}/items`);
          unsubPedidoNotifs = onSnapshot(notifRef, (snapshot) => {
            pedidoNotifications = snapshot.docs.map(docSnap => {
              const data = docSnap.data();
              return {
                  id: docSnap.id,
                  pedidoId: data.pedidoId,
                  pedidoNombre: data.pedidoNombre,
                  tipo: data.tipo,
                  inviteCode: data.inviteCode,
                  organizadorNombre: data.organizadorNombre,
                  subtotalCartas: data.subtotalCartas,
                  costoEnvioPropio: data.costoEnvioPropio,
                  total: data.total,
                  abono: data.abono ?? 0,        // ← faltaba esto
                  restante: data.restante ?? 0,  // ← y esto
                  leida: data.leida,
                  creadaEn: data.creadaEn?.toDate?.() ?? new Date()
              };
            });
          });
        }

        await Promise.all([
          loadFriends(),
          loadPendingRequests(),
          loadOutgoingRequests(),
          loadNotifications(),
        ]);

        await refreshInvitationCount({
          notifications,
          pendingRequestsCount: pendingRequests.length
        });

      } catch (e: any) {
        errorMessage = e.message;
      } finally {
        isLoading = false;
      }
    });

  onDestroy(() => { unsubPedidoNotifs?.(); });

  async function handleCopyUid() {
    if (!profile?.uid) return;
    try {
      await navigator.clipboard.writeText(profile.uid);
      copiedUid = true;
      setTimeout(() => { copiedUid = false; }, 2000);
    } catch {
      copiedUid = true;
      setTimeout(() => { copiedUid = false; }, 2000);
    }
  }

  async function loadFriends() {
    try {
      const all = await friendshipApi.getFriends();
      friends = all ?? [];
      await resolveFriendUids();
    } catch {}
  }

  async function loadPendingRequests() {
    try {
      const result = await friendshipApi.getPendingRequests();
      const now = new Date();
      const valid: Friendship[] = [];
      for (const r of result ?? []) {
        const exp = (r as any).expiresAt;
        const expDate = exp?.toDate?.() ?? (exp ? new Date(exp) : null);
        if (expDate && expDate < now) {
          // Expirada — borrar silenciosamente
          friendshipApi.cancelRequest(r.id).catch(() => {});
        } else {
          valid.push(r);
        }
      }
      pendingRequests = valid;
      await resolveFriendUids();
    } catch {}
  }

  async function loadOutgoingRequests() {
    if (!authStore.user) return;
    try {
      const q = query(
        collection(db, 'friendships'),
        where('user1Id', '==', authStore.user.uid),
        where('status', '==', 'pending')
      );
      const snap = await getDocs(q);
      const now = new Date();
      const valid: Friendship[] = [];
      for (const d of snap.docs) {
        const f = { id: d.id, ...d.data() } as Friendship;
        const exp = (f as any).expiresAt?.toDate?.() ?? null;
        if (exp && exp < now) {
          friendshipApi.cancelRequest(f.id).catch(() => {});
        } else {
          valid.push(f);
        }
      }
      outgoingRequests = valid;
      // Resolver perfiles de los destinatarios
      const uids = valid.map(f => f.user2Id).filter(uid => !friendProfiles[uid]);
      if (uids.length > 0) {
        const resolved = await resolveUserProfiles(uids);
        friendProfiles = { ...friendProfiles, ...resolved };
      }
    } catch {}
  }

  async function loadNotifications() {
    if (!authStore.user) return;
    isNotifLoading = true;
    try {
      notifications = await notificationService.getNotifications(authStore.user.uid);
    } finally {
      isNotifLoading = false;
    }
  }

  async function resolveFriendUids() {
    const uids: string[] = [];
    for (const f of [...friends, ...pendingRequests]) {
      if (!friendProfiles[f.user1Id]) uids.push(f.user1Id);
      if (!friendProfiles[f.user2Id]) uids.push(f.user2Id);
    }
    if (uids.length > 0) {
      const resolved = await resolveUserProfiles(uids);
      friendProfiles = { ...friendProfiles, ...resolved };
    }
  }

  async function handleJoinTournament(notification: Notification) {
    try {
      const playerName = profile?.displayName || authStore.user?.displayName || 'Jugador';
      await tournamentApi.joinByCode(notification.inviteCode, authStore.user?.email || '', playerName);
      await notificationService.markAsReadAndDelete(notification.id);
      await loadNotifications();
      await refreshInvitationCount();
    } catch (e: any) { alert(`Error al unirse: ${e.message}`); }
  }

  async function handleRejectInvite(notificationId: string) {
    try {
      await notificationService.markAsReadAndDelete(notificationId);
      await loadNotifications();
      await refreshInvitationCount();
    } catch {}
  }

  async function handleAddFriend() {
    if (!friendSearch) return;
    isAddingFriend = true;
    try {
      await friendshipApi.addFriend(friendSearch);
      friendSearch = '';
      await loadOutgoingRequests();
    } catch (e: any) { alert(`Error: ${e.message}`); }
    finally { isAddingFriend = false; }
  }

  async function handleAcceptRequest(friendshipId: string) {
    try {
      await friendshipApi.updateStatus(friendshipId, 'accepted');
      await Promise.all([loadFriends(), loadPendingRequests(), refreshInvitationCount()]);
    } catch {}
  }

  async function handleDeclineRequest(friendshipId: string) {
    try {
      await friendshipApi.updateStatus(friendshipId, 'declined');
      await Promise.all([loadPendingRequests(), refreshInvitationCount()]);
    } catch {}
  }

  async function handleCancelRequest(friendshipId: string) {
    try {
      await friendshipApi.cancelRequest(friendshipId);
      outgoingRequests = outgoingRequests.filter(r => r.id !== friendshipId);
    } catch (e: any) { alert(`Error: ${e.message}`); }
  }

  async function handleSave() {
    if (!profile) return;
    isSaving = true;
    errorMessage = '';
    try {
      await updateUserProfile(profile.uid, { photoURL: profile.photoURL, bio: profile.bio });
      saveSuccess = true;
      setTimeout(() => { saveSuccess = false; }, 2500);
    } catch (e: any) { errorMessage = e.message; }
    finally { isSaving = false; }
  }

  async function handleJoinPedido(noti: NotificacionPedido) {
    try {
      if (noti.inviteCode && noti.pedidoId) {
        await pedidosApi.unirseAPedido(noti.pedidoId, noti.inviteCode);
      }
      const notifRef = doc(db, `notificaciones_pedido/${authStore.user?.uid}/items/${noti.id}`);
      await updateDoc(notifRef, { leida: true });
      setTimeout(() => deleteDoc(notifRef).catch(() => {}), 500);
      refreshInvitationCount();
      goto(`/pedidos/${noti.pedidoId}`);
    } catch (e: any) { alert(`Error al unirse: ${e.message}`); }
  }

  async function handleDismissPedidoNotif(notiId: string) {
    try {
      const notifRef = doc(db, `notificaciones_pedido/${authStore.user?.uid}/items/${notiId}`);
      await updateDoc(notifRef, { leida: true });
      setTimeout(() => deleteDoc(notifRef).catch(() => {}), 500);
      refreshInvitationCount();
    } catch {}
  }

  function getDisplayName(uid: string) {
    return friendProfiles[uid]?.displayName || uid.substring(0, 8) + '...';
  }
  function getPhotoURL(uid: string) {
    return friendProfiles[uid]?.photoURL || null;
  }
  function getFriendUid(f: Friendship) {
    return f.user1Id === authStore.user?.uid ? f.user2Id : f.user1Id;
  }
</script>

<div class="min-h-screen p-6 lg:p-10">
  {#if isLoading}
    <div class="flex justify-center items-center min-h-[60vh]">
      <span class="loading loading-ring loading-lg text-primary"></span>
    </div>
  {:else if profile}
    <div class="max-w-6xl mx-auto flex flex-col lg:flex-row gap-6">

      <!-- ── Columna izquierda: Tarjeta de perfil ────────────────── -->
      <aside class="w-full lg:w-80 shrink-0">
        <div class="card bg-base-200 border border-base-300 shadow-lg sticky top-6">
          <!-- Avatar + nombre -->
          <div class="flex flex-col items-center pt-8 pb-6 px-6 border-b border-base-300">
            <div class="relative mb-4">
              <div class="w-24 h-24 rounded-full ring-2 ring-primary ring-offset-2 ring-offset-base-200 overflow-hidden bg-base-300 flex items-center justify-center">
                {#if profile.photoURL}
                  <img src={profile.photoURL} alt="Avatar" class="w-full h-full object-cover" />
                {:else}
                  <span class="text-3xl font-bold text-primary">
                    {profile.displayName?.charAt(0).toUpperCase() || 'U'}
                  </span>
                {/if}
              </div>
            </div>
            <h2 class="text-xl font-bold text-center">{profile.displayName}</h2>
            <p class="text-sm text-base-content/50 text-center mt-0.5">{authStore.user?.email}</p>
            {#if profile.bio}
              <p class="text-sm text-base-content/60 text-center mt-3 italic">"{profile.bio}"</p>
            {/if}
          </div>

          <!-- Formulario -->
          <div class="p-6 space-y-4">
            <!-- UID -->
            <div>
              <label class="label py-1" for="uid">
                <span class="label-text text-xs font-semibold uppercase tracking-wide opacity-50">Mi ID</span>
              </label>
              <div class="flex gap-2">
                <input
                  id="uid"
                  type="text"
                  value={profile.uid}
                  readonly
                  class="input input-sm input-bordered flex-1 font-mono text-xs bg-base-300 min-w-0"
                />
                <button
                  class="btn btn-sm {copiedUid ? 'btn-success' : 'btn-outline'} shrink-0"
                  onclick={handleCopyUid}
                >
                  {copiedUid ? '✓' : 'Copiar'}
                </button>
              </div>
            </div>

            <!-- Avatar URL -->
            <div>
              <label class="label py-1" for="avatar">
                <span class="label-text text-xs font-semibold uppercase tracking-wide opacity-50">URL de Avatar</span>
              </label>
              <input
                id="avatar"
                type="text"
                bind:value={profile.photoURL}
                placeholder="https://..."
                class="input input-sm input-bordered w-full"
              />
            </div>

            <!-- Bio -->
            <div>
              <label class="label py-1" for="bio">
                <span class="label-text text-xs font-semibold uppercase tracking-wide opacity-50">Biografía</span>
              </label>
              <textarea
                id="bio"
                bind:value={profile.bio}
                placeholder="Tu mazo favorito..."
                rows="3"
                class="textarea textarea-bordered w-full text-sm resize-none"
              ></textarea>
            </div>

            {#if errorMessage}
              <div class="alert alert-error py-2 text-xs"><span>{errorMessage}</span></div>
            {/if}

            <button
              class="btn btn-primary w-full {saveSuccess ? 'btn-success' : ''}"
              onclick={handleSave}
              disabled={isSaving}
            >
              {#if isSaving}
                <span class="loading loading-spinner loading-xs"></span>
              {:else if saveSuccess}
                ✓ Guardado
              {:else}
                Guardar Cambios
              {/if}
            </button>
          </div>
        </div>
      </aside>

      <!-- ── Columna derecha: Tabs de social / notificaciones ───── -->
      <main class="flex-1 min-w-0">
        <!-- Tab bar -->
        <div class="flex gap-1 mb-4 bg-base-200 border border-base-300 rounded-xl p-1">
          {#each [
            { id: 'invitaciones', label: 'Invitaciones', badge: invitacionesBadge },
            { id: 'amigos',       label: 'Amigos',       badge: 0 },
            { id: 'pedidos',      label: 'Pedidos',      badge: pedidosBadge }
          ] as tab}
            <button
              class="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition-all
                {activeTab === tab.id
                  ? 'bg-primary text-primary-content shadow-sm'
                  : 'text-base-content/60 hover:text-base-content hover:bg-base-300'}"
              onclick={() => activeTab = tab.id as any}
            >
              {tab.label}
              {#if tab.badge > 0}
                <span class="badge badge-xs {activeTab === tab.id ? 'badge-primary-content bg-white/20 text-white' : 'badge-primary'}">
                  {tab.badge > 9 ? '9+' : tab.badge}
                </span>
              {/if}
            </button>
          {/each}
        </div>

        <!-- ── Tab: Invitaciones ────────────────────────────────── -->
        {#if activeTab === 'invitaciones'}
          <div class="space-y-4">
            <!-- Solicitudes de amistad pendientes -->
            {#if pendingRequests.length > 0}
              <div class="card bg-base-200 border border-base-300 shadow-sm">
                <div class="card-body p-5">
                  <h3 class="font-bold text-sm uppercase tracking-wide opacity-50 mb-3">
                    Solicitudes de Amistad ({pendingRequests.length})
                  </h3>
                  <div class="space-y-2">
                    {#each pendingRequests as request}
                      {@const senderName = getDisplayName(request.user1Id)}
                      {@const senderPhoto = getPhotoURL(request.user1Id)}
                      <div class="flex items-center justify-between p-3 bg-base-300 rounded-lg">
                        <div class="flex items-center gap-3">
                          <div class="w-9 h-9 rounded-full overflow-hidden bg-neutral flex items-center justify-center shrink-0">
                            {#if senderPhoto}
                              <img src={senderPhoto} alt="avatar" class="w-full h-full object-cover" />
                            {:else}
                              <span class="text-xs font-bold text-neutral-content">{senderName.charAt(0).toUpperCase()}</span>
                            {/if}
                          </div>
                          <div>
                            <p class="text-sm font-semibold">{senderName}</p>
                            <p class="text-xs opacity-50">Quiere ser tu amigo</p>
                          </div>
                        </div>
                        <div class="flex gap-2 shrink-0">
                          <button class="btn btn-xs btn-success" onclick={() => handleAcceptRequest(request.id)}>Aceptar</button>
                          <button class="btn btn-xs btn-outline btn-error" onclick={() => handleDeclineRequest(request.id)}>Rechazar</button>
                        </div>
                      </div>
                    {/each}
                  </div>
                </div>
              </div>
            {/if}

            <!-- Invitaciones de torneo -->
            <div class="card bg-base-200 border border-base-300 shadow-sm">
              <div class="card-body p-5">
                <h3 class="font-bold text-sm uppercase tracking-wide opacity-50 mb-3">Torneos</h3>
                {#if isNotifLoading}
                  <div class="flex justify-center py-8">
                    <span class="loading loading-spinner loading-md text-primary"></span>
                  </div>
                {:else if notifications.length === 0}
                  <div class="text-center py-10">
                    <p class="text-4xl mb-3">📭</p>
                    <p class="text-sm opacity-50">Sin invitaciones pendientes</p>
                  </div>
                {:else}
                  <div class="space-y-2">
                    {#each notifications as notif}
                      {@const isExpired = notif.expiresAt && new Date(notif.expiresAt) <= new Date()}
                      <div class="flex items-center justify-between p-3 bg-base-300 rounded-lg {!notif.read && !isExpired ? 'ring-1 ring-primary' : 'opacity-60'}">
                        <div class="min-w-0 flex-1">
                          <p class="text-sm font-semibold truncate">{notif.tournamentName}</p>
                          <p class="text-xs opacity-50 mt-0.5">{notif.message}</p>
                        </div>
                        {#if !isExpired}
                          <div class="flex gap-2 ml-3 shrink-0">
                            <button class="btn btn-xs btn-outline btn-error" onclick={() => handleRejectInvite(notif.id)}>Rechazar</button>
                            <button class="btn btn-xs btn-primary" onclick={() => handleJoinTournament(notif)}>Unirse</button>
                          </div>
                        {:else}
                          <span class="badge badge-ghost badge-xs ml-3">Expirada</span>
                        {/if}
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>
            </div>
          </div>

        <!-- ── Tab: Amigos ──────────────────────────────────────── -->
        {:else if activeTab === 'amigos'}
          <div class="card bg-base-200 border border-base-300 shadow-sm">
            <div class="card-body p-5">
              <!-- Agregar amigo -->
              <h3 class="font-bold text-sm uppercase tracking-wide opacity-50 mb-1">Agregar por ID</h3>
              <p class="text-xs opacity-50 mb-3">Tu amigo puede copiar su ID desde su perfil.</p>
              <div class="flex gap-2 mb-6">
                <input
                  type="text"
                  bind:value={friendSearch}
                  placeholder="Pegá el ID de tu amigo..."
                  class="input input-bordered input-sm flex-1 font-mono text-xs"
                />
                <button class="btn btn-primary btn-sm" onclick={handleAddFriend} disabled={isAddingFriend}>
                  {#if isAddingFriend}
                    <span class="loading loading-spinner loading-xs"></span>
                  {:else}
                    Añadir
                  {/if}
                </button>
              </div>

              <!-- Solicitudes enviadas -->
              {#if outgoingRequests.length > 0}
                <div class="mb-6">
                  <h3 class="font-bold text-sm uppercase tracking-wide opacity-50 mb-3">
                    Solicitudes enviadas ({outgoingRequests.length})
                  </h3>
                  <div class="space-y-2">
                    {#each outgoingRequests as req}
                      {@const name = getDisplayName(req.user2Id)}
                      {@const photo = getPhotoURL(req.user2Id)}
                      <div class="flex items-center justify-between p-3 bg-base-300 rounded-lg">
                        <div class="flex items-center gap-3">
                          <div class="w-9 h-9 rounded-full overflow-hidden bg-neutral flex items-center justify-center shrink-0">
                            {#if photo}
                              <img src={photo} alt="avatar" class="w-full h-full object-cover" />
                            {:else}
                              <span class="text-xs font-bold text-neutral-content">{name.charAt(0).toUpperCase()}</span>
                            {/if}
                          </div>
                          <div>
                            <p class="text-sm font-semibold">{name}</p>
                            <p class="text-xs opacity-50">Pendiente de aceptación</p>
                          </div>
                        </div>
                        <button
                          class="btn btn-xs btn-outline btn-error shrink-0"
                          onclick={() => handleCancelRequest(req.id)}
                        >
                          Cancelar
                        </button>
                      </div>
                    {/each}
                  </div>
                </div>
              {/if}

              <div class="divider my-0 mb-4"></div>

              <!-- Lista de amigos -->
              <h3 class="font-bold text-sm uppercase tracking-wide opacity-50 mb-3">
                Mis Amigos ({friends.length})
              </h3>
              {#if friends.length === 0}
                <div class="text-center py-10">
                  <p class="text-4xl mb-3">🤝</p>
                  <p class="text-sm opacity-50">Aún no tenés amigos agregados</p>
                </div>
              {:else}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {#each friends as friend}
                    {@const uid = getFriendUid(friend)}
                    {@const name = getDisplayName(uid)}
                    {@const photo = getPhotoURL(uid)}
                  <a href="/profile/{uid}" class="flex items-center gap-3 p-3 bg-base-300 rounded-lg hover:border-primary border border-transparent transition-colors">
                    <div class="w-9 h-9 rounded-full overflow-hidden bg-neutral flex items-center justify-center shrink-0">
                      {#if photo}
                        <img src={photo} alt="avatar" class="w-full h-full object-cover" />
                      {:else}
                        <span class="text-xs font-bold text-neutral-content">{name.charAt(0).toUpperCase()}</span>
                      {/if}
                    </div>
                    <p class="text-sm font-semibold truncate hover:text-primary transition-colors">{name}</p>
                  </a>
                  {/each}
                </div>
              {/if}
            </div>
          </div>

        <!-- ── Tab: Pedidos ─────────────────────────────────────── -->
        {:else if activeTab === 'pedidos'}
          <div class="card bg-base-200 border border-base-300 shadow-sm">
            <div class="card-body p-5">
              <h3 class="font-bold text-sm uppercase tracking-wide opacity-50 mb-3">Notificaciones de Pedidos</h3>
              {#if pedidoNotifications.length === 0}
                <div class="text-center py-10">
                  <p class="text-4xl mb-3">📦</p>
                  <p class="text-sm opacity-50">Sin notificaciones de pedidos</p>
                </div>
              {:else}
                <div class="space-y-3">
                  {#each pedidoNotifications as noti}
                    {#if noti.tipo === 'invitacion_pedido'}
                      <div class="flex items-center justify-between p-4 bg-base-300 rounded-lg ring-1 ring-primary/40">
                        <div class="min-w-0 flex-1">
                          <p class="text-sm font-semibold">Invitación al pedido</p>
                          <p class="text-sm text-primary font-medium truncate">{noti.pedidoNombre}</p>
                          <p class="text-xs opacity-50 mt-0.5">De: {noti.organizadorNombre}</p>
                        </div>
                        <div class="flex gap-2 ml-3 shrink-0">
                          <button class="btn btn-xs btn-outline btn-error" onclick={() => handleDismissPedidoNotif(noti.id)}>Rechazar</button>
                          <button class="btn btn-xs btn-primary" onclick={() => handleJoinPedido(noti)}>Unirse</button>
                        </div>
                      </div>
                    {:else if noti.tipo === 'cobro'}
                      <div class="p-4 bg-base-300 rounded-lg">
                        <div class="flex justify-between items-start mb-3">
                          <div>
                            <p class="text-sm font-semibold">💰 Cobro pendiente</p>
                            <a href="/pedidos/{noti.pedidoId}" class="text-sm text-primary hover:underline">{noti.pedidoNombre}</a>
                          </div>
                          <button class="btn btn-ghost btn-xs opacity-40 hover:opacity-100" onclick={() => handleDismissPedidoNotif(noti.id)}>✕</button>
                        </div>
                        <div class="bg-base-200 rounded-lg p-3 space-y-1.5 text-sm">
                          <div class="flex justify-between">
                            <span class="opacity-60">Cartas</span>
                            <span>${noti.subtotalCartas?.toFixed(2) ?? '0.00'}</span>
                          </div>
                          <div class="flex justify-between">
                            <span class="opacity-60">Envío</span>
                            <span>${noti.costoEnvioPropio?.toFixed(2) ?? '0.00'}</span>
                          </div>
                          <div class="flex justify-between border-t border-base-300 pt-1.5">
                            <span class="opacity-60">Total</span>
                            <span>${noti.total?.toFixed(2) ?? '0.00'}</span>
                          </div>
                          {#if (noti.abono ?? 0) > 0}
                            <div class="flex justify-between text-success">
                              <span>Ya abonado</span>
                              <span>- ${noti.abono?.toFixed(2)}</span>
                            </div>
                          {/if}
                          <div class="flex justify-between font-bold border-t border-base-300 pt-1.5">
                            <span>Resta pagar</span>
                            <span class="text-error">${noti.restante?.toFixed(2) ?? noti.total?.toFixed(2) ?? '0.00'}</span>
                          </div>
                        </div>
                      </div>
                    {:else if noti.tipo === 'llegada'}
                      <div class="flex items-center justify-between p-4 bg-success/10 border border-success/30 rounded-lg">
                        <div>
                          <p class="text-sm font-bold text-success">📦 ¡Tu pedido llegó!</p>
                          <a href="/pedidos/{noti.pedidoId}" class="text-sm text-success/80 hover:underline">{noti.pedidoNombre}</a>
                        </div>
                        <button class="btn btn-ghost btn-xs opacity-40 hover:opacity-100 ml-3" onclick={() => handleDismissPedidoNotif(noti.id)}>✕</button>
                      </div>
                    {/if}
                  {/each}
                </div>
              {/if}
            </div>
          </div>
        {/if}
      </main>
    </div>
  {/if}
</div>
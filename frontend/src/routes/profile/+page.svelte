<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { avisar, avisarError, copiar, mensajeDe } from '$lib/avisos.svelte';
	import { fotoVisible } from '$lib/fotos';
	import { miNombre } from '$lib/services/anotarse';
	import { logout } from '$lib/services/auth-utils';
	import { auth } from '$lib/services/firebase';
	import { friendshipApi } from '$lib/services/friends';
	import { notificationService } from '$lib/services/notifications';
	import { getUserProfile, resolveUserProfiles, updateUserProfile } from '$lib/services/user';
	import { authStore } from '$lib/stores/auth.svelte';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import { recentInvitations, refreshInvitationCount } from '$lib/stores/notifications.svelte';
	import type { Friendship, Notification, UserProfile } from '$lib/types/firebase';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Cargando from '$lib/components/ui/Cargando.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	let profile = $state<UserProfile | null>(null);
	let isLoading = $state(true);
	let fallo = $state(false);

	let friends = $state<Friendship[]>([]);
	let pendingRequests = $state<Friendship[]>([]);
	let outgoingRequests = $state<Friendship[]>([]);
	let notifications = $state<Notification[]>([]);
	let perfiles = $state<Record<string, UserProfile | null>>({});

	let friendSearch = $state('');
	let isAddingFriend = $state(false);
	let errorAmigo = $state('');
	let ocupado = $state('');

	let editando = $state(false);
	let bio = $state('');
	let foto = $state('');
	let isSaving = $state(false);
	let errorPerfil = $state('');

	// La de la cuenta con la que se entra, no la que se haya guardado antes en el perfil.
	const fotoDeGoogle = $derived(authStore.user ? fotoVisible(auth.currentUser?.providerData.find((p) => p.providerId === 'google.com')?.photoURL) : null);

	async function cargar() {
		const user = authStore.user;
		if (!user) return;
		isLoading = true;
		fallo = false;
		try {
			profile = (await getUserProfile(user.uid)) ?? { uid: user.uid, displayName: user.displayName || 'Jugador', photoURL: null, updatedAt: new Date() };
			const reciente = recentInvitations();
			[friends, pendingRequests, outgoingRequests, notifications] = await Promise.all([
				friendshipApi.getFriends(),
				reciente?.pendingRequests ?? friendshipApi.getPendingRequests(),
				friendshipApi.getOutgoingRequests(),
				reciente?.notifications ?? notificationService.getNotifications(user.uid)
			]);
			await leerPerfiles();
			await refreshInvitationCount({ notifications, pendingRequestsCount: pendingRequests.length });
		} catch (e) {
			console.error('Error al abrir el perfil:', e);
			fallo = true;
		} finally {
			isLoading = false;
		}
	}
	onMount(cargar);

	async function leerPerfiles() {
		const uids = [...new Set([...friends, ...pendingRequests, ...outgoingRequests].map(otro))].filter((uid) => !perfiles[uid]);
		if (uids.length > 0) perfiles = { ...perfiles, ...(await resolveUserProfiles(uids)) };
	}

	const otro = (f: Friendship) => (f.user1Id === authStore.user?.uid ? f.user2Id : f.user1Id);
	const nombreDe = (uid: string) => perfiles[uid]?.displayName || 'Jugador';
	const fotoDe = (uid: string) => perfiles[uid]?.photoURL ?? null;
	const amigos = $derived([...friends].sort((a, b) => nombreDe(otro(a)).localeCompare(nombreDe(otro(b)))));

	/** Con lo que ya está cargado, sin volver a leer. */
	const actualizarContador = () => refreshInvitationCount({ notifications, pendingRequestsCount: pendingRequests.length });

	async function responderInvitacion(n: Notification, acepta: boolean) {
		if (ocupado) return;
		ocupado = n.id;
		try {
			if (acepta) await notificationService.acceptInvite(n, await miNombre());
			else await notificationService.rejectInvite(n.id);
			notifications = notifications.filter((x) => x.id !== n.id);
			await actualizarContador();
			if (acepta) {
				olvidarMisTorneos();
				avisar('Listo, ya estás en el torneo.');
				await goto(`/tournaments/${n.tournamentId}`);
			}
		} catch (e) {
			avisarError(e);
		} finally {
			ocupado = '';
		}
	}

	/** Guarda la respuesta y actualiza listas y contador con lo que ya está cargado, sin volver a leer. */
	async function responderSolicitud(request: Friendship, status: 'accepted' | 'declined') {
		const pendiente = () => pendingRequests.some((r) => r.id === request.id);
		if (ocupado) return;
		ocupado = request.id;
		try {
			await friendshipApi.updateStatus(request.id, status);
			if (!pendiente()) return;
			pendingRequests = pendingRequests.filter((r) => r.id !== request.id);
			if (status === 'accepted') {
				friends = [...friends, { ...request, status }];
				avisar(`${nombreDe(otro(request))} y vos ya son amigos.`);
			}
			await actualizarContador();
		} catch (e) {
			if (pendiente()) avisarError(e);
		} finally {
			ocupado = '';
		}
	}

	async function handleAddFriend() {
		// Sirve el ID solo o el link del perfil.
		const id = friendSearch.match(/\/profile\/([^/?#\s]+)/)?.[1] ?? friendSearch.trim();
		if (!id || isAddingFriend) return;
		isAddingFriend = true;
		errorAmigo = '';
		try {
			await friendshipApi.addFriend(id);
			friendSearch = '';
			avisar('Solicitud enviada.');
			outgoingRequests = await friendshipApi.getOutgoingRequests();
			await leerPerfiles();
		} catch (e) {
			errorAmigo = mensajeDe(e);
		} finally {
			isAddingFriend = false;
		}
	}

	async function handleCancelRequest(f: Friendship) {
		if (ocupado) return;
		ocupado = f.id;
		try {
			await friendshipApi.cancelRequest(f.id);
			outgoingRequests = outgoingRequests.filter((r) => r.id !== f.id);
		} catch (e) {
			avisarError(e);
		} finally {
			ocupado = '';
		}
	}

	function editar() {
		bio = profile?.bio ?? '';
		foto = profile?.photoURL ?? '';
		errorPerfil = '';
		editando = true;
	}

	async function handleSave() {
		if (!profile || isSaving) return;
		isSaving = true;
		errorPerfil = '';
		try {
			const cambios = { photoURL: foto.trim() || null, bio };
			await updateUserProfile(profile.uid, cambios);
			profile = { ...profile, ...cambios };
			editando = false;
			avisar('Perfil guardado.');
		} catch (e) {
			errorPerfil = mensajeDe(e);
		} finally {
			isSaving = false;
		}
	}
</script>

<svelte:head><title>Perfil · YGO Hub</title></svelte:head>

{#snippet persona(uid: string)}
	<Avatar nombre={nombreDe(uid)} foto={fotoDe(uid)} class="size-9 text-lg" />
	<span class="titulo min-w-0 flex-1 text-lg">{nombreDe(uid)}</span>
{/snippet}

<div class="pagina">
	{#if isLoading}
		<Cargando texto="Abriendo tu perfil…" />
	{:else if fallo || !profile}
		<Vacio principal titulo="No se pudo abrir tu perfil"><p>Revisá internet y probá de nuevo.</p><button class="btn btn-primary" onclick={cargar}>Probar de nuevo</button></Vacio>
	{:else}
		<div class="grid items-start gap-8 lg:grid-cols-[20rem_1fr]">
			<section class="papeleta grid gap-4 p-4" aria-label="Tus datos">
				<div class="flex items-center gap-4">
					<Avatar nombre={profile.displayName} foto={fotoVisible(profile.photoURL)} class="size-16 text-4xl" />
					<div class="min-w-0">
						<h1 class="text-2xl wrap-anywhere">{profile.displayName}</h1>
						<p class="text-sm break-all text-tenue">{authStore.user?.email}</p>
					</div>
				</div>
				{#if !editando}
					{#if profile.bio}<p class="whitespace-pre-line wrap-anywhere">{profile.bio}</p>{/if}
					<div class="grid grid-cols-2 gap-2">
						<a href="/profile/{profile.uid}" class="btn border-contorno">Mi historial</a>
						<button class="btn border-contorno" onclick={editar}>Editar perfil</button>
					</div>
				{:else}
					<label class="grid gap-1.5">
						<span class="font-semibold">Sobre vos</span>
						<textarea class="textarea w-full border-contorno" rows="3" maxlength="1000" placeholder="Tu mazo favorito…" bind:value={bio}></textarea>
					</label>
					<div class="grid gap-1.5">
						<label class="font-semibold" for="foto">Foto</label>
						<div class="flex items-center gap-2">
							<Avatar nombre={profile.displayName} foto={fotoVisible(foto)} class="size-11 text-2xl" />
							{#if fotoDeGoogle && foto !== fotoDeGoogle}<button class="btn flex-1 border-contorno" onclick={() => (foto = fotoDeGoogle ?? '')}>Usar la de Google</button>{/if}
							{#if foto}<button class="btn flex-1 border-contorno" onclick={() => (foto = '')}>Usar mi inicial</button>{/if}
						</div>
						<input id="foto" type="url" class="input w-full border-contorno" placeholder="O pegá el link de una foto de Google" bind:value={foto} />
					</div>
					{#if errorPerfil}<p class="text-error" role="alert">{errorPerfil}</p>{/if}
					<div class="grid grid-cols-2 gap-2">
						<button class="btn btn-ghost" onclick={() => (editando = false)} disabled={isSaving}>Cancelar</button>
						<button class="btn btn-primary" onclick={handleSave} disabled={isSaving}>
							{#if isSaving}<span class="loading loading-spinner loading-sm"></span>{/if}Guardar
						</button>
					</div>
				{/if}
			</section>

			<div class="grid min-w-0 gap-8">
				{#if notifications.length > 0}
					<section aria-labelledby="t-torneos">
						<h2 id="t-torneos" class="mb-2 text-xl text-tenue">Te invitaron a jugar</h2>
						<ul class="papeleta divide-y divide-base-300">
							{#each notifications as n (n.id)}
								<li class="flex flex-wrap items-center justify-end gap-2 p-3">
									<span class="titulo min-w-40 flex-1 text-xl">{n.tournamentName}</span>
									<span class="flex gap-2">
										<button class="btn btn-ghost" disabled={!!ocupado} onclick={() => responderInvitacion(n, false)}>No voy</button>
										<button class="btn btn-primary" disabled={!!ocupado} onclick={() => responderInvitacion(n, true)}>Anotarme</button>
									</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				{#if pendingRequests.length > 0}
					<section aria-labelledby="t-solicitudes">
						<h2 id="t-solicitudes" class="mb-2 text-xl text-tenue">Quieren ser tus amigos</h2>
						<ul class="papeleta divide-y divide-base-300">
							{#each pendingRequests as r (r.id)}
								<li class="flex flex-wrap items-center justify-end gap-2 p-3">
									<span class="flex min-w-40 flex-1 items-center gap-3">{@render persona(otro(r))}</span>
									<span class="flex gap-2">
										<button class="btn btn-ghost" disabled={!!ocupado} onclick={() => responderSolicitud(r, 'declined')}>Rechazar</button>
										<button class="btn btn-primary" disabled={!!ocupado} onclick={() => responderSolicitud(r, 'accepted')}>Aceptar</button>
									</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				<section aria-labelledby="t-amigos">
					<h2 id="t-amigos" class="mb-2 text-xl text-tenue">Amigos</h2>
					{#if amigos.length > 0}
						<ul class="papeleta grid sm:grid-cols-2">
							{#each amigos as f (f.id)}
								<li class="border-base-300 not-first:border-t sm:nth-2:border-t-0">
									<a href="/profile/{otro(f)}" class="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-base-300">{@render persona(otro(f))}</a>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-tenue">Todavía no sumaste a nadie. A tus amigos los podés invitar a un torneo con un toque.</p>
					{/if}
				</section>

				<section class="papeleta grid gap-3 p-4" aria-labelledby="t-sumar">
					<h2 id="t-sumar" class="text-xl">Sumar un amigo</h2>
					<p class="text-sm text-tenue">Mandale tu link para que te agregue, o pegá el suyo.</p>
					<div class="grid grid-cols-2 gap-2">
						<button class="btn btn-secondary" onclick={() => copiar(`${location.origin}/profile/${profile?.uid}`, 'Link copiado. Mandáselo a tu amigo.')}><Icono nombre="copiar" />Copiar mi link</button>
						<button class="btn border-contorno" onclick={() => copiar(profile?.uid ?? '', 'ID copiado.')}>Copiar mi ID</button>
					</div>
					<div class="flex gap-2">
						<input
							type="text"
							class="input min-w-0 flex-1 border-contorno"
							placeholder="Link o ID de tu amigo"
							aria-label="Link o ID de tu amigo"
							autocapitalize="none"
							autocomplete="off"
							spellcheck="false"
							bind:value={friendSearch}
							aria-invalid={!!errorAmigo}
							aria-describedby={errorAmigo ? 'amigo-error' : undefined}
							onkeydown={(e) => e.key === 'Enter' && handleAddFriend()}
						/>
						<button class="btn border-contorno" onclick={handleAddFriend} disabled={isAddingFriend || !friendSearch.trim()}>
							{#if isAddingFriend}<span class="loading loading-spinner loading-sm"></span>{/if}Agregar
						</button>
					</div>
					{#if errorAmigo}<p id="amigo-error" class="text-sm text-error" role="alert">{errorAmigo}</p>{/if}
					{#if outgoingRequests.length > 0}
						<h3 class="mt-2 text-lg text-tenue">Esperando respuesta</h3>
						<ul class="divide-y divide-base-300">
							{#each outgoingRequests as r (r.id)}
								<li class="flex items-center gap-3 py-1">
									{@render persona(otro(r))}
									<button class="btn btn-ghost font-normal" disabled={!!ocupado} aria-label="Cancelar la solicitud a {nombreDe(otro(r))}" onclick={() => handleCancelRequest(r)}>Cancelar</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				<button class="btn btn-ghost justify-self-start font-normal" onclick={() => logout()}><Icono nombre="salir" />Cerrar sesión</button>
			</div>
		</div>
	{/if}
</div>

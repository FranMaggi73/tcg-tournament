<script lang="ts">
	import { copiar } from '$lib/avisos.svelte';
	import { linkInvitacion } from '$lib/textos';
	import type { Tournament } from '$lib/types/firebase';
	import Icono from '$lib/components/ui/Icono.svelte';
	import InviteFriendsModal from './InviteFriendsModal.svelte';

	let { torneo, codigo, fallo, reintentar } = $props<{ torneo: Tournament; codigo: string; fallo: boolean; reintentar: () => void }>();
	let invitando = $state(false);

	const link = $derived(codigo ? linkInvitacion(codigo) : '');
	const whatsapp = $derived(`https://wa.me/?text=${encodeURIComponent(`Anotate en ${torneo.name}: ${link}`)}`);
</script>

<section class="papeleta grid gap-4 p-4" aria-labelledby="t-compartir">
	<div>
		<h2 id="t-compartir" class="text-2xl">Mandá el link y que se anoten solos</h2>
		{#if fallo}
			<p class="mt-1 text-error" role="alert">No se pudo leer el código. <button class="min-h-11 cursor-pointer font-bold underline" onclick={reintentar}>Probar de nuevo</button></p>
		{:else}
			<div class="mt-1 flex flex-wrap items-center gap-x-2 text-tenue">
				Código
				<button class="btn btn-ghost -mx-2 px-2 font-mono text-xl text-base-content" disabled={!codigo} aria-label="Copiar el código {codigo}" onclick={() => copiar(codigo, 'Código copiado.')}>
					{codigo || '········'}{#if codigo}<Icono nombre="copiar" class="size-4 text-tenue" />{/if}
				</button>
			</div>
		{/if}
	</div>
	<div class="grid grid-cols-2 gap-2">
		<!-- La acción principal de la pantalla es empezar: está en la barra de abajo. -->
		<a class="btn btn-secondary col-span-2 {codigo ? '' : 'btn-disabled'}" aria-disabled={!codigo} href={codigo ? whatsapp : undefined} target="_blank" rel="noreferrer"><Icono nombre="mensaje" />Mandar por WhatsApp</a>
		<button class="btn border-contorno" disabled={!codigo} onclick={() => copiar(link, 'Link copiado.')}>Copiar link</button>
		<button class="btn border-contorno" disabled={!codigo} onclick={() => (invitando = true)}>Invitar amigos</button>
	</div>
</section>

{#if invitando}<InviteFriendsModal tournament={torneo} inviteCode={codigo} onClose={() => (invitando = false)} />{/if}

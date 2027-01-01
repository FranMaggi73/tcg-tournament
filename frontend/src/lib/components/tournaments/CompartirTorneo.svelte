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

<section class="grid gap-2" aria-labelledby="t-compartir">
	<h2 id="t-compartir" class="text-lg">Mandá el link y que se anoten solos</h2>
	{#if fallo}
		<p class="text-error" role="alert">No se pudo leer el código. <button class="min-h-11 cursor-pointer font-semibold underline underline-offset-4" onclick={reintentar}>Probar de nuevo</button></p>
	{:else}
		<div class="grid grid-cols-3 gap-2">
			<!-- La acción principal de la pantalla es empezar: está en la barra de abajo. -->
			<a class="btn btn-suave px-1 {codigo ? '' : 'btn-disabled'}" aria-disabled={!codigo} href={codigo ? whatsapp : undefined} target="_blank" rel="noreferrer">WhatsApp</a>
			<button class="btn btn-suave px-1" disabled={!codigo} onclick={() => copiar(link, 'Link copiado.')}>Copiar link</button>
			<button class="btn btn-suave px-1" disabled={!codigo} onclick={() => (invitando = true)}>Invitar amigos</button>
		</div>
		<p class="flex items-center text-tenue">
			O pasá el código
			<button class="btn btn-ghost px-2 text-lg tracking-wide text-base-content" disabled={!codigo} aria-label="Copiar el código {codigo}" onclick={() => copiar(codigo, 'Código copiado.')}>
				{codigo || '········'}{#if codigo}<Icono nombre="copiar" class="size-4 text-tenue" />{/if}
			</button>
		</p>
	{/if}
</section>

{#if invitando}<InviteFriendsModal tournament={torneo} inviteCode={codigo} onClose={() => (invitando = false)} />{/if}

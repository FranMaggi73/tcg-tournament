<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ponerEnBarra } from '$lib/barra.svelte';
	import type { Tournament } from '$lib/types/firebase';
	import { estado, formato, plural } from '$lib/textos';
	import Icono from '$lib/components/ui/Icono.svelte';

	let { torneo, jugadores, justo = false, acciones } = $props<{ torneo: Tournament; jugadores: number; /** Hay poco lugar en la barra: en el celular no dice el formato. */ justo?: boolean; acciones?: Snippet }>();
	const como = $derived(formato(torneo.format));

	ponerEnBarra({ titulo, acciones: botones });
</script>

{#snippet botones()}{@render acciones?.()}{/snippet}

{#snippet titulo()}
	<a href="/" class="boton-icono -ml-3.5" aria-label="Volver a los torneos"><Icono nombre="atras" class="size-4" /></a>
	<div class="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
		<h1 class="truncate text-base leading-5.5 sm:text-lg" title={torneo.name}>{torneo.name}</h1>
		<p class="truncate text-xs leading-4 text-tenue sm:shrink-0 sm:text-sm">{estado(torneo)}, {plural(jugadores, 'jugador', 'jugadores')}<span class={justo ? 'max-sm:hidden' : ''}>, {como.charAt(0).toLowerCase() + como.slice(1)}</span></p>
	</div>
{/snippet}

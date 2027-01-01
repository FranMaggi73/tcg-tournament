<script lang="ts">
	import { inicial } from '$lib/textos';
	// La foto tiene que venir ya filtrada por `fotoVisible`. El nombre siempre está escrito al lado.
	let { nombre, foto = null, class: clase = 'size-10 text-lg' } = $props<{ nombre: string; foto?: string | null; class?: string }>();
</script>

<span class="titulo flex shrink-0 items-center justify-center overflow-hidden rounded-field bg-base-300 text-base-content {clase}" aria-hidden="true">
	{#if foto}<img src={foto} alt="" class="size-full object-cover" referrerpolicy="no-referrer" />{:else}{inicial(nombre)}{/if}
</span>

<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import Icono from './Icono.svelte';

	// `<dialog>` del navegador: el foco queda adentro, Escape cierra y al salir vuelve a donde estaba.
	let { titulo, onClose, children, acciones } = $props<{
		titulo: string;
		onClose: () => void;
		children: Snippet;
		acciones: Snippet;
	}>();

	const id = $props.id();
	let dialogo: HTMLDialogElement;

	onMount(() => {
		dialogo.showModal();
		return () => dialogo.close();
	});
</script>

<dialog bind:this={dialogo} class="modal modal-bottom sm:modal-middle" aria-labelledby="{id}-titulo" onclose={onClose}>
	<div class="modal-box flex max-h-[90dvh] flex-col gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-none sm:max-w-md sm:p-5">
		<div class="flex items-center justify-between gap-3">
			<h2 id="{id}-titulo" class="text-xl">{titulo}</h2>
			<button class="boton-icono -my-1 -mr-2.5" aria-label="Cerrar" onclick={onClose}><Icono nombre="cerrar" class="size-4" /></button>
		</div>
		<!-- El margen deja ver entero el contorno del foco. -->
		<div class="-mx-1 min-h-0 overflow-y-auto p-1">{@render children()}</div>
		<div class="flex flex-row-reverse gap-2 *:flex-1 sm:*:flex-none">{@render acciones()}</div>
	</div>
	<button class="modal-backdrop" tabindex="-1" aria-label="Cerrar" onclick={onClose}></button>
</dialog>

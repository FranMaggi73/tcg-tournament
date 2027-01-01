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
	<div class="modal-box flex max-h-[90dvh] flex-col gap-4 border border-base-300 p-5">
		<div class="flex items-start justify-between gap-3">
			<h2 id="{id}-titulo" class="pt-2 text-2xl">{titulo}</h2>
			<button class="btn btn-ghost btn-square -mt-1 -mr-2" aria-label="Cerrar" onclick={onClose}><Icono nombre="cerrar" /></button>
		</div>
		<div class="min-h-0 overflow-y-auto">{@render children()}</div>
		<div class="grid gap-2 sm:flex sm:flex-row-reverse">{@render acciones()}</div>
	</div>
	<button class="modal-backdrop" tabindex="-1" aria-label="Cerrar" onclick={onClose}></button>
</dialog>

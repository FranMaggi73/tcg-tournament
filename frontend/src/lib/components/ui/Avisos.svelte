<script lang="ts">
	import { avisos, cerrarAviso } from '$lib/avisos.svelte';
	import Dialogo from './Dialogo.svelte';
	import Icono from './Icono.svelte';
</script>

<!-- Arriba, para no tapar la acción principal, que está abajo. -->
<div class="pointer-events-none fixed inset-x-0 top-16 z-50 mx-auto flex max-w-md flex-col gap-2 px-4" aria-live="polite">
	{#each avisos.lista as aviso (aviso.id)}
		<div
			class="pointer-events-auto flex items-center gap-2 rounded-box py-1 pr-1 pl-4 shadow-lg {aviso.tipo === 'error' ? 'bg-error text-error-content' : 'bg-neutral text-neutral-content outline outline-contorno'}"
			role={aviso.tipo === 'error' ? 'alert' : undefined}
		>
			<Icono nombre={aviso.tipo === 'error' ? 'alerta' : 'tilde'} />
			<p class="flex-1 py-2 text-sm wrap-anywhere">{aviso.texto}</p>
			{#if aviso.accion}
				<button class="btn btn-ghost font-bold underline" onclick={() => { aviso.accion?.hacer(); cerrarAviso(aviso.id); }}>{aviso.accion.texto}</button>
			{/if}
			<button class="btn btn-ghost btn-square" aria-label="Cerrar aviso" onclick={() => cerrarAviso(aviso.id)}><Icono nombre="cerrar" /></button>
		</div>
	{/each}
</div>

{#if avisos.pregunta}
	{#key avisos.pregunta}
		<Dialogo titulo={avisos.pregunta.titulo} onClose={() => avisos.pregunta?.responder(false)}>
			<p class="text-base">{avisos.pregunta.texto}</p>
			{#snippet acciones()}
				<button class="btn {avisos.pregunta?.peligro ? 'btn-error' : 'btn-primary'}" onclick={() => avisos.pregunta?.responder(true)}>{avisos.pregunta?.boton}</button>
				<button class="btn btn-ghost" onclick={() => avisos.pregunta?.responder(false)}>Cancelar</button>
			{/snippet}
		</Dialogo>
	{/key}
{/if}

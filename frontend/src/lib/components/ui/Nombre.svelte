<script lang="ts">
	// El nombre entero queda al pasar el mouse y para los lectores de pantalla.
	let { completo, corto = completo } = $props<{ completo: string; corto?: string }>();
</script>

{#if corto === completo}{completo}{:else}<span title={completo}><span aria-hidden="true">{corto}</span><span class="sr-only">{completo}</span></span>{/if}

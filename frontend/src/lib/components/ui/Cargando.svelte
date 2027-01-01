<script lang="ts">
	let { texto = 'Cargando…' } = $props<{ texto?: string }>();
</script>

<div class="flex items-center justify-center gap-3 py-16 text-tenue" role="status">
	<span class="loading loading-spinner"></span>{texto}
</div>

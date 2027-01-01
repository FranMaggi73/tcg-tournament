<script lang="ts">
	import { page } from '$app/stores';
</script>

<div class="min-h-[80vh] flex flex-col items-center justify-center text-center px-5">
	<h1 class="text-2xl font-bold text-primary mb-2">
		{$page.status === 404 ? 'Esta página no existe' : 'Algo salió mal'}
	</h1>
	<p class="text-base-content/60 text-sm mb-6">
		{$page.status === 404 ? 'El link está mal escrito o esa parte de la app ya no está.' : 'Probá de nuevo en un rato.'}
	</p>
	<a href="/" class="btn btn-primary">Volver al inicio</a>
</div>

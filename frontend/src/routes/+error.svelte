<script lang="ts">
	import { page } from '$app/state';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	const noExiste = $derived(page.status === 404);
</script>

<div class="pagina max-w-xl">
	<Vacio principal titulo={noExiste ? 'Esta página no existe' : 'Algo salió mal'}>
		<p>{noExiste ? 'El link está mal escrito o esa parte de la app ya no está.' : 'Probá de nuevo en un rato.'}</p>
		<a href="/" class="btn btn-primary">Ir a mis torneos</a>
	</Vacio>
</div>

<script lang="ts" setup>
	import { getStores } from '$app/stores';
	import { goto } from '$app/navigation';
	import type { Pedido } from '$lib/types/pedidos';

	const { session } = getStores();

	let pedido: Pedido | null = null;

	// Protect the routes - require authentication
	if (!session.user) {
		goto('/');
	}
</script>

<slot />
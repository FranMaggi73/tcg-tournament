<script lang="ts" setup>
import { onMount } from "svelte";
import { PedidosAPI } from "$lib/services/pedidos_api";

let nombre = "";
let vendedor = "";
let loading = false;
let error: string | null = null;

onMount(() => {
	// Inicializar
});

function handleCreatePedido() {
	if (!nombre || !vendedor) {
		error = "Por favor complete todos los campos";
		return;
	}

	loading = true;
	PedidosAPI.crearPedido(nombre, vendedor)
		.then((pedido) => {
			loading = false;
			error = null;
			window.location.href = `/pedidos/${pedido.id}`;
		})
		.catch((err) => {
			loading = false;
			error = "Error al crear el pedido";
			console.error(err);
		});
}
</script>

<div class="container p-4">
	<div class="card">
		<div class="card-header">
			<h2 class="card-title">Nuevo Pedido</h2>
		</div>
		<div class="card-body">
			{loading && <div class="text-center">Cargando...</div>}
			{error && <div class="text-danger">{error}</div>}

			<div class="form-group">
				<label>Nombre del Pedido</label>
				<input type="text" bind:value={nombre} class="form-control" placeholder="Ej: Pedido Agosto" />
			</div>
			<div class="form-group">
				<label>Vendedor</label>
				<input type="text" bind:value={vendedor} class="form-control" placeholder="Nombre del vendedor" />
			</div>
			<button on:click={handleCreatePedido} class="btn btn-primary" disabled={loading}>
				{loading ? "Creando..." : "Crear Pedido"}
			</button>
		</div>
	</div>
</div>
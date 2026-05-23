<script lang="ts" setup>
import { onMount } from "svelte";
import { PedidosAPI } from "$lib/services/pedidos_api";

const dispatch = createEventDispatcher();

let showModal = false;
let costoEnvio = 0.0;
let loading = false;
let error: string | null = null;

function openModal() {
	showModal = true;
	costoEnvio = 0;
	error = null;
}

function closeModal() {
	showModal = false;
}

async function handleCerrarPedido(pedidoID: string) {
	if (costoEnvio <= 0) {
		error = "El costo de envío debe ser mayor a cero";
		return;
	}

	loading = true;
	error = null;

	try {
		await PedidosAPI.cerrarPedido(pedidoID, costoEnvio);
		closeModal();
		dispatch("closed", { success: true });
	} catch (err) {
		error = "Error al cerrar el pedido";
		loading = false;
	}
}
</script>

{#if showModal}
<div class="fixed inset-0 bg-black bg-opacity-50 z-10 flex items-center justify-center">
	<div class="card w-1/2">
		<div class="card-header">
			<h3 class="card-title">Cerrar Pedido</h3>
		</div>
		<div class="card-body">
			<div class="form-group">
				<label>Costo de Envío Total</label>
				<input type="number" bind:value={costoEnvio} class="form-control" step="0.01" placeholder="0.00" />
			</div>
			{error && <div class="text-danger">{error}</div>}
			<div class="flex justify-end gap-2">
				<button class="btn btn-secondary" on:click={closeModal}>Cancelar</button>
				<button class="btn btn-primary" disabled={loading} on:click={() => handleCerrarPedido(pedidoID)}>
					{loading ? "Cerrando..." : "Cerrar Pedido"}
				</button>
			</div>
		</div>
	</div>
</div>
{/if}

<style>
.bg-black {
	background-color: black;
}
</style>
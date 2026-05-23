<script lang="ts" setup>
import { onMount } from "svelte";
import { PedidosAPI } from "$lib/services/pedidos_api";

let pedido: any = null;
let error: string | null = null;
let loading = true;
let inviteCode = "";

// Obtener el código de invitación de la ruta
const { params } = useRouteData();
inviteCode = params.inviteCode;

onMount(async () => {
	try {
		pedido = await PedidosAPI.getPedidoByInviteCode(inviteCode);
		error = null;
	} catch (err) {
		error = "Error al cargar el pedido o código inválido";
	} finally {
		loading = false;
	}
});

async function handleJoinPedido() {
	if (!pedido) return;
	try {
		await PedidosAPI.joinPedido(pedido.id);
		error = null;
		// Redirigir al detalle del pedido
		window.location.href = `/pedidos/${pedido.id}`;
	} catch (err) {
		error = "Error al unirse al pedido";
	}
}
</script>

<div class="container p-4">
	{#if loading}
		<div class="text-center">Cargando...</div>
	{/if}
	{#if error}
		<div class="text-danger">{error}</div>
	{/if}

	{#if pedido}
		<div class="card">
			<div class="card-header">
				<h2 class="card-title">{pedido.nombre}</h2>
				<div class="text-sm">Organizado por: {pedido.organizadorId}</div>
				<div class="text-sm">Vendedor: {pedido.vendedor}</div>
				<div class="text-sm">Estado: {pedido.estado}</div>
			</div>
			<div class="card-body">
				<div class="alert alert-info">
					¿Estás seguro de que quieres unirte a este pedido?
				</div>
				<button class="btn btn-primary" on:click={handleJoinPedido}>
					Unirse al Pedido
				</button>
			</div>
		</div>
	{/if}
</div>
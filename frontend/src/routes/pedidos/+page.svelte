<script lang="ts" setup>
	import { onMount, createEventDispatcher } from "svelte";
	import { PedidosAPI } from "$lib/services/pedidos_api";
	import type { Pedido, PedidoDetalle } from "$lib/types/pedidos";
	import moment from "moment";
	import { goto } from '$app/navigation';

	const dispatch = createEventDispatcher();

	let pedidosOrganizador: Pedido[] = [];
	let pedidosParticipante: Pedido[] = [];
	let loading = true;
	let error: string | null = null;

	onMount(async () => {
		try {
			const data = await PedidosAPI.getPedidosUsuario();
			pedidosOrganizador = data.como_organizador;
			pedidosParticipante = data.como_participante;
			error = null;
		} catch (err) {
			error = "Error al cargar los pedidos";
		} finally {
			loading = false;
		}
	});

	function crearNuevoPedido() {
		goto('/pedidos/nuevo');
	}

	function joinPedido(pedido: Pedido) {
		goto(`/pedidos/${pedido.id}/unirse`);
	}

	function viewPedido(pedido: Pedido) {
		goto(`/pedidos/${pedido.id}`);
	}

	function getEstadoBadgeClass(estado: string): string {
		switch (estado) {
			case "abierto": return "bg-primary";
			case "cerrado": return "bg-warning text-dark";
			case "en_camino": return "bg-info";
			case "entregado": return "bg-success";
			default: return "bg-secondary";
		}
	}
</script>

<template>
	<div class="container p-4">
		<div class="card">
			<div class="card-header">
				<h2 class="card-title">Mis Pedidos</h2>
				<button on:click={crearNuevoPedido} class="btn btn-primary btn-sm">Nuevo Pedido</button>
			</div>
			<div class="card-body">
				{loading && <div class="text-center">Cargando...</div>}
				{error && <div class="text-danger">{error}</div>}

				<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div class="card">
						<div class="card-header">
							<h3 class="card-title">Como Organizador</h3>
						</div>
						<div class="card-body">
							{#each pedidosOrganizador as pedido}
							<div class="alert alert-info cursor-pointer" on:click={() => viewPedido(pedido)}>
								<div class="flex justify-between items-center">
									<div {
										strong>{pedido.nombre}</strong>
										<div class="text-sm">{pedido.vendedor}</div>
									</div>
									<div class="text-sm">
										{moment(pedido.creadoEn.toDate()).format("DD/MM/YYYY")}
									</div>
								</div>
								<div class="text-sm">
									Estado: <span class="badge {getEstadoBadgeClass(pedido.estado)}">{pedido.estado}</span>
								</div>
							</div>
							{/each}
							{if pedidosOrganizador.length === 0}
								<p class="text-muted text-center">No tienes pedidos como organizador</p>
							{/if}
						</div>
					</div>

					<div class="card">
						<div class="card-header">
							<h3 class="card-title">Pedidos donde participo</h3>
						</div>
						<div class="card-body">
							{#each pedidosParticipante as pedido}
							<div class="alert alert-info cursor-pointer" on:click={() => viewPedido(pedido)}>
								<div class="flex justify-between items-center">
									<div>
										<strong>{pedido.nombre}</strong>
										<div class="text-sm">{pedido.vendedor}</div>
									</div>
									<div class="text-sm">
										{moment(pedido.creadoEn.toDate()).format("DD/MM/YYYY")}
									</div>
								</div>
								<div class="text-sm">
									Estado: <span class="badge {getEstadoBadgeClass(pedido.estado)}">{pedido.estado}</span>
								</div>
							</div>
							{/each}
							{if pedidosParticipante.length === 0}
								<p class="text-muted text-center">No participas en ningún pedido</p>
							{/if}
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<style>
.cursor-pointer { cursor: pointer; }
</style>
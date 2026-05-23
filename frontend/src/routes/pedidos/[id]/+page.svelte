<script lang="ts" setup>
	import { onMount, createEventDispatcher } from "svelte";
	import { PedidosAPI } from "$lib/services/pedidos_api";
	import type { PedidoDetalle, Participante, Carta } from "$lib/types/pedidos";
	import { goto } from '$app/navigation';

	let pedido: PedidoDetalle | null = null;
	let misCartas: Carta[] = [];
	let loading = true;
	let error: string | null = null;
	let showInvitarAmigosModal = false;

	onMount(async () => {
		const id = $params.id;
		try {
			pedido = await PedidosAPI.getPedido(id);
			error = null;
		} catch (err) {
			error = "Error al cargar el pedido";
		} finally {
			loading = false;
		}
	});

	async function handleInvitarAmigos() {
		showInvitarAmigosModal = true;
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

	function calcularTotalParticipante(participante: Participante): number {
		return participante.cartas.reduce((acc, carta) => acc + (carta.precioUnitario * carta.cantidad), 0);
	}
</script>

<div class="container p-4">
	{#if loading}
		<div class="text-center py-20">
			<span class="loading loading-lg loading-ring"></span>
		</div>
	{:else if pedido}
		<div class="card">
			<div class="card-header">
				<h2 class="card-title">{pedido.nombre}</h2>
				<div class="card-actions">
					<button class="btn btn-primary" on:click={handleInvitarAmigos}>
						📤 Invitar Amigos
					</button>
				</div>
			</div>
			<div class="card-body">
				<div class="grid grid-cols-1 md:grid-cols-3 gap-6">
					<!-- Resumen del Pedido -->
					<div class="card">
						<div class="card-header">
							<h3 class="card-title">Resumen del Pedido</h3>
						</div>
						<div class="card-body">
							<p><strong>Vendedor:</strong> {pedido.vendedor}</p>
							<p><strong>Organizador:</strong> {pedido.organizadorId}</p>
							<p><strong>Estado:</strong> <span class="badge {getEstadoBadgeClass(pedido.estado)}">{pedido.estado}</span></p>
							<p><strong>Invite Code:</strong> {pedido.inviteCode}</p>
							{#if pedido.costoEnvio && pedido.costoEnvio > 0}
								<p><strong>Costo de Envío:</strong> ${pedido.costoEnvio}</p>
							{/if}
							{#if pedido.traking}
								<p><strong>Traking:</strong> {pedido.traking} ({pedido.courier})</p>
							{/if}
						</div>
					</div>

					<!-- Participantes -->
					<div class="card">
						<div class="card-header">
							<h3 class="card-title">Participantes</h3>
							<span class="badge">{pedido.participantes.length}</span>
						</div>
						<div class="card-body">
							{#each pedido.participantes as participante}
								<div class="alert alert-info">
									<div class="flex justify-between items-center">
										<div>
											<strong>{participante.nombre}</strong>
											<div class="text-sm">{participante.email}</div>
										</div>
										<div class="text-sm">
											Total: <strong>${calcularTotalParticipante(participante)}</strong>
										</div>
									</div>
									<!-- Lista de cartas del participante -->
									<div class="mt-2">
										{#each participante.cartas as carta}
											<div class="badge mx-1">
												{carta.nombre} x{carta.cantidad}
											</div>
										{/each}
									</div>
								</div>
							{:else}
								<p class="text-muted text-center">No hay participantes aún</p>
							{/if}
						</div>
					</div>

					<!-- Acciones Rápidas -->
					<div class="card">
						<div class="card-header">
							<h3 class="card-title">Acciones Rápidas</h3>
						</div>
						<div class="card-body">
							<button class="btn btn-primary w-full mb-2" on:click={() => window.location.href = `/pedidos/${pedido.id}/unirse`}>
								Unirse al Pedido
							</button>
							<button class="btn btn-success w-full mb-2" on:click={() => window.location.href = `/pedidos/${pedido.id}/mis-cartas`}>
								Agregar/Editar Mis Cartas
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	{:else}
		<div class="card">
			<div class="card-header">
				<h2 class="card-title">Error</h2>
			</div>
			<div class="card-body">
				<p>{error}</p>
			</div>
		</div>
	{/if}

	{#if showInvitarAmigosModal}
		<InvitarAmigosModal
			tournament={pedido}
			onClose={() => showInvitarAmigosModal = false}
		/>
	{/if}
</div>

<style>
.card-actions {
	display: flex;
	gap: 1rem;
}
</style>

<script lang="ts">
	function getEstadoBadgeClass(estado: string): string {
		switch (estado) {
			case "abierto": return "bg-primary";
			case "cerrado": return "bg-warning text-dark";
			case "en_camino": return "bg-info";
			case "entregado": return "bg-success";
			default: return "bg-secondary";
		}
	}

	function calcularTotalParticipante(participante: any): number {
		return participante.cartas.reduce((acc: number, carta: any) => acc + (carta.precioUnitario * carta.cantidad), 0);
	}
</script>
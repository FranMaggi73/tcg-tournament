<script lang="ts" setup>
	import { onMount } from "svelte";
	import { PedidosAPI } from "$lib/services/pedidos_api";
	import type { PedidoDetalle, Carta } from "$lib/types/pedidos";

	let pedido: PedidoDetalle | null = null;
	let misCartas: Carta[] = [];
	let loading = true;
	let error: string | null = null;
	let nombreBuscador = "";
	let resultadosBusqueda: any[] = [];
	let buscando = false;

	onMount(async () => {
		const id = $params.id;
		try {
			pedido = await PedidosAPI.getPedido(id);
			// Obtener mis cartas (necesitamos el UID del usuario)
			// En una implementación real, obtendríamos el UID del authStore
			const uid = "usuario_actual"; // Placeholder
			// Por ahora, simularemos que el usuario actual tiene estas cartas
			if (pedido && pedido.participantes) {
				const participante = pedido.participantes.find(p => p.uid === uid);
				if (participante) {
					misCartas = participante.cartas;
				}
			}
			error = null;
		} catch (err) {
			error = "Error al cargar el pedido";
		} finally {
			loading = false;
		}
	});

	async function buscarCartas() {
		if (!nombreBuscador.trim()) {
			resultadosBusqueda = [];
			return;
		}
		buscando = true;
		try {
			const response = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${encodeURIComponent(nombreBuscador)}&num=10&offset=0`);
			const data = await response.json();
			resultadosBusqueda = data.get ? data.get.cards : data.data || [];
		} catch (err) {
			console.error("Error buscando cartas:", err);
			resultadosBusqueda = [];
		} finally {
			buscando = false;
		}
	}

	function agregarCarta(carta: any) {
		// Mostrar un modal para ingresar cantidad y precio, o asumir valores por defecto
		const nuevaCarta = {
			id: `carta_${Date.now()}`,
			nombre: carta.name,
			imagen: carta.card_images[0].image_url_small,
			cardId: carta.id,
			cantidad: 1,
			precioUnitario: 0,
			subtotal: 0
		};
		misCartas = [...misCartas, nuevaCarta];
		nombreBuscador = "";
		resultadosBusqueda = [];
	}

	function eliminarCarta(cartaId: string) {
		misCartas = misCartas.filter(c => c.id !== cartaId);
	}

	async function guardarCambios() {
		if (!pedido) return;
		// En una implementación real, enviaríamos las cartas al backend
		alert("Función no implementada: guardar cambios en el backend");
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
				<h2 class="card-title">Mis Cartas - {pedido.nombre}</h2>
				<p class="text-muted">Agrega o edita tus cartas para este pedido</p>
			</div>
			<div class="card-body">
				<!-- Buscador de cartas -->
				<div class="card">
					<div class="card-header">
						<h3 class="card-title">Buscar Cartas</h3>
					</div>
					<div class="card-body">
						<div class="form-group">
							<input
								type="text"
								bind:value={nombreBuscador}
								placeholder="Nombre de la carta (YGOPRODECK)"
								class="input input-bordered w-full"
							/>
							<button
								on:click={buscarCartas}
								class="btn btn-primary mt-2"
								disabled={buscando}
							>
								{buscando ? "Buscando..." : "Buscar"}
							</button>
						</div>
						{#if resultadosBusqueda.length > 0}
							<div class="grid grid-cols-2 gap-2 mt-4">
								{#each resultadosBusqueda as carta}
									<div class="card cursor-pointer" on:click={() => agregarCarta(carta)}>
										<div class="card-header">
											<h4 class="card-title">{carta.name}</h4>
										</div>
										<div class="card-body">
											<img src={carta.card_images[0].image_url_small} alt={carta.name} class="w-full h-32 object-cover" />
											<button class="btn btn-primary btn-sm mt-2">Agregar</button>
										</div>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</div>

				<!-- Mis Cartas -->
				<div class="card">
					<div class="card-header">
						<h3 class="card-title">Mis Cartas</h3>
						<span class="badge">{misCartas.length}</span>
					</div>
					<div class="card-body">
						{#each misCartas as carta}
							<div class="alert alert-info">
								<div class="flex justify-between items-center">
									<div class="flex items-center gap-3">
										<img src={carta.imagen} alt={carta.nombre} class="w-12 h-12 object-cover" />
										<div>
											<strong>{carta.nombre}</strong>
											<div class="text-sm">ID: {carta.cardId}</div>
										</div>
									</div>
									<div class="flex items-center gap-3">
										<input
											type="number"
											bind:value={carta.cantidad}
											min="1"
											class="input input-bordered w-20"
										/>
										<input
											type="number"
											bind:value={carta.precioUnitario}
											step="0.01"
											min="0"
											class="input input-bordered w-32"
											placeholder="Precio unitario"
										/>
										<button
											class="btn btn-error btn-sm"
											on:click={() => eliminarCarta(carta.id)}
										>
											Eliminar
										</button>
									</div>
								</div>
								<div class="text-right text-sm">
									Subtotal: <strong>${(carta.cantidad * carta.precioUnitario).toFixed(2)}</strong>
								</div>
							</div>
						{/each}
						{#if misCartas.length === 0}
							<p class="text-muted text-center">No has agregado cartas aún</p>
						{/if}
					</div>
				</div>

				<!-- Acción Guardar -->
				<div class="card-footer text-right">
					<button
						class="btn btn-primary btn-lg"
						on:click={guardarCambios}
						disabled={misCartas.length === 0}
					>
						Guardar Cambios
					</button>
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
</div>

<style>
.card-actions {
	display: flex;
	gap: 1rem;
}
</style>
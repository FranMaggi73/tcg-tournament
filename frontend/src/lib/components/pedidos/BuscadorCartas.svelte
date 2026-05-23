<script lang="ts" setup>
import { onMount, createEventDispatcher } from "svelte";
import { json } from "$app/http";
import { PedidosAPI } from "$lib/services/pedidos_api";

const dispatch = createEventDispatcher();

let searchText = "";
let loading = false;
let error: string | null = null;
let results: any[] = [];

onMount(() => {
	// Inicializar
});

async function buscarCartas() {
	if (!searchText) return;

	loading = true;
	error = null;

	try {
		// Usar la API de YGOPRODECK
		const response = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${searchText}&num=10&offset=0`);
		if (!response.ok) {
			throw new Error("Error al buscar cartas");
		}
		const data = await response.json();
		results = data["data"];
		loading = false;
	} catch (err) {
		error = "Error al buscar cartas";
		loading = false;
	}
}

function seleccionarCarta(card: any) {
	dispatch("select", {
		cardId: card.id,
		nombre: card.name,
		imagen: card.card_images[0].image_url_small,
	});
	searchText = "";
	results = [];
}
</script>

<div class="input-group mb-2">
	<input type="text" bind:value={searchText} class="form-control" placeholder="Buscar carta..." />
	<button class="btn btn-primary" on:click={buscarCartas} disabled={loading}>
		{loading ? "Buscando..." : "Buscar"}
	</button>
</div>

{#if error}
	<div class="text-danger">{error}</div>
{/if}

{#if results.length > 0}
	<div class="grid grid-cols-2 gap-2">
		{#each results as card}
		<div class="card cursor-pointer" on:click={() => seleccionarCarta(card)}>
			<div class="card-body">
				<img src={card.card_images[0].image_url_small} alt={card.name} class="w-100" />
				<div class="text-center">{card.name}</div>
			</div>
		</div>
		{/each}
	</div>
{/if}
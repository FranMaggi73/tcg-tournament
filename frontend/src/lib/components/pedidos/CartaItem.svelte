<script lang="ts" setup>
export let carta: any;
export let onEdit: (carta: any) => void;
export let onDelete: (cartaId: string) => void;
</script>

<div class="alert">
	<div class="flex justify-between">
		<div>
			<strong>{carta.nombre}</strong>
			<div class="text-sm">Cantidad: {carta.cantidad}</div>
		</div>
		<div class="text-sm">
			<span class="badge bg-info">{carta.precioUnitario} c/u</span>
			<span class="badge bg-secondary">Total: {carta.subtotal}</span>
		</div>
	</div>
	<div class="mt-2 flex gap-2">
		<button class="btn btn-sm btn-primary" on:click={() => onEdit(carta)}>Editar</button>
		<button class="btn btn-sm btn-danger" on:click={() => onDelete(carta.id)}>Eliminar</button>
	</div>
</div>

<style>
.alert {
	padding: 10px;
	margin-bottom: 8px;
	border-radius: 4px;
	border: 1px solid #e0e0e0;
}
</style>
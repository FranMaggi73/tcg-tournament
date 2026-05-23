<script lang="ts" setup>
export let participante: any;
export let total: number;
</script>

<div class="alert">
	<div class="flex justify-between">
		<div>
			<strong>{participante.nombre}</strong>
			<div class="text-sm">{participante.email}</div>
		</div>
		<div class="text-sm">
			<span class="badge bg-success">{total.toFixed(2)}</span>
		</div>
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
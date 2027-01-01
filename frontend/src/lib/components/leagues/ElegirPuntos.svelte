<script lang="ts">
	import { MAX_PUESTOS, MAX_PUNTOS } from '$lib/liga/tabla';
	import { puesto } from '$lib/textos';

	// Un campo vacío vale `null`: quien lo usa revisa con `puntosValidos` antes de guardar.
	let { points = $bindable(), rest = $bindable() } = $props<{ points: (number | null)[]; rest: number | null }>();
</script>

<fieldset>
	<legend class="mb-1 font-medium">Puntos por puesto</legend>
	<div class="grid grid-cols-5 gap-2">
		{#each points as _, i (i)}
			<label class="grid gap-0.5 text-center text-sm text-tenue">{puesto(i + 1)}
				<input type="number" inputmode="numeric" min="0" max={MAX_PUNTOS} class="campo sin-flechas px-1 text-center font-semibold text-base-content" bind:value={points[i]} />
			</label>
		{/each}
		<label class="grid gap-0.5 text-center text-sm text-tenue">Resto
			<input type="number" inputmode="numeric" min="0" max={MAX_PUNTOS} class="campo sin-flechas px-1 text-center font-semibold text-base-content" bind:value={rest} />
		</label>
	</div>
	<div class="-ml-2 flex">
		{#if points.length < MAX_PUESTOS}<button type="button" class="btn btn-ghost btn-sm toque mt-1 px-2 text-marca" onclick={() => (points = [...points, rest])}>Agregar el {puesto(points.length + 1)}</button>{/if}
		{#if points.length > 1}<button type="button" class="btn btn-ghost btn-sm toque mt-1 px-2 font-normal text-tenue" onclick={() => (points = points.slice(0, -1))}>Quitar el {puesto(points.length)}</button>{/if}
	</div>
</fieldset>

<style>
	.sin-flechas {
		appearance: textfield;
	}
	.sin-flechas::-webkit-inner-spin-button {
		appearance: none;
	}
</style>

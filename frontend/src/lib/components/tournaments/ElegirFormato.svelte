<script lang="ts">
	let { format = $bindable() } = $props<{ format: 'BO1' | 'BO3' }>();
	const id = $props.id();
	const opciones = [
		{ valor: 'BO3', texto: 'Al mejor de 3', detalle: 'Gana quien llega a 2 duelos' },
		{ valor: 'BO1', texto: 'A un duelo', detalle: 'Más rápido, no oficial' }
	];
</script>

<fieldset>
	<legend class="mb-1 font-medium">Partidas</legend>
	<div class="grid grid-cols-2 gap-2">
		{#each opciones as o (o.valor)}
			<label class="flex cursor-pointer flex-col rounded-field border border-base-300 px-3 py-2 hover:bg-base-200 has-checked:border-marca has-checked:bg-suave has-checked:text-marca has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-marca">
				<input type="radio" class="sr-only" name="formato-{id}" value={o.valor} bind:group={format} />
				<span class="font-semibold">{o.texto}</span>
				<span class="text-sm">{o.detalle}</span>
			</label>
		{/each}
	</div>
</fieldset>

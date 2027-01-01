<script lang="ts">
	let { opciones, elegida = $bindable(), nombre } = $props<{
		opciones: { id: string; texto: string }[];
		elegida: string;
		/** Qué se está eligiendo, para quien usa lector de pantalla. */
		nombre: string;
	}>();

	function mover(e: KeyboardEvent, i: number) {
		const paso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
		if (!paso) return;
		e.preventDefault();
		const destino = opciones[(i + paso + opciones.length) % opciones.length];
		elegida = destino.id;
		document.getElementById(`pestana-${destino.id}`)?.focus();
	}
</script>

<div class="flex border-b border-base-300" role="tablist" aria-label={nombre}>
	{#each opciones as o, i (o.id)}
		<button
			id="pestana-{o.id}"
			role="tab"
			aria-selected={elegida === o.id}
			aria-controls="panel-{o.id}"
			tabindex={elegida === o.id ? 0 : -1}
			class="-mb-px min-h-11 flex-1 cursor-pointer border-b-2 px-1 text-sm font-medium whitespace-nowrap sm:flex-none sm:px-4 {elegida === o.id ? 'border-marca text-marca' : 'border-transparent text-tenue hover:border-base-300 hover:text-base-content active:text-marca'}"
			onclick={() => (elegida = o.id)}
			onkeydown={(e) => mover(e, i)}
		>
			{o.texto}
		</button>
	{/each}
</div>

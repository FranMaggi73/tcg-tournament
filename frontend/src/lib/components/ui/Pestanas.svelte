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
			class="titulo -mb-px min-h-12 flex-1 cursor-pointer border-b-3 px-1 text-lg whitespace-nowrap sm:flex-none sm:px-6 {elegida === o.id ? 'border-marca' : 'border-transparent text-tenue hover:text-base-content'}"
			onclick={() => (elegida = o.id)}
			onkeydown={(e) => mover(e, i)}
		>
			{o.texto}
		</button>
	{/each}
</div>

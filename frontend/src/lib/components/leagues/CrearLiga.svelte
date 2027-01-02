<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { mensajeDe } from '$lib/avisos.svelte';
	import { PUNTOS, puntosValidos, RESTO } from '$lib/liga/tabla';
	import { leagueApi } from '$lib/services/league';
	import { olvidarMisLigas } from '$lib/stores/misLigas.svelte';
	import Dialogo from '$lib/components/ui/Dialogo.svelte';
	import ElegirPuntos from './ElegirPuntos.svelte';

	let { onClose } = $props<{ onClose: () => void }>();

	let name = $state(`Liga ${new Date().getFullYear()}`);
	let points = $state<(number | null)[]>([...PUNTOS]);
	let rest = $state<number | null>(RESTO);
	let creando = $state(false);
	let error = $state('');
	let campo: HTMLInputElement;

	onMount(() => campo.select());

	async function crear() {
		if (creando) return;
		error = '';
		creando = true;
		try {
			const id = await leagueApi.createLeague({ name, ...puntosValidos(points, rest) });
			olvidarMisLigas();
			await goto(`/leagues/${id}`);
		} catch (e) {
			error = mensajeDe(e);
		} finally {
			creando = false;
		}
	}
</script>

<Dialogo titulo="Crear liga" {onClose}>
	<div class="grid gap-4">
		<label class="grid gap-1">
			<span class="font-medium">Nombre</span>
			<input bind:this={campo} type="text" class="campo" maxlength="60" bind:value={name} onkeydown={(e) => e.key === 'Enter' && crear()} />
		</label>
		<ElegirPuntos bind:points bind:rest />
		<p class="text-sm text-tenue">Cada torneo de la liga da estos puntos según el puesto final. Los podés cambiar después.</p>
		{#if error}<p class="text-error" role="alert">{error}</p>{/if}
	</div>
	{#snippet acciones()}
		<button class="btn btn-primary" onclick={crear} disabled={creando}>{#if creando}<span class="loading loading-spinner loading-sm"></span>{/if}Crear liga</button>
		<button class="btn btn-ghost" onclick={onClose}>Cancelar</button>
	{/snippet}
</Dialogo>

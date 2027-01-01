<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { mensajeDe } from '$lib/avisos.svelte';
	import { tournamentApi } from '$lib/services/tournament_api';
	import { olvidarMisTorneos } from '$lib/stores/misTorneos.svelte';
	import Dialogo from '$lib/components/ui/Dialogo.svelte';
	import ElegirFormato from './ElegirFormato.svelte';

	let { onClose } = $props<{ onClose: () => void }>();

	// Ya viene con un nombre que sirve: se puede crear sin escribir nada.
	const dia = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
	let name = $state(`Torneo del ${dia.replace(',', '')}`);
	let format = $state<'BO1' | 'BO3'>('BO3');
	let isLoading = $state(false);
	let errorMessage = $state('');
	let campo: HTMLInputElement;

	onMount(() => campo.select());

	async function handleCreate() {
		if (isLoading) return;
		errorMessage = '';
		if (!name.trim()) {
			errorMessage = 'Ponele un nombre al torneo.';
			campo.focus();
			return;
		}
		isLoading = true;
		try {
			const result = await tournamentApi.createTournament(name, format);
			olvidarMisTorneos();
			await goto(`/tournaments/${result.id}/manage`);
		} catch (e) {
			errorMessage = mensajeDe(e);
		} finally {
			isLoading = false;
		}
	}
</script>

<Dialogo titulo="Crear torneo" {onClose}>
	<div class="grid gap-5 p-1">
		<label class="grid gap-1.5">
			<span class="font-semibold">Nombre</span>
			<input bind:this={campo} type="text" class="input w-full border-contorno" maxlength="100" bind:value={name} onkeydown={(e) => e.key === 'Enter' && handleCreate()} />
		</label>
		<ElegirFormato bind:format />
		{#if errorMessage}<p class="text-error" role="alert">{errorMessage}</p>{/if}
	</div>
	{#snippet acciones()}
		<button class="btn btn-primary" onclick={handleCreate} disabled={isLoading}>
			{#if isLoading}<span class="loading loading-spinner loading-sm"></span>{/if}
			Crear torneo
		</button>
		<button class="btn btn-ghost" onclick={onClose}>Cancelar</button>
	{/snippet}
</Dialogo>

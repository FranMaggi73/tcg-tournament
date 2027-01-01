<script lang="ts">
	import type { MyTournament } from '$lib/services/tournament';
	import { estado, formato, plural, puesto } from '$lib/textos';
	import Icono from '$lib/components/ui/Icono.svelte';

	let { entrada, codigo = '' } = $props<{ entrada: MyTournament; codigo?: string }>();
	const t = $derived(entrada.tournament);
	const jugando = $derived(t.status === 'playing');
</script>

<li>
	<a
		href="/tournaments/{t.id}{entrada.isJudge ? '/manage' : ''}"
		class="papeleta flex min-h-18 items-center gap-3 px-4 py-3 hover:border-contorno {jugando ? 'border-l-6 border-l-primary' : ''}"
	>
		<span class="min-w-0 flex-1">
			<span class="titulo line-clamp-2 {jugando ? 'text-2xl' : 'text-xl'}">{t.name}</span>
			<span class="mt-1 flex flex-wrap gap-x-3 text-sm text-tenue">
				<span class={jugando ? 'font-semibold text-base-content' : ''}>{t.status === 'registration' ? formato(t.format) : estado(t)}</span>
				{#if entrada.isJudge}<span>Sos juez</span>{/if}
				{#if entrada.me?.rank}<span>{t.status === 'completed' ? 'Terminaste' : 'Vas'} {puesto(entrada.me.rank)}, {plural(entrada.me.totalScore, 'punto', 'puntos')}</span>{/if}
				{#if codigo}<span>Código <span class="font-mono text-base-content">{codigo}</span></span>{/if}
			</span>
		</span>
		<Icono nombre="adelante" class="size-5 text-tenue" />
	</a>
</li>

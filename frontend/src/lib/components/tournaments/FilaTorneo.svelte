<script lang="ts">
	import type { MyTournament } from '$lib/services/tournament';
	import { estado, puesto } from '$lib/textos';

	// Lo que se está jugando va grande. No lleva el recorrido: con mi ficha sola no es seguro cuáles rondas jugué. Y lo demás, en un renglón que dice en qué está.
	let { entrada, codigo = '' } = $props<{ entrada: MyTournament; codigo?: string }>();
	const t = $derived(entrada.tournament);
	const me = $derived(entrada.me);
	const jugando = $derived(t.status === 'playing');
	const detalle = $derived([estado(t), me?.rank && `vas ${me.wins}–${me.losses}`, entrada.isJudge && 'sos juez'].filter(Boolean).join(', '));
</script>

<li>
	<a href="/tournaments/{t.id}{entrada.isJudge ? '/manage' : ''}" class="group -mx-2 flex items-center gap-4 rounded-field px-2 hover:bg-base-200 active:bg-base-300 {jugando ? 'min-h-14' : 'min-h-11'}">
		<span class="min-w-0 flex-1">
			<span class="block truncate {jugando ? 'text-lg leading-6.5 font-semibold' : t.status === 'registration' ? 'font-medium' : 'text-tenue'}" title={t.name}>{t.name}</span>
			{#if jugando}<span class="block text-sm text-tenue tabular-nums">{detalle}</span>{/if}
		</span>
		{#if t.status === 'registration'}
			<span class="shrink-0 text-sm text-tenue">{#if codigo}<span class="sr-only">Código </span><span class="font-medium text-base-content">{codigo}</span>{:else}Por empezar{/if}</span>
		{:else if me?.rank}
			<span class="shrink-0 tabular-nums {jugando ? 'text-2xl font-semibold' : 'text-sm text-tenue'}">{jugando ? '' : 'Saliste '}{puesto(me.rank)}</span>
		{:else if !jugando}<span class="shrink-0 text-sm text-tenue">Terminado</span>{/if}
	</a>
</li>

<script lang="ts">
	import { generateStandingsCSV, downloadCSV } from '$lib/services/export';
	import { desempate, type Criterio } from '$lib/torneo/desempate';
	import { compareStandings } from '$lib/torneo/suizo';
	import { porcentaje, puesto } from '$lib/textos';
	import type { Player } from '$lib/types/firebase';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	// Usa los jugadores que la página ya tiene: no hace ninguna lectura propia.
	let { tournamentId, players, note = '', yo = '' } = $props<{
		tournamentId: string;
		players: Player[];
		note?: string;
		/** Mi id, para marcar mi fila. */
		yo?: string;
	}>();

	const sinResultados = $derived(players.every((p: Player) => !p.rank && !p.totalScore && !p.losses));
	// Sin puesto guardado (torneos sin migrar) vale el lugar en la lista.
	const filas = $derived([...players].sort(compareStandings).map((p: Player, i: number) => ({ ...p, rank: p.rank || i + 1 })));
	let abierta = $state('');

	/** Contra quién se desempató cada fila: la de abajo si están iguales en puntos y, si no, la de arriba. */
	const motivos = $derived(
		filas.map((p, i) => {
			const abajo = filas[i + 1] && desempate(p, filas[i + 1]);
			if (abajo) return { criterio: abajo, rival: filas[i + 1], gana: true };
			const arriba = filas[i - 1] && desempate(filas[i - 1], p);
			return arriba ? { criterio: arriba, rival: filas[i - 1], gana: false } : null;
		})
	);

	const COLUMNAS = [
		{ campo: 'opponentWinPct', corto: 'Rivales', largo: 'Partidas que ganaron sus rivales', valor: (p: Player) => porcentaje(p.opponentWinPct) },
		{ campo: 'opponentOpponentWinPct', corto: 'Rivales de rivales', largo: 'Partidas que ganaron los rivales de sus rivales', valor: (p: Player) => porcentaje(p.opponentOpponentWinPct) },
		{ campo: 'lostRoundsSquared', corto: 'Rondas perdidas', largo: 'Rondas que perdió, al cuadrado y sumadas', valor: (p: Player) => `${p.lostRoundsSquared ?? 0}` }
	] as const;

	/** Para el celular, donde no entran las columnas: los números que hicieron falta para separarlo de sus vecinos. */
	function resumen(i: number): string {
		if (filas.some((p, j) => j !== i && p.rank === filas[i].rank)) return 'Puesto compartido';
		const criterios = [i > 0 && desempate(filas[i - 1], filas[i]), i < filas.length - 1 && desempate(filas[i], filas[i + 1])].filter((x) => !!x);
		if (criterios.length === 0) return '';
		const hasta = Math.max(...criterios.map((x) => (COLUMNAS.findIndex((col) => col.campo === x) + COLUMNAS.length) % COLUMNAS.length));
		const numeros = COLUMNAS.slice(0, hasta + 1).map((col) => col.valor(filas[i]));
		return `Desempate: ${numeros.join(', ')}${criterios.includes('entre-ellos') ? ' y partido entre ellos' : ''}`;
	}

	const PORQUE: Record<Exclude<Criterio, 'iguales'>, string> = {
		opponentWinPct: 'tuvo rivales que ganaron más',
		opponentOpponentWinPct: 'los rivales de sus rivales ganaron más',
		lostRoundsSquared: 'perdió en rondas más tardías',
		'entre-ellos': 'le fue mejor en los partidos entre ellos'
	};

	function explicar(i: number): string {
		const m = motivos[i];
		const juntos = filas.filter((p, j) => j !== i && p.rank === filas[i].rank).map((p) => p.name);
		if (juntos.length > 0) return `Comparte el puesto con ${new Intl.ListFormat('es').format(juntos)}: están iguales en todo.`;
		if (!m) return 'Los puntos alcanzan: no hizo falta desempatar.';
		const porque = PORQUE[m.criterio as keyof typeof PORQUE];
		return m.gana ? `Mismos puntos que ${m.rival.name}. Va arriba porque ${porque}.` : `Mismos puntos que ${m.rival.name}, que va arriba porque ${porque}.`;
	}

	const decidio = (i: number, campo: string) => motivos[i]?.criterio === campo;
</script>

{#if sinResultados}
	<Vacio titulo="Todavía no hay tabla"><p>Aparece cuando termina la primera ronda.</p></Vacio>
{:else}
	{#if note}<p class="mb-3 text-sm text-tenue">{note}</p>{/if}
	<div class="papeleta overflow-hidden">
		<table class="w-full border-collapse">
			<thead class="text-left text-sm text-tenue">
				<tr class="border-b border-base-300">
					<th class="w-12 py-2 pl-3 font-normal"><span class="sr-only">Puesto</span></th>
					<th class="py-2 font-normal">Jugador</th>
					<th class="px-2 py-2 text-right font-normal"><abbr class="no-underline" title="Ganadas y perdidas">G–P</abbr></th>
					<th class="py-2 pr-2 pl-2 text-right font-normal">Puntos</th>
					{#each COLUMNAS as c (c.campo)}<th class="hidden px-2 py-2 text-right font-normal sm:table-cell" title={c.largo}>{c.corto}</th>{/each}
					<th class="w-11"><span class="sr-only">Detalle</span></th>
				</tr>
			</thead>
			<tbody>
				{#each filas as p, i (p.id)}
					<tr class="h-14 {i > 0 ? 'border-t border-base-300' : ''} {p.id === yo ? 'bg-primary text-primary-content' : ''}">
						<td class="titulo pl-3 text-2xl">{p.rank}<span class="sr-only">.º</span></td>
						<td class="py-2 leading-tight">
							<span class="titulo text-lg">{p.name}</span>{#if p.id === yo}<span class="sr-only"> (vos)</span>{/if}
							{#if p.status === 'dropped'}<span class="ml-1 text-sm {p.id === yo ? '' : 'text-tenue'}">se retiró</span>{/if}
							{#if resumen(i)}<span class="block text-sm sm:hidden {p.id === yo ? '' : 'text-tenue'}">{resumen(i)}</span>{/if}
						</td>
						<td class="px-2 text-right whitespace-nowrap">{p.wins}–{p.losses}</td>
						<td class="titulo px-2 text-right text-2xl">{p.totalScore}</td>
						{#each COLUMNAS as c (c.campo)}
							<td class="hidden px-2 text-right whitespace-nowrap sm:table-cell {decidio(i, c.campo) ? 'font-bold' : p.id === yo ? '' : 'text-tenue'}">{c.valor(p)}</td>
						{/each}
						<td>
							<button class="flex size-11 cursor-pointer items-center justify-center" aria-expanded={abierta === p.id} aria-label="Por qué {p.name} está {puesto(p.rank)}" onclick={() => (abierta = abierta === p.id ? '' : p.id)}>
								<Icono nombre="abajo" class="size-5 transition-transform {abierta === p.id ? 'rotate-180' : ''}" />
							</button>
						</td>
					</tr>
					{#if abierta === p.id}
						<tr>
							<td colspan="8" class="bg-base-100 px-3 py-3 text-sm">
								<p class="mb-2 text-base">{explicar(i)}</p>
								<dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
									{#each COLUMNAS as c (c.campo)}
										<dt class={decidio(i, c.campo) ? 'font-bold' : 'text-tenue'}>{c.largo}</dt>
										<dd class="text-right {decidio(i, c.campo) ? 'font-bold' : ''}">{c.valor(p)}</dd>
									{/each}
								</dl>
								{#if p.hadBye}<p class="mt-2 text-tenue">Tuvo una ronda libre (BYE): suma 3 puntos.</p>{/if}
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	</div>

	<details class="papeleta group mt-3">
		<summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 font-semibold">
			¿Cómo se desempata?<Icono nombre="abajo" class="size-5 text-tenue transition-transform group-open:rotate-180" />
		</summary>
		<div class="grid gap-3 px-4 pb-4">
			<p>Ganar suma 3 puntos. Perder, o que la partida no termine, no suma. Si dos tienen los mismos puntos, se mira en este orden:</p>
			<ol class="grid list-decimal gap-2 pl-5">
				<li><strong>Los rivales.</strong> Va arriba quien enfrentó a gente que ganó más partidas: tuvo un camino más difícil.</li>
				<li><strong>Los rivales de los rivales.</strong> Lo mismo, un paso más lejos.</li>
				<li><strong>Cuándo perdió.</strong> Perder más tarde es mejor que perder al principio.</li>
				<li><strong>El partido entre ellos.</strong> Si se cruzaron, va arriba quien ganó.</li>
			</ol>
			<p class="text-tenue">Si ni así se separan, comparten el puesto.</p>
		</div>
	</details>
	<button class="btn btn-ghost mt-2 font-normal" onclick={() => downloadCSV(generateStandingsCSV(filas), `tabla_${tournamentId}.csv`)}>
		<Icono nombre="bajar" />Descargar la tabla (CSV)
	</button>
{/if}

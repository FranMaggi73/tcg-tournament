<script lang="ts">
	import { generateStandingsCSV, downloadCSV } from '$lib/services/export';
	import { desempate, type Criterio } from '$lib/torneo/desempate';
	import { conPuesto, sinTabla } from '$lib/torneo/suizo';
	import { acortar } from '$lib/nombres';
	import { porcentaje, puesto } from '$lib/textos';
	import type { Player } from '$lib/types/firebase';
	import Nombre from '$lib/components/ui/Nombre.svelte';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Recorrido from '$lib/components/ui/Recorrido.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	// Las columnas aparecen según el lugar que tenga la tabla, no según la pantalla: puede ir al lado de las partidas.
	// Usa los jugadores que la página ya tiene: no hace ninguna lectura propia.
	let { tournamentId, players, rondas = 0, cerradas = null, note = '', yo = '', liga = '' } = $props<{
		tournamentId: string;
		players: Player[];
		/** Rondas del torneo. */
		rondas?: number;
		/** Las que ya cuentan; `null` si no se sabe. */
		cerradas?: number | null;
		note?: string;
		/** Mi id, para marcar mi fila. */
		yo?: string;
		/** La liga del torneo, si quien mira puede verla. */
		liga?: string;
	}>();

	const sinResultados = $derived(sinTabla(players));
	const filas = $derived(conPuesto(players as Player[]));
	const cortos = $derived(acortar(filas.map((p) => p.name)));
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
		{ campo: 'lostRoundsSquared', largo: 'Rondas que perdió, al cuadrado y sumadas', valor: (p: Player) => `${p.lostRoundsSquared ?? 0}` }
	] as const;
	// Las rondas perdidas ya se ven en el recorrido; el número queda en el detalle de la fila.
	const A_LA_VISTA = COLUMNAS.slice(0, 2) as { campo: string; corto: string; largo: string; valor: (p: Player) => string }[];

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
	<div class="@container -mx-2">
		<table class="w-full border-collapse tabular-nums">
			<thead class="text-right text-sm text-tenue">
				<tr>
					<th class="w-9 pl-2"><span class="sr-only">Puesto</span></th>
					<th class="h-8 text-left font-medium">Jugador</th>
					<th class="w-px px-2 text-left font-medium" title="Si sube, ganada; si baja, perdida">Rondas</th>
					<th class="w-14 px-1 font-medium">Puntos</th>
					{#each A_LA_VISTA as c, i (c.campo)}<th class="px-1 leading-tight font-medium whitespace-nowrap {i > 0 ? 'w-px pl-4' : 'w-16'} {i > 0 ? 'hidden @lg:table-cell' : ''}" title={c.largo}>{c.corto}</th>{/each}
					<th class="w-7"><span class="sr-only">Detalle</span></th>
				</tr>
			</thead>
			<tbody>
				{#each filas as p, i (p.id)}
					<!-- Se toca en cualquier parte de la fila: el botón la ocupa entera. -->
					<tr class="relative h-11 transition-colors duration-120 {i === 0 || filas[i - 1].totalScore !== p.totalScore ? 'border-t border-base-300' : ''} {p.id === yo ? 'bg-suave' : 'hover:bg-base-200'}">
						<td class="pl-2 text-lg font-semibold">{p.rank}<span class="sr-only">.º</span></td>
						<td class="leading-tight wrap-anywhere {p.status === 'dropped' ? 'text-tenue' : 'font-medium'}"><Nombre completo={p.name} corto={cortos[p.name]} />{#if p.id === yo}<span class="sr-only"> (vos)</span>{/if}{#if p.status === 'dropped'}<span class="text-sm">, se retiró</span>{/if}</td>
						<td class="px-2 leading-none"><Recorrido jugador={p} {cerradas} propio={p.id === yo} total={rondas} /></td>
						<td class="px-1 text-right text-lg font-semibold">{p.totalScore}</td>
						{#each A_LA_VISTA as c, n (c.campo)}<td class="px-1 text-right text-sm whitespace-nowrap text-tenue {n > 0 ? 'hidden @lg:table-cell' : ''}">{c.valor(p)}</td>{/each}
						<td>
							<button class="flex h-10 w-7 cursor-pointer items-center justify-end pr-2 text-contorno after:absolute after:inset-0" aria-expanded={abierta === p.id} aria-label="Por qué {p.name} está {puesto(p.rank)}" onclick={() => (abierta = abierta === p.id ? '' : p.id)}>
								<Icono nombre="abajo" class="size-3 transition-transform duration-150 {abierta === p.id ? 'rotate-180' : ''}" />
							</button>
						</td>
					</tr>
					{#if abierta === p.id}
						<tr>
							<td colspan="7" class="px-2 pt-1 pb-3 text-sm">
								<p class="mb-1">{#if cortos[p.name] !== p.name}<strong class="font-semibold">{p.name}.</strong>{" "}{/if}{explicar(i)} Ganó {p.wins} y perdió {p.losses}.</p>
								<dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
									{#each COLUMNAS as c (c.campo)}
										<dt class={decidio(i, c.campo) ? 'font-semibold' : 'text-tenue'}>{c.largo}</dt>
										<dd class="text-right {decidio(i, c.campo) ? 'font-semibold' : ''}">{c.valor(p)}</dd>
									{/each}
								</dl>
								{#if p.hadBye}<p class="mt-1 text-tenue">Tuvo una ronda libre (BYE): suma 3 puntos.</p>{/if}
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	</div>

	<div class="flex flex-wrap items-start justify-between gap-x-4 text-sm text-tenue">
		<details class="group open:w-full">
			<summary class="flex min-h-11 cursor-pointer list-none items-center gap-1 hover:text-base-content">Cómo se lee y se desempata<Icono nombre="abajo" class="size-3.5 transition-transform group-open:rotate-180" /></summary>
			<p class="mb-2 text-base-content">Cada marca es una ronda: si sube la ganó, si baja la perdió. A quien se salteó alguna ronda se le ven ganadas y perdidas. Entre quienes tienen los mismos puntos decide, en este orden:</p>
			<ol class="mb-2 grid list-decimal gap-1 pl-4 text-base-content">
				<li><strong>Los rivales.</strong> Va arriba quien enfrentó a gente que ganó más partidas.</li>
				<li><strong>Los rivales de los rivales.</strong> Lo mismo, un paso más lejos.</li>
				<li><strong>Cuándo perdió.</strong> Perder más tarde es mejor que perder al principio.</li>
				<li><strong>El partido entre ellos.</strong> Si ni así se separan, comparten el puesto.</li>
			</ol>
		</details>
		{#if liga}<a href="/leagues/{liga}" class="flex min-h-11 items-center font-medium text-marca">Ver la liga</a>{/if}
		{#if note}<span class="flex min-h-11 items-center max-sm:hidden">{note}</span>{/if}
		<button class="flex min-h-11 cursor-pointer items-center gap-1.5 hover:text-base-content" onclick={() => downloadCSV(generateStandingsCSV(filas), `tabla_${tournamentId}.csv`)}><Icono nombre="bajar" class="size-3.5" />Descargar CSV</button>
	</div>
{/if}

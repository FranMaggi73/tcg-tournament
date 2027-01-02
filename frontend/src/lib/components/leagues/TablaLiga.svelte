<script lang="ts">
	import { avisar, avisarError } from '$lib/avisos.svelte';
	import { acortar } from '$lib/nombres';
	import { deshacer, puedeSer, tablaLiga, unir, type FilaLiga } from '$lib/liga/tabla';
	import { AvisoError } from '$lib/limite';
	import { leagueApi } from '$lib/services/league';
	import { plural, puesto } from '$lib/textos';
	import type { League } from '$lib/types/firebase';
	import Icono from '$lib/components/ui/Icono.svelte';
	import Nombre from '$lib/components/ui/Nombre.svelte';
	import Vacio from '$lib/components/ui/Vacio.svelte';

	// Sale toda del documento de la liga: no hace ninguna lectura propia.
	let { liga, yo = '', organiza = false } = $props<{ liga: League; /** Mi UID, para marcar mi fila. */ yo?: string; /** Puede decir quién es cada jugador sin cuenta. */ organiza?: boolean }>();

	const filas = $derived(tablaLiga(liga));
	const cortos = $derived(acortar(filas.map((f) => f.nombre)));
	const repetidos = $derived(new Set(filas.map((f) => f.nombre).filter((n, i, todos) => todos.indexOf(n) !== i)));
	let abierta = $state('');
	let guardando = $state(false);

	/** Dos personas con el mismo nombre tienen que poder distinguirse. */
	const aclaracion = (f: FilaLiga) => (repetidos.has(f.nombre) ? (f.sinCuenta ? 'sin cuenta' : 'con cuenta') : '');
	const opcion = (f: FilaLiga) => `${puesto(f.posicion)} ${f.nombre}${f.sinCuenta ? `, sin cuenta (${f.resultados.map((r) => r.torneo).join(', ')})` : ''}`;

	const candidatos = (f: FilaLiga) => (organiza ? puedeSer(f, filas) : []);

	async function cambiar(listo: string, hacer: (l: League) => League['links']) {
		if (guardando) return false;
		guardando = true;
		let antes: League['links'] = {};
		let despues: League['links'] = {};
		const volver = (l: League) => {
			const links = deshacer(l.links, antes, despues);
			if (!links) throw new AvisoError('No se deshizo: otra pestaña ya cambió esa unión.');
			return links;
		};
		try {
			await leagueApi.setLinks(liga.id, (l) => {
				antes = l.links;
				return (despues = hacer(l));
			});
			avisar(listo, { texto: 'Deshacer', hacer: () => void leagueApi.setLinks(liga.id, volver).catch(avisarError) });
			return true;
		} catch (e) {
			avisarError(e);
			return false;
		} finally {
			guardando = false;
		}
	}

	async function esLaMisma(id: string, destino: string) {
		const nombre = filas.find((f) => f.id === destino)?.nombre;
		const listo = await cambiar(`Sus torneos ahora suman a ${nombre}.`, (l) => {
			// Con lo último guardado: otra pestaña pudo cambiar algo.
			const ahora = tablaLiga(l);
			const fila = ahora.find((f) => f.id === id);
			if (!fila || !puedeSer(fila, ahora).some((f) => f.id === destino)) throw new AvisoError('La tabla cambió. Fijate y probá de nuevo.');
			return unir(l.links, fila, destino);
		});
		if (listo) abierta = destino;
	}

	const separar = (jugadorId: string) =>
		cambiar('Listo, quedó en una fila aparte.', (l) => {
			const { [jugadorId]: _, ...quedan } = l.links;
			return quedan;
		});
</script>

{#if filas.length === 0}
	<Vacio titulo="Todavía no hay tabla"><p>Aparece cuando termina el primer torneo de la liga.</p></Vacio>
{:else}
	<div class="-mx-2">
		<!-- Con las columnas fijas, un nombre largo baja de renglón en lugar de ensanchar la tabla. -->
		<table class="w-full table-fixed border-collapse tabular-nums">
			<thead class="text-right text-sm text-tenue">
				<tr>
					<th class="w-9 pl-2"><span class="sr-only">Posición</span></th>
					<th class="h-8 text-left font-medium">Jugador</th>
					<th class="w-12 px-1 font-medium" title="Torneos jugados">Jugó</th>
					<th class="w-12 px-1 font-medium" title="Torneos ganados">Ganó</th>
					<th class="w-14 px-1 font-medium">Puntos</th>
					<th class="w-7"><span class="sr-only">Detalle</span></th>
				</tr>
			</thead>
			<tbody>
				{#each filas as f, i (f.id)}
					<tr class="relative h-11 transition-colors duration-120 {i === 0 || filas[i - 1].puntos !== f.puntos ? 'border-t border-base-300' : ''} {f.id === yo ? 'bg-suave' : 'hover:bg-base-200'}">
						<td class="pl-2 text-lg font-semibold">{f.posicion}<span class="sr-only">.º</span></td>
						<td class="leading-tight font-medium wrap-anywhere"><Nombre completo={f.nombre} corto={cortos[f.nombre]} />{#if f.id === yo}<span class="sr-only"> (vos)</span>{/if}{#if aclaracion(f)}<span class="text-sm font-normal text-tenue">, {aclaracion(f)}</span>{/if}</td>
						<td class="px-1 text-right text-tenue">{f.resultados.length}</td>
						<td class="px-1 text-right text-tenue">{f.ganados}</td>
						<td class="px-1 text-right text-lg font-semibold">{f.puntos}</td>
						<td>
							<button class="flex h-10 w-7 cursor-pointer items-center justify-end pr-2 text-contorno after:absolute after:inset-0" aria-expanded={abierta === f.id} aria-label="De dónde salen los {f.puntos} puntos de {f.nombre}" onclick={() => (abierta = abierta === f.id ? '' : f.id)}>
								<Icono nombre="abajo" class="size-3 transition-transform duration-150 {abierta === f.id ? 'rotate-180' : ''}" />
							</button>
						</td>
					</tr>
					{#if abierta === f.id}
						<tr>
							<td></td>
							<td colspan="5" class="pt-0.5 pr-2 pb-3 text-sm">
								{#if cortos[f.nombre] !== f.nombre}<p class="font-semibold wrap-anywhere">{f.nombre}</p>{/if}
								<ul>
									{#each f.resultados as r (r.torneoId)}
										<li class="flex min-h-8 items-center gap-3">
											<a href="/tournaments/{r.torneoId}" class="toque min-w-0 flex-1 py-1 leading-tight wrap-anywhere hover:text-marca" >{r.torneo}</a>
											{#if r.unido && organiza}<button class="btn btn-ghost btn-sm toque px-2 font-normal text-tenue" disabled={guardando} title="Jugó sin cuenta y lo sumaste a esta fila" onclick={() => separar(r.jugadorId)}>Separar</button>{/if}
											<span class="shrink-0 text-tenue">{r.puesto ? puesto(r.puesto) : 'sin puesto'}</span>
											<span class="min-w-16 shrink-0 text-right font-semibold whitespace-nowrap">{plural(r.puntos, 'punto', 'puntos')}</span>
										</li>
									{/each}
								</ul>
								{#if f.sinCuenta}
									<p class="mt-1 text-tenue">{f.resultados.length > 1 ? 'Jugó sin cuenta, y quien organiza juntó sus torneos acá.' : 'Jugó sin cuenta: cada torneo suyo va en una fila aparte.'}</p>
									{#if candidatos(f).length > 0}
										<label class="mt-1 grid gap-1">¿Es alguien más de la tabla?
											<select class="campo" disabled={guardando} value="" onchange={(e) => { const destino = e.currentTarget.value; e.currentTarget.value = ''; if (destino) esLaMisma(f.id, destino); }}>
												<option value="">Elegí quién es</option>
												{#each candidatos(f) as o (o.id)}<option value={o.id}>{opcion(o)}</option>{/each}
											</select>
										</label>
									{/if}
								{/if}
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	</div>
	<details class="group text-sm text-tenue">
		<summary class="flex min-h-11 cursor-pointer list-none items-center gap-1 hover:text-base-content">Cómo se suma y se desempata<Icono nombre="abajo" class="size-3.5 transition-transform group-open:rotate-180" /></summary>
		<p class="mb-2 text-base-content">Cada torneo terminado da puntos por el puesto final: {liga.points.map((p: number, i: number) => `${puesto(i + 1)}, ${p}`).join('; ')}; resto, {liga.rest}. Quienes comparten un puesto se llevan los mismos puntos. Si alguien se retira, suma por el puesto en que quedó.</p>
		<p class="text-base-content">Con los mismos puntos va arriba quien ganó más torneos y, si siguen iguales, quien tuvo el mejor puesto. Si ni así se separan, comparten la posición.</p>
	</details>
{/if}

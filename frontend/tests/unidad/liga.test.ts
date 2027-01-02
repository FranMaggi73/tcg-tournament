import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import FilaLigaInicio from '$lib/components/leagues/FilaLiga.svelte';
import TablaLiga from '$lib/components/leagues/TablaLiga.svelte';
import { anotados, deshacer, enOrden, entra, leerLiga, miembros, puedeSer, puestosFinales, puntosPor, puntosValidos, tablaLiga, unir, type FilaLiga } from '$lib/liga/tabla';
import type { League, LeaguePlayer, LeagueTournament, Player } from '$lib/types/firebase';

vi.mock('$lib/services/firebase', () => ({ auth: {}, db: {} }));

const PUNTOS = { points: [10, 7, 5, 3], rest: 1 };
/** `{ ana: 1 }` es ana con cuenta en el 1.º puesto; con `*` adelante jugó sin cuenta. */
const torneo = (dia: number, puestos: Record<string, number>, extra: Partial<LeagueTournament> = {}): LeagueTournament => ({
	name: `Fecha ${dia}`, date: new Date(2026, 0, dia), done: true,
	players: Object.entries(puestos).map(([id, rank]): LeaguePlayer => (id.startsWith('*') ? { id: id.slice(1), name: id.slice(1).replace(/\d+$/, ''), rank, guest: true } : { id, name: id, rank })),
	...extra
});
const liga = (tournaments: League['tournaments'], extra: Partial<League> = {}) => ({ ...PUNTOS, tournaments, links: {}, ...extra });
const ver = (filas: FilaLiga[]) => filas.map((f) => `${f.posicion} ${f.nombre} ${f.puntos}`);
const fila = (filas: FilaLiga[], id: string) => filas.find((f) => f.id === id)!;

const jugador = (id: string, rank: number, extra: Partial<Player> = {}): Player => ({ id, uid: id, name: id, totalScore: 3, wins: 1, losses: 1, rank, status: 'active', hadBye: false, ...extra });

describe('puntos de un torneo', () => {
	it('van por puesto, y el resto suma 1', () => {
		expect([1, 2, 3, 4, 5, 32].map((p) => puntosPor(p, PUNTOS))).toEqual([10, 7, 5, 3, 1, 1]);
		expect(puntosPor(0, PUNTOS)).toBe(0);
	});
	it('un puesto compartido da los mismos puntos a todos, y el que sigue no sube', () => {
		const filas = tablaLiga(liga({ a: torneo(1, { ana: 1, leo: 2, mia: 2, teo: 4 }) }));
		expect(ver(filas)).toEqual(['1 ana 10', '2 leo 7', '2 mia 7', '4 teo 3']);
	});
	it('un primer puesto compartido es torneo ganado para los dos', () => {
		const filas = tablaLiga(liga({ a: torneo(1, { ana: 1, leo: 1, mia: 3 }) }));
		expect(filas.map((f) => [f.nombre, f.puntos, f.ganados])).toEqual([['ana', 10, 1], ['leo', 10, 1], ['mia', 5, 0]]);
	});
	it('los números escritos a mano se revisan', () => {
		expect(puntosValidos([3, 0], 1)).toEqual({ points: [3, 0], rest: 1 });
		for (const [p, r] of [[[3, null], 1], [[3], null], [[-1], 0], [[1.5], 0], [[1001], 0], [[], 0], [Array(17).fill(1), 0]] as [(number | null)[], number | null][]) expect(() => puntosValidos(p, r)).toThrow(/número entero/);
	});
});

describe('puestos que pasan a la liga', () => {
	it('son los de la tabla del torneo, también de quien se retiró', () => {
		expect(puestosFinales([jugador('leo', 2), jugador('ana', 1), jugador('mia', 2, { status: 'dropped' })])).toEqual([
			{ id: 'ana', name: 'ana', rank: 1 }, { id: 'leo', name: 'leo', rank: 2 }, { id: 'mia', name: 'mia', rank: 2 }
		]);
	});
	it('quien no jugó ninguna ronda no participó; quien solo tuvo un BYE, sí', () => {
		const nada = { totalScore: 0, wins: 0, losses: 0 };
		expect(puestosFinales([jugador('ana', 1), jugador('bye', 2, { wins: 1, losses: 0, hadBye: true }), jugador('fue', 3, { ...nada, status: 'dropped' })]).map((p) => p.id)).toEqual(['ana', 'bye']);
	});
	it('falla 8: quien tuvo partida sin resultado participa, con su puesto', () => {
		const nada = { totalScore: 0, wins: 0, losses: 0 };
		expect(puestosFinales([jugador('ana', 1), jugador('leo', 2, nada), jugador('fue', 3, nada)], new Set(['ana', 'leo'])).map((p) => [p.id, p.rank])).toEqual([['ana', 1], ['leo', 2]]);
	});
	it('un torneo finalizado sin ningún resultado cuenta como jugado, pero no da puntos', () => {
		const players = puestosFinales([jugador('ana', 0, { totalScore: 0, wins: 0, losses: 0 })], new Set(['ana']));
		expect(players).toEqual([{ id: 'ana', name: 'ana', rank: 0 }]);
		expect(tablaLiga(liga({ a: torneo(1, {}, { players: [...players, { id: 'leo', name: 'leo', rank: 0 }] }) })).map((f) => [f.posicion, f.puntos, f.ganados, f.resultados.length])).toEqual([[1, 0, 0, 1], [1, 0, 0, 1]]);
	});
	it('un torneo viejo sin puesto guardado usa el orden de su tabla', () => {
		expect(puestosFinales([jugador('ana', 0, { totalScore: 3 }), jugador('leo', 0, { totalScore: 6 })]).map((p) => [p.id, p.rank])).toEqual([['leo', 1], ['ana', 2]]);
	});
	it('sin cuenta va el id de su ficha; la cuenta vale aunque la ficha tenga otro id', () => {
		expect(anotados([jugador('x1', 0, { uid: '' }), jugador('x2', 0, { uid: 'ana' }), jugador('x3', 0, { uid: undefined })])).toEqual([
			{ id: 'x1', name: 'x1', rank: 0, guest: true }, { id: 'ana', name: 'x2', rank: 0 }, { id: 'x3', name: 'x3', rank: 0, guest: true }
		]);
	});
});

describe('tabla de la liga', () => {
	const dos = { a: torneo(1, { ana: 1, leo: 2, mia: 3 }), b: torneo(8, { leo: 1, mia: 2, ana: 5 }) };
	it('suma entre torneos y dice de dónde sale cada punto, en orden de fecha', () => {
		const filas = tablaLiga(liga({ b: dos.b, a: dos.a }));
		expect(ver(filas)).toEqual(['1 leo 17', '2 mia 12', '3 ana 11']);
		expect(fila(filas, 'ana').resultados.map((r) => [r.torneo, r.puesto, r.puntos])).toEqual([['Fecha 1', 1, 10], ['Fecha 8', 5, 1]]);
	});
	it('desempata por torneos ganados, después por mejor puesto, y si no comparten', () => {
		const reglas = { points: [4, 3, 2, 1], rest: 0 };
		const filas = tablaLiga(liga({
			a: torneo(1, { gana: 1, dos: 2, tres: 3, cuatro: 4, igual: 4 }),
			b: torneo(2, { otro: 1, dos: 4, tres: 3, cuatro: 2, igual: 2, gana: 9 })
		}, reglas));
		// Cuatro puntos todos: primero los que ganaron un torneo, después los de mejor puesto 2.º y al final el de mejor puesto 3.º.
		expect(ver(filas)).toEqual(['1 gana 4', '1 otro 4', '3 cuatro 4', '3 dos 4', '3 igual 4', '6 tres 4']);
	});
	it('cambiar los puntos recalcula todo con los nuevos', () => {
		expect(ver(tablaLiga(liga(dos, { points: [1], rest: 5 })))).toEqual(['1 mia 10', '2 ana 6', '2 leo 6']);
	});
	it('un torneo en curso no suma', () => {
		expect(ver(tablaLiga(liga({ a: dos.a, b: { ...dos.b, done: false } })))).toEqual(['1 ana 10', '2 leo 7', '3 mia 5']);
	});
	it('reabierto deja de sumar; corregido y terminado otra vez suma una sola vez', () => {
		const antes = ver(tablaLiga(liga(dos)));
		expect(ver(tablaLiga(liga({ ...dos, b: { ...dos.b, done: false } })))).toEqual(['1 ana 10', '2 leo 7', '3 mia 5']);
		expect(ver(tablaLiga(liga({ ...dos, b: torneo(8, { ana: 1, leo: 2, mia: 3 }) })))).toEqual(['1 ana 20', '2 leo 14', '3 mia 10']);
		expect(ver(tablaLiga(liga({ ...dos, b: dos.b })))).toEqual(antes);
	});
	it('al sacar un torneo se van sus puntos y quien jugó solo ese', () => {
		const filas = tablaLiga(liga({ a: torneo(1, { ana: 1 }) }));
		expect(ver(filas)).toEqual(['1 ana 10']);
		expect(tablaLiga(liga({}))).toEqual([]);
	});
	it('usa el nombre más nuevo', () => {
		const a = torneo(1, {}, { players: [{ id: 'ana', name: 'Ana vieja', rank: 1 }] });
		const b = torneo(2, {}, { players: [{ id: 'ana', name: 'Ana nueva', rank: 1 }] });
		expect(ver(tablaLiga(liga({ b, a })))).toEqual(['1 Ana nueva 20']);
	});
	it('un torneo recién creado, con la fecha todavía sin confirmar, va último', () => {
		expect(enOrden({ nuevo: torneo(1, {}, { date: null }), viejo: torneo(9, {}) }).map((t) => t.id)).toEqual(['viejo', 'nuevo']);
	});
	it('la ven solo las cuentas de sus torneos, sin repetir', () => {
		expect(miembros({ a: torneo(1, { leo: 1, '*juan1': 2 }), b: torneo(2, { ana: 0, leo: 0 }, { done: false }) })).toEqual(['ana', 'leo']);
	});
});

describe('jugadores sin cuenta', () => {
	const torneos = { a: torneo(1, { '*juan1': 1, ana: 2 }), b: torneo(2, { '*juan2': 1, ana: 2 }), c: torneo(3, { '*juan3': 2, juana: 1 }) };
	it('el mismo nombre en dos torneos son dos filas', () => {
		const filas = tablaLiga(liga(torneos));
		expect(filas.filter((f) => f.nombre === 'juan')).toHaveLength(3);
		expect(filas.filter((f) => f.nombre === 'juan').every((f) => f.sinCuenta)).toBe(true);
	});
	it('el organizador los une, de a uno, y se pueden separar', () => {
		let filas = tablaLiga(liga(torneos));
		let links = unir({}, fila(filas, 'juan1'), 'juan2');
		filas = tablaLiga(liga(torneos, { links }));
		expect(fila(filas, 'juan2')).toMatchObject({ puntos: 20, ganados: 2 });
		expect(fila(filas, 'juan2').resultados.map((r) => r.unido)).toEqual([true, false]);
		// Unir la fila entera con una cuenta lleva también lo que ya sumaba.
		links = unir(links, fila(filas, 'juan2'), 'juana');
		filas = tablaLiga(liga(torneos, { links }));
		expect(fila(filas, 'juana')).toMatchObject({ nombre: 'juana', puntos: 30, sinCuenta: false });
		const { juan1: _, ...sin } = links;
		expect(fila(tablaLiga(liga(torneos, { links: sin })), 'juan1').puntos).toBe(10);
	});
	it('nunca ofrece ni junta a dos que jugaron el mismo torneo', () => {
		const filas = tablaLiga(liga(torneos));
		expect(puedeSer(fila(filas, 'juan1'), filas).map((f) => f.id).sort()).toEqual(['juan2', 'juan3', 'juana']);
		expect(puedeSer(fila(filas, 'ana'), filas)).toEqual([]);
		// Ni con una unión mal guardada.
		expect(fila(tablaLiga(liga(torneos, { links: { juan1: 'ana' } })), 'ana').resultados).toHaveLength(2);
		const mismos = { a: torneo(1, { '*x1': 1, '*x2': 2 }), b: torneo(2, { z: 1 }) };
		expect(tablaLiga(liga(mismos, { links: { x1: 'z', x2: 'z' } })).map((f) => f.resultados.length).sort()).toEqual([1, 2]);
	});
	it('si se saca el torneo de la cuenta, lo unido sigue en su fila', () => {
		const filas = tablaLiga(liga({ a: torneos.a }, { links: { juan1: 'juana' } }));
		expect(fila(filas, 'juana')).toMatchObject({ nombre: 'juan', puntos: 10, sinCuenta: true });
	});
});

describe('falla 3: una liga con datos rotos', () => {
	const bien = { name: 'Liga', createdBy: 'juez', status: 'open', ...PUNTOS, tournaments: { a: torneo(1, { ana: 1 }) }, members: ['ana'], links: {} };
	it('no rompe la pantalla de nadie, ni pierde los torneos que están bien', () => {
		for (const roto of [null, 'x', 5, [], { players: null }, { done: true, players: null }, { done: true, players: 'x' }, { done: true, players: [null, 5, {}, { id: 5 }, { id: 'z', name: null, rank: 'x' }, { id: 'z' }] }]) {
			const l = leerLiga('l', { ...bien, tournaments: { ...bien.tournaments, roto } });
			expect(Object.keys(l.tournaments)).toEqual(['a', 'roto']);
			expect(tablaLiga(l).find((f) => f.id === 'ana')).toMatchObject({ puntos: 10 });
			expect(render(FilaLigaInicio, { props: { liga: l, uid: 'ana' } }).body).toContain('1.º');
			expect(render(TablaLiga, { props: { liga: l } }).body).toContain('ana');
		}
	});
	it('ni con cualquier otro campo mal', () => {
		for (const campo of ['name', 'createdBy', 'createdAt', 'status', 'points', 'rest', 'tournaments', 'members', 'links']) {
			for (const mal of [null, undefined, 5, 'x', [], [null], {}, { a: null }, NaN]) {
				const l = leerLiga('l', { ...bien, [campo]: mal });
				expect(render(FilaLigaInicio, { props: { liga: l, uid: 'ana' } }).body).toContain('/leagues/l');
				expect(() => render(TablaLiga, { props: { liga: l, organiza: true } })).not.toThrow();
			}
		}
		expect(leerLiga('l', undefined).points).toEqual([10, 7, 5, 3]);
		expect(tablaLiga(leerLiga('l', { ...bien, tournaments: { a: torneo(1, { '*constructor': 1 }) } }))).toHaveLength(1);
	});
	it('una liga sana se lee igual', () => {
		const sana = { ...bien, tournaments: { a: torneo(1, { ana: 1, '*juan1': 2 }) }, links: { juan1: 'leo' }, createdAt: new Date() };
		expect(leerLiga('l', sana)).toEqual({ id: 'l', ...sana });
	});
});

it('falla 6: 50 torneos de 128 jugadores entran; de 250 con nombres de 60 letras, no', () => {
	const de = (n: number, largo: number) => {
		const t = torneo(1, {}, { players: Array.from({ length: n }, (_, i) => ({ id: String(i).padStart(28, 'u'), name: 'n'.repeat(largo), rank: 1 })) });
		const tournaments = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`t${i}`, t]));
		return leerLiga('l', { ...PUNTOS, name: 'L', tournaments, members: miembros(tournaments), links: {} });
	};
	expect(entra(de(128, 60))).toBe(true);
	expect(entra(de(250, 60))).toBe(false);
	// Las cuentas y las uniones también cuentan.
	expect(entra({ ...de(190, 10), members: Array(9500).fill('u') })).toBe(false);
	const unida = de(128, 20);
	const links = Object.fromEntries(Array.from({ length: 6400 }, (_, i) => [`g${i}`, 'u'.repeat(28)]));
	expect(entra({ ...unida, members: [], links })).toBe(true);
	expect(entra({ ...unida, members: Array(6400).fill('u'), links })).toBe(false);
});

describe('deshacer una unión', () => {
	type Links = League['links'];
	const probar = (ahora: Links, antes: Links, despues: Links, tournaments: League['tournaments'] = {}) => deshacer({ links: ahora, tournaments }, antes, despues);
	/** Lo que hace la pantalla al decir quién es alguien. */
	const juntar = (l: ReturnType<typeof liga>, id: string, destino: string): Links => unir(l.links, fila(tablaLiga(l), id), destino);

	it('repone solo lo propio', () => {
		// Unir a juan con ana. Otra pestaña unió a juancito con beto.
		expect(probar({ juan: 'ana', juancito: 'beto' }, {}, { juan: 'ana' })).toEqual({ juancito: 'beto' });
		// Separar a juan. Otra pestaña separó a juancito.
		expect(probar({}, { juan: 'ana', juancito: 'beto' }, { juancito: 'beto' })).toEqual({ juan: 'ana' });
		// Lo que otra pestaña volvió a cambiar no se toca.
		expect(probar({ juan: 'beto' }, {}, { juan: 'ana' })).toBeNull();
		expect(probar({ juan: 'beto', j2: 'ana' }, {}, { juan: 'ana', j2: 'ana' })).toEqual({ juan: 'beto' });
		// Volvía a la fila de inv, que mientras tanto pasó a ser ana.
		expect(probar({ inv: 'ana' }, { juan: 'inv' }, {})).toEqual({ inv: 'ana', juan: 'ana' });
		// O pasó a ser juan: ya son la misma fila.
		expect(probar({ inv: 'juan' }, { juan: 'inv' }, {})).toEqual({ inv: 'juan' });
		// Separé a juan y otra pestaña le sumó a inv: inv lo sigue.
		expect(probar({ inv: 'juan' }, { juan: 'ana' }, {})).toEqual({ inv: 'ana', juan: 'ana' });
		// Separé a juan de ana y otra pestaña puso en su lugar a pepe, del mismo torneo: queda pepe.
		expect(probar({ pepe: 'ana' }, { juan: 'ana' }, {}, { uno: torneo(1, { '*juan': 1, '*pepe': 2 }) })).toBeNull();
	});

	it('juntar los dos Juan, unirlos a ana y deshacer los deja juntos', () => {
		const l = liga({ uno: torneo(1, { '*juan2': 2 }), dos: torneo(2, { '*juan1': 1 }), tres: torneo(3, { ana: 1 }) });
		for (const [primero, segundo] of [['juan1', 'juan2'], ['juan2', 'juan1']]) {
			const juntos = { ...l, links: juntar(l, primero, segundo) };
			const links = juntar(juntos, segundo, 'ana');
			expect(ver(tablaLiga({ ...juntos, links }))).toEqual(['1 ana 27']);
			const repuesto = deshacer({ ...juntos, links }, juntos.links, links)!;
			expect(repuesto).toEqual(juntos.links);
			expect(ver(tablaLiga({ ...juntos, links: repuesto }))).toEqual(['1 juan 17', '2 ana 10']);
		}
	});

	it('al azar: repone exacto si nadie más tocó nada, y si no, respeta lo de la otra pestaña', () => {
		let semilla = 7;
		const azar = (n: number) => ((semilla = (semilla * 1103515245 + 12345) % 2147483648), Math.floor((semilla / 2147483648) * n));
		const alguno = <T,>(lista: T[]) => lista[azar(lista.length)];
		const final = (links: Links, id: string): string => (links[id] ? final(links, links[id]) : id);
		const repetidos = (l: ReturnType<typeof liga>, links: Links) => Object.values(l.tournaments).some((t) => new Set(t.players.map((p) => final(links, p.id))).size < t.players.length);
		/** Una unión o una separación de las que ofrece la pantalla. */
		function cambio(l: ReturnType<typeof liga>): { links: Links; destino: string } | null {
			const filas = tablaLiga(l);
			const unidos = filas.flatMap((f) => f.resultados.filter((r) => r.unido).map((r) => r.jugadorId));
			if (unidos.length > 0 && azar(4) === 0) {
				const { [alguno(unidos)]: _, ...links } = l.links;
				return { links, destino: '' };
			}
			const pares = filas.flatMap((f) => puedeSer(f, filas).map((d) => [f, d] as const));
			if (pares.length === 0) return null;
			const [f, d] = alguno(pares);
			return { links: unir(l.links, f, d.id), destino: d.id };
		}
		const veces = { solo: 0, cadena: 0, conOtra: 0, avisos: 0 };
		for (let n = 0; n < 1500; n++) {
			const torneos = Object.fromEntries(Array.from({ length: 3 + azar(5) }, (_, t) => {
				const quienes = [...['ana', 'beto'].filter(() => azar(2)), ...Array.from({ length: 1 + azar(3) }, (_, i) => `*g${t}x${i}`)];
				return [`t${t}`, torneo(t + 1, Object.fromEntries(quienes.map((q, i) => [q, i + 1])))];
			}));
			let l = liga(torneos);
			for (let paso = 0; paso < 8; paso++) {
				const mio = cambio(l);
				if (!mio) break;
				const despues = { ...l, links: mio.links };
				expect(deshacer(despues, l.links, mio.links)).toEqual(l.links);
				veces.solo++;
				if (Object.keys({ ...l.links, ...mio.links }).filter((id) => l.links[id] !== mio.links[id]).length > 1) veces.cadena++;

				const otro = cambio(despues);
				if (otro) {
					const links = deshacer({ ...l, links: otro.links }, l.links, mio.links);
					veces[links ? 'conOtra' : 'avisos']++;
					if (links) {
						// Nadie queda sumando a una fila que suma a otra, ni dos del mismo torneo juntos.
						for (const d of Object.values(links)) expect(links[d]).toBeUndefined();
						expect(repetidos(l, links)).toBe(false);
						// Lo que la otra juntó sigue junto, y lo que separó sigue separado.
						for (const id of Object.keys({ ...mio.links, ...otro.links })) {
							if (mio.links[id] === otro.links[id]) continue;
							if (otro.links[id]) expect(final(links, id)).toBe(final(links, otro.destino));
							else if (!otro.destino) expect(links[id]).toBeUndefined();
						}
					}
				}
				l = despues;
			}
		}
		// Que de verdad haya probado de todo.
		expect(Math.min(veces.solo, veces.cadena, veces.conOtra, veces.avisos)).toBeGreaterThan(100);
	});
});

it('falla 4: la fila del inicio dice si falta sumar un torneo', () => {
	const l = leerLiga('l', { name: 'Liga', ...PUNTOS, tournaments: { a: torneo(1, { ana: 1 }) } });
	expect(render(FilaLigaInicio, { props: { liga: l, uid: 'ana', porSumar: 1 } }).body).toContain('Falta sumar 1 torneo terminado');
	expect(render(FilaLigaInicio, { props: { liga: l, uid: 'ana' } }).body).not.toContain('Falta sumar');
});

it('falla 2: la tabla no se ensancha con un nombre largo', () => {
	// El ancho se mide en el navegador; acá se cuida que nadie saque lo que lo evita.
	const { body } = render(TablaLiga, { props: { liga: leerLiga('l', { ...PUNTOS, tournaments: { a: torneo(1, { ana: 1 }) } }) } });
	expect(body).toMatch(/<table class="[^"]*table-fixed/);
});

it('falla 2: una columna con nombres largos no aplasta a la otra, ni en la liga ni en el inicio', () => {
	// `1fr` solo no achica por debajo del texto: hace falta `minmax(0, …)`, que es lo que da `grid-cols-1`.
	const paginas = import.meta.glob<string>(['/src/routes/+page.svelte', '/src/routes/leagues/*/+page.svelte'], { query: '?raw', import: 'default', eager: true });
	expect(Object.keys(paginas)).toHaveLength(2);
	for (const texto of Object.values(paginas)) {
		expect(texto.match(/grid-cols-\[[^\]]*fr[^\]]*\]/g)!.join(' ').replace(/minmax\(0,\d+fr\)/g, '')).not.toContain('fr');
		expect(texto).not.toMatch(/class="grid (?!grid-cols-)/);
	}
});

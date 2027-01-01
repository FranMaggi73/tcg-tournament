/** Nombres que entran en un renglón del celular sin que dos personas se confundan. */
const LARGO = 19;
const PARTICULAS = /^(de|del|la|las|los|y|da|do|dos|van|von)$/i;

/** De la más corta a la entera. */
function formas(nombre: string): string[] {
	const palabras = nombre.split(' ');
	if (nombre.length <= LARGO || palabras.length < 2) return [nombre];
	const hasta = palabras.flatMap((p, i) => (i > 0 && !PARTICULAS.test(p) ? [palabras.slice(0, i + 1).join(' ')] : []));
	const entran = hasta.filter((f) => f.length <= LARGO);
	return entran.length > 0 ? hasta.slice(entran.length - 1) : [`${palabras[0]} ${palabras[1][0]}.`, ...hasta];
}

/**
 * Cómo escribir cada nombre de una lista: «Juan Cruz Santillán de la Fuente» pasa a «Juan Cruz Santillán» y
 * «Maximiliano Bustamante» a «Maximiliano B.». Si otra persona de la lista empieza igual, se alarga hasta que se
 * distingan. El nombre entero tiene que seguir a mano: ver `Nombre.svelte`.
 */
export function acortar(nombres: string[]): Record<string, string> {
	// Los espacios de más no se ven: se sacan antes de comparar.
	const todos = [...new Set(nombres)].map((n) => {
		const limpio = n.trim().replace(/\s+/g, ' ');
		return { n, limpio, bajo: limpio.toLowerCase() };
	});
	return Object.fromEntries(
		todos.map(({ n, limpio }) => [n, formas(limpio).find((f) => !todos.some((o) => o.limpio !== limpio && o.bajo.startsWith(f.replace(/\.$/, '').toLowerCase()))) ?? limpio])
	);
}

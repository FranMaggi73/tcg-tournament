/** Error con un texto pensado para mostrarle a la persona. */
export class AvisoError extends Error {}

/** Espera algo que sin señal no contesta nunca. Lo que estaba en camino sigue: solo se deja de esperar. */
export async function conLimite<T>(promesa: Promise<T>, ms: number, aviso: string): Promise<T> {
	let reloj: ReturnType<typeof setTimeout> | undefined;
	const limite = new Promise<never>((_, fallar) => (reloj = setTimeout(() => fallar(new AvisoError(aviso)), ms)));
	try {
		return await Promise.race([promesa, limite]);
	} finally {
		clearTimeout(reloj);
	}
}

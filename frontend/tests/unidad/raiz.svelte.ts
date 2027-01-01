/** Arma un almacén fuera de un componente. Devuelve cómo soltarlo. */
export const raiz = (armar: () => void) => $effect.root(armar);

/** Datos que avisan cuando cambian, como los de un almacén. */
export function cajon<T extends object>(datos: T): T {
	const vivo = $state(datos);
	return vivo;
}

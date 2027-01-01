/** Arma un almacén fuera de un componente. Devuelve cómo soltarlo. */
export const raiz = (armar: () => void) => $effect.root(armar);

import type { Snippet } from 'svelte';

interface Contenido {
	/** Va en lugar de la marca. */
	titulo?: Snippet;
	/** Antes de la foto. */
	acciones?: Snippet;
}

let actual = $state.raw<Contenido>({});
/** El mismo, sin pasar por Svelte: al limpiar un efecto, `actual` todavía da el valor anterior y borraría lo que puso la página nueva. */
let ultimo: Contenido = {};

export const barra = {
	get actual() {
		return actual;
	}
};

/** Lo que la página pone en la barra de arriba, para no gastar otro renglón. Se llama al crear el componente. */
export function ponerEnBarra(contenido: Contenido) {
	$effect.pre(() => {
		actual = ultimo = contenido;
		return () => {
			if (ultimo === contenido) actual = ultimo = {};
		};
	});
}

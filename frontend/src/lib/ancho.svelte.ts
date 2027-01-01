import { MediaQuery } from 'svelte/reactivity';

/** Entran las partidas y la tabla una al lado de la otra: ahí no hacen falta pestañas para separarlas. */
export const escritorio = new MediaQuery('width >= 64rem', false);

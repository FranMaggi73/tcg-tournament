import type { Environment } from 'vitest/runtime';

/** Para los almacenes `.svelte.ts`, en los archivos `*.navegador.test.ts`: compilados como para el servidor, los `$effect` no corren. */
export default { name: 'navegador', viteEnvironment: 'client', setup: () => ({ teardown() {} }) } satisfies Environment;

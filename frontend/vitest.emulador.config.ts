import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

// Pruebas contra los emuladores: se corren con `npm run test:emulador` desde la raíz.
// Cada archivo usa su propio proyecto «demo-», así pueden correr a la vez sin pisarse.
export default defineConfig({
	plugins: [svelte()],
	resolve: { alias: { $lib: fileURLToPath(new URL('./src/lib', import.meta.url)) } },
	test: { include: ['tests/emulador/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 30_000 }
});

import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	server: {
		headers: {
			'Cross-Origin-Opener-Policy': 'same-origin-allow-popups'
		}
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{ extends: true, test: { name: 'unidad', environment: 'node', include: ['tests/unidad/**/*.test.ts'], exclude: ['**/*.navegador.test.ts'] } },
			{ extends: true, resolve: { conditions: ['browser'] }, test: { name: 'navegador', environment: './tests/unidad/navegador.ts', include: ['tests/unidad/**/*.navegador.test.ts'] } }
		]
	}
});

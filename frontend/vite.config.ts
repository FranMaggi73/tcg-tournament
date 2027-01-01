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
		environment: 'node',
		include: ['tests/unidad/**/*.test.ts']
	}
});

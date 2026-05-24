import adapter from '@sveltejs/adapter-static';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries.
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	kit: {
		adapter: adapter({
			// '200.html' es el fallback para SPAs en Firebase Hosting.
			// Coincide con el rewrite "**" -> "/200.html" en firebase.json.
			fallback: '200.html'
		})
	}
};

export default config;
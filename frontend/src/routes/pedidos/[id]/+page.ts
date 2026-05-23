/// <reference types="@sveltejs/kit" />

// Load function for pedido detail page
export async function load({ params, url }: { params: { id: string }; url: URL }) {
	const id = params.id;
	try {
		const response = await fetch(`/api/pedidos/${id}`);
		if (!response.ok) {
			throw new Error(`Failed to load pedido: ${response.statusText}`);
		}
		const pedido = await response.json();
		return {
			props: {
				pedido
			}
		};
	} catch (error) {
		return {
			props: {
				error: error instanceof Error ? error.message : 'Error al cargar el pedido'
			}
		};
	}
}
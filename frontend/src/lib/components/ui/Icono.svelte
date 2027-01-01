<script lang="ts" module>
	const TRAZOS = {
		mas: 'M12 5v14M5 12h14',
		cerrar: 'M6 18 18 6M6 6l12 12',
		atras: 'M15 19l-7-7 7-7',
		adelante: 'M9 5l7 7-7 7',
		abajo: 'M5 9l7 7 7-7',
		tilde: 'M5 13l4 4L19 7',
		copiar: 'M9 9h10v11H9zM5 15V4h10',
		gente: 'M16 20v-1a5 5 0 0 0-10 0v1M11 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 20v-1a4 4 0 0 0-3-3.9M16 4.3a3.5 3.5 0 0 1 0 6.5',
		bajar: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14',
		alerta: 'M12 8v5m0 3h.01M10.3 4 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z',
		salir: 'M16 16l4-4-4-4M20 12H9M12 20H5V4h7',
		mensaje: 'M4 20l1.3-4A8 8 0 1 1 8.5 19z'
	};
	export type NombreIcono = keyof typeof TRAZOS;
</script>

<script lang="ts">
	let { nombre, class: clase = 'size-5' } = $props<{ nombre: NombreIcono; class?: string }>();
</script>

<svg class="shrink-0 {clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	<path d={TRAZOS[nombre as NombreIcono]} />
</svg>

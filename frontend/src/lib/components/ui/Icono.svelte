<script lang="ts" module>
	const TRAZOS = {
		mas: 'M12 5v14M5 12h14',
		nadie: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M6 6l12 12',
		lapiz: 'M4 20h4L19.5 8.5l-4-4L4 16zM13 7l4 4',
		ver: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
		cerrar: 'M6 18 18 6M6 6l12 12',
		atras: 'M15 19l-7-7 7-7',
		adelante: 'M9 5l7 7-7 7',
		abajo: 'M5 9l7 7 7-7',
		tilde: 'M5 13l4 4L19 7',
		copiar: 'M9 9h10v11H9zM5 15V4h10',
		reloj: 'M12 5.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M12 9v4l2.5 1.5M9.5 2.5h5',
		compartir: 'M12 15V4m0 0L8 8m4-4 4 4M5 13v7h14v-7',
		bajar: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14',
		alerta: 'M12 8v5m0 3h.01M10.3 4 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z'
	};
	export type NombreIcono = keyof typeof TRAZOS;
</script>

<script lang="ts">
	let { nombre, class: clase = 'size-5' } = $props<{ nombre: NombreIcono; class?: string }>();
</script>

<svg class="shrink-0 {clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	<path d={TRAZOS[nombre as NombreIcono]} />
</svg>

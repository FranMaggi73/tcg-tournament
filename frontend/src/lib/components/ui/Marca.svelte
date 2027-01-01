<script lang="ts">
	let { class: clase = 'size-8' } = $props<{ class?: string }>();
</script>

<!-- Dos lados de la mesa: el rival arriba, vos abajo. -->
<svg class="shrink-0 {clase}" viewBox="4 3 24 26" aria-hidden="true">
	<path d="M6 5h20v9L6 19z" fill="var(--color-secondary)" />
	<path d="M26 27H6v-4.5L26 17.5z" fill="var(--color-primary)" />
</svg>

<script lang="ts">
	let { class: clase = 'size-5' } = $props<{ class?: string }>();
</script>

<!-- El recorrido de un torneo: ganó, perdió, ganó. De paso, una Y. -->
<svg class="shrink-0 text-marca {clase}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
	<rect x="2" y="3" width="5.5" height="10" rx="1" /><rect x="9.25" y="11" width="5.5" height="10" rx="1" /><rect x="16.5" y="3" width="5.5" height="10" rx="1" />
</svg>

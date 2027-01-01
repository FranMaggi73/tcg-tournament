<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import { goto } from '$app/navigation';

	const features = [
		{
			icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
			title: 'Sistema Suizo',
			desc: 'Pairings automáticos y desempates del reglamento oficial.'
		},
		{
			icon: 'M13 10V3L4 14h7v7l9-11h-7z',
			title: 'Tiempo Real',
			desc: 'Standings y resultados actualizados al instante para todos.'
		},
		{
			icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
			title: 'Pedidos Grupales',
			desc: 'Coordiná compras de cartas con precios, rarezas y envío.'
		},
		{
			icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
			title: 'Amigos e Invitaciones',
			desc: 'Invitá amigos directo a torneos y pedidos con un clic.'
		},
	];
</script>

<div class="min-h-screen bg-base-100 flex flex-col items-center justify-center px-5 py-12">
	<!-- Hero -->
	<section class="flex flex-col items-center text-center px-5 max-w-lg mx-auto w-full">
		<div class="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 border border-primary/20 rounded-full text-primary text-xs font-bold tracking-widest uppercase mb-5">
			<span class="w-1.5 h-1.5 rounded-full bg-primary"></span>
			Para duelistas
		</div>

		<h1 class="text-4xl sm:text-5xl font-black leading-tight mb-4">
			<span class="text-primary">El hub</span><br>
			<span class="text-base-content">de tu comunidad</span>
		</h1>

		<p class="text-base-content/55 text-base max-w-sm leading-relaxed mb-8">
			Torneos suizos, pedidos grupales y gestión de amigos. Todo en tiempo real.
		</p>
	</section>

	<div class="h-px bg-base-300 max-w-lg mx-auto w-full"></div>

	<!-- Features -->
	<section class="px-5 py-10 max-w-lg mx-auto w-full">
		<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
			{#each features as feat}
				<div class="flex items-start gap-3 p-4 rounded-xl bg-base-200 border border-base-300">
					<div class="w-8 h-8 shrink-0 rounded-lg bg-primary/15 flex items-center justify-center mt-0.5">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
							<path stroke-linecap="round" stroke-linejoin="round" d={feat.icon} />
						</svg>
					</div>
					<div>
						<p class="font-bold text-sm text-base-content">{feat.title}</p>
						<p class="text-xs text-base-content/50 mt-0.5 leading-relaxed">{feat.desc}</p>
					</div>
				</div>
			{/each}
		</div>
	</section>

</div>
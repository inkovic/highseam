<script lang="ts">
	import Dashboard from '$lib/admin/Dashboard.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<!-- Replace or wrap <Dashboard> to build your own first screen. -->
<Dashboard {data} />

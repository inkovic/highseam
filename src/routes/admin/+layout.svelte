<script lang="ts">
	import AdminShell from '$lib/admin/AdminShell.svelte';
	import type { LayoutData } from './$types';
	import type { Snippet } from 'svelte';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

<!-- The frame (sidebar, small-screen menu, ⌘K, theme switch, toasts) is a
     package component since 1.9.0, so it improves with the package. To change
     the frame, replace <AdminShell> with your own markup. -->
<AdminShell {data}>
	{@render children()}
</AdminShell>

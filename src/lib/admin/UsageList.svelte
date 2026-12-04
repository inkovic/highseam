<script lang="ts">
	/**
	 * "Used in N places" for any document (1.9.0).
	 *
	 *   <UsageList collection="categories" id={doc.id} />          asks on click
	 *   <UsageList collection="media" id={doc.id} usage={data.usage} />  already loaded
	 *
	 * Without `usage` it loads on demand: the list is a scan of every
	 * collection that can reference this one, which is worth a click on a
	 * large site and not worth paying on every page view.
	 */
	import { labelize } from './client';
	import { fetchUsage, type Usage } from './usage';

	let {
		collection,
		id,
		usage = undefined,
		unusedText = 'Not referenced anywhere.'
	}: {
		collection: string;
		id: string;
		usage?: Usage[];
		unusedText?: string;
	} = $props();

	let loaded = $state<Usage[] | null>(null);
	let phase = $state<'idle' | 'loading' | 'error'>('idle');
	const list = $derived(usage ?? loaded);

	// Another document on the same page component: forget the old answer.
	let lastKey = '';
	$effect(() => {
		const key = `${collection}/${id}`;
		if (key !== lastKey) {
			lastKey = key;
			loaded = null;
			phase = 'idle';
		}
	});

	async function load() {
		phase = 'loading';
		const found = await fetchUsage(collection, id);
		if (found) {
			loaded = found;
			phase = 'idle';
		} else phase = 'error';
	}
</script>

<div>
	{#if list}
		<h2 class="mb-2 text-xs font-semibold tracking-widest text-(--color-muted) uppercase">
			Used in {list.length} place{list.length === 1 ? '' : 's'}
		</h2>
		{#if list.length === 0}
			<p class="text-xs text-(--color-muted)">{unusedText}</p>
		{:else}
			<ul class="space-y-1.5">
				{#each list as use (use.collection + use.id + use.field)}
					<li>
						<a
							href="/admin/{use.collection}/{use.id}"
							class="block rounded-(--radius) border border-(--color-border) bg-(--color-elevate) px-3 py-1.5 text-xs hover:border-(--color-primary)"
						>
							<span class="font-medium">{use.title}</span>
							<span class="text-(--color-muted)"> · {labelize(use.collection)} · {labelize(use.field)}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		<button
			type="button"
			onclick={load}
			disabled={phase === 'loading'}
			class="text-xs font-medium text-(--color-primary) hover:underline disabled:opacity-60"
		>
			{phase === 'loading' ? 'Looking…' : 'Where is this used?'}
		</button>
		{#if phase === 'error'}
			<p class="mt-1 text-xs text-(--color-danger)">Could not load the list.</p>
		{/if}
	{/if}
</div>

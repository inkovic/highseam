<script lang="ts">
	/**
	 * ⌘K / Ctrl-K: jump anywhere in the admin (1.9.0).
	 *
	 * Lists every collection and global, "New …" for each collection, and,
	 * once you type, documents whose title matches, from every collection. The
	 * document search uses the same `/api/<collection>/options?q=` endpoint
	 * the relationship pickers use, so read access applies.
	 *
	 * Inside a rich-text editor ⌘K is "add link", and stays that.
	 */
	import { goto } from '$app/navigation';
	import { tick } from 'svelte';

	interface NavCollection {
		slug: string;
		labels: { singular: string; plural: string };
		upload?: boolean;
	}
	interface Item {
		key: string;
		label: string;
		hint: string;
		href: string;
	}

	let {
		open = $bindable(false),
		collections = [],
		globals = []
	}: {
		open?: boolean;
		collections?: NavCollection[];
		globals?: { slug: string; label: string }[];
	} = $props();

	let query = $state('');
	let active = $state(0);
	let inputEl: HTMLInputElement | undefined = $state();
	let listEl: HTMLDivElement | undefined = $state();
	let docs = $state<Item[]>([]);
	let searching = $state(false);

	const staticItems = $derived<Item[]>([
		{ key: 'dash', label: 'Dashboard', hint: 'Go to', href: '/admin' },
		...collections.map((c) => ({ key: `c:${c.slug}`, label: c.labels.plural, hint: 'Go to', href: `/admin/${c.slug}` })),
		...globals.map((g) => ({ key: `g:${g.slug}`, label: g.label, hint: 'Edit', href: `/admin/globals/${g.slug}` })),
		...collections.map((c) => ({
			key: `n:${c.slug}`,
			label: `New ${c.labels.singular.toLowerCase()}`,
			hint: c.upload ? 'Upload' : 'Create',
			href: `/admin/${c.slug}/create`
		}))
	]);

	/** Every word of the query must appear; matches at a word start rank first. */
	function score(label: string, q: string): number {
		const l = label.toLowerCase();
		let total = 0;
		for (const word of q.toLowerCase().split(/\s+/).filter(Boolean)) {
			const i = l.indexOf(word);
			if (i === -1) return -1;
			total += i === 0 || l[i - 1] === ' ' ? 2 : 1;
		}
		return total;
	}
	const matches = $derived.by(() => {
		const q = query.trim();
		if (!q) return staticItems;
		return staticItems
			.map((item) => ({ item, s: score(item.label, q) }))
			.filter((x) => x.s >= 0)
			.sort((a, b) => b.s - a.s)
			.map((x) => x.item);
	});
	const items = $derived([...matches, ...docs]);

	// Document search: debounced, newest request wins.
	let timer: ReturnType<typeof setTimeout> | undefined;
	let run = 0;
	$effect(() => {
		const q = query.trim();
		clearTimeout(timer);
		if (!open || q.length < 2) {
			docs = [];
			searching = false;
			return;
		}
		searching = true;
		const mine = ++run;
		timer = setTimeout(async () => {
			const found = await Promise.all(
				collections.slice(0, 12).map(async (c) => {
					try {
						const res = await fetch(`/api/${c.slug}/options?q=${encodeURIComponent(q)}&limit=4`);
						if (!res.ok) return [];
						const body = (await res.json()) as { options?: { id: string; title: string }[] };
						return (body.options ?? []).map((o) => ({
							key: `d:${c.slug}:${o.id}`,
							label: o.title,
							hint: c.labels.singular,
							href: `/admin/${c.slug}/${o.id}`
						}));
					} catch {
						return [];
					}
				})
			);
			if (mine !== run) return;
			docs = found.flat();
			searching = false;
		}, 180);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		// Keep the highlighted row valid as results change.
		if (active >= items.length) active = Math.max(0, items.length - 1);
	});
	$effect(() => {
		if (open) {
			query = '';
			active = 0;
			docs = [];
			tick().then(() => inputEl?.focus());
		}
	});

	function choose(item: Item | undefined) {
		if (!item) return;
		open = false;
		goto(item.href);
	}
	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const n = items.length;
			if (n === 0) return;
			active = (active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
			tick().then(() => listEl?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
		} else if (e.key === 'Enter') {
			e.preventDefault();
			choose(items[active]);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			open = false;
		}
	}

	// The global shortcut.
	$effect(() => {
		if (typeof window === 'undefined') return;
		const onKey = (e: KeyboardEvent) => {
			if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
			// The rich-text editor's ⌘K (link) keeps its meaning.
			const t = e.target as HTMLElement | null;
			if (t?.closest?.('[contenteditable="true"], [contenteditable=""]')) return;
			// Another modal owns the keyboard.
			if (!open && document.querySelector('[aria-modal="true"]')) return;
			e.preventDefault();
			open = !open;
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});
</script>

{#if open}
	<div class="fixed inset-0 z-[9000] flex items-start justify-center p-4 pt-[12vh]">
		<button type="button" class="absolute inset-0 cursor-default bg-black/40" aria-label="Close" tabindex="-1" onclick={() => (open = false)}></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Jump to"
			class="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg) shadow-2xl"
		>
			<div class="flex items-center gap-3 border-b border-(--color-border) px-4">
				<svg class="h-4 w-4 shrink-0 text-(--color-muted)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
				<input
					bind:this={inputEl}
					bind:value={query}
					onkeydown={onKeydown}
					oninput={() => (active = 0)}
					type="text"
					role="combobox"
					aria-expanded="true"
					aria-controls="hs-palette-list"
					aria-autocomplete="list"
					autocomplete="off"
					spellcheck="false"
					placeholder="Jump to a collection, or type to find a document…"
					class="w-full bg-transparent py-3.5 text-sm text-(--color-fg) placeholder-(--color-muted) focus:outline-none"
				/>
				<kbd class="shrink-0 rounded border border-(--color-border) px-1.5 py-0.5 text-[10px] text-(--color-muted)">esc</kbd>
			</div>
			<div bind:this={listEl} id="hs-palette-list" role="listbox" class="min-h-0 flex-1 overflow-y-auto p-1.5">
				{#each items as item, i (item.key)}
					<button
						type="button"
						role="option"
						aria-selected={i === active}
						onmousemove={() => (active = i)}
						onclick={() => choose(item)}
						class="flex w-full items-center gap-3 rounded-(--radius) px-3 py-2 text-left text-sm {i === active
							? 'bg-(--color-elevate-2) text-(--color-fg)'
							: 'text-(--color-fg)'}"
					>
						<span class="w-14 shrink-0 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">{item.hint}</span>
						<span class="min-w-0 flex-1 truncate">{item.label}</span>
						{#if i === active}<span class="text-xs text-(--color-muted)" aria-hidden="true">↵</span>{/if}
					</button>
				{:else}
					<p class="px-3 py-6 text-center text-sm text-(--color-muted)">
						{searching ? 'Searching…' : 'Nothing matches.'}
					</p>
				{/each}
				{#if searching && items.length > 0}
					<p class="px-3 py-2 text-xs text-(--color-muted)">Searching documents…</p>
				{/if}
			</div>
		</div>
	</div>
{/if}

<script lang="ts">
	/**
	 * The admin's first screen (1.9.0): what you were last working on, what
	 * is waiting to be published, then every collection.
	 *
	 *   // +page.server.ts
	 *   export const load = ({ locals }) => loadDashboard(locals.cms, { user: locals.user });
	 *   // +page.svelte  (collections come from the admin layout's data)
	 *   <Dashboard {data} />
	 */
	import { timeAgo, formatDate } from './client';
	import type { DashboardData } from './server';

	interface DashCollection {
		slug: string;
		labels: { singular: string; plural: string };
		description?: string;
		auth?: boolean;
		upload?: boolean;
	}

	let { data }: { data: Partial<DashboardData> & { collections?: DashCollection[]; user?: Record<string, unknown> | null } } = $props();

	const collections = $derived(data.collections ?? []);
	const counts = $derived(data.counts ?? {});
	const drafts = $derived(data.drafts ?? {});
	const recent = $derived(data.recent ?? []);
	const waiting = $derived(collections.filter((c) => (drafts[c.slug] ?? 0) > 0));

	/** True on a pristine install: no non-user documents anywhere yet. */
	const pristine = $derived(collections.every((c) => c.auth || (counts[c.slug] ?? 0) === 0));
	const firstContent = $derived(collections.find((c) => !c.auth && !c.upload));
	const firstMedia = $derived(collections.find((c) => c.upload));
	const firstName = $derived(typeof data.user?.name === 'string' ? data.user.name.split(' ')[0] : '');
</script>

<div class="mb-8">
	<h1 class="text-2xl font-semibold tracking-tight">{firstName ? `Welcome back, ${firstName}` : 'Dashboard'}</h1>
	{#if pristine}
		<p class="mt-1 text-sm text-(--color-muted)">
			Database adapter: <code class="rounded bg-(--color-elevate-2) px-1.5 py-0.5 text-xs">{data.dbName}</code>
			— collections are generated from <code class="rounded bg-(--color-elevate-2) px-1.5 py-0.5 text-xs">src/cms.config.ts</code>
		</p>
	{/if}
</div>

{#if pristine}
	<div class="mb-6 rounded-xl border border-(--color-primary)/40 bg-(--color-elevate) p-5">
		<h2 class="font-medium">First steps</h2>
		<ol class="mt-2 space-y-1.5 text-sm text-(--color-muted)">
			{#if firstContent}
				<li>
					1 · <a href="/admin/{firstContent.slug}/create" class="text-(--color-primary) hover:underline">Create your first {firstContent.labels.singular.toLowerCase()}</a>
					— try the rich text editor: paste something, select a line, hit H2.
				</li>
			{/if}
			{#if firstMedia}
				<li>
					2 · <a href="/admin/{firstMedia.slug}" class="text-(--color-primary) hover:underline">Drop an image into {firstMedia.labels.plural.toLowerCase()}</a>
					— or upload straight from any image field.
				</li>
			{/if}
			<li>
				3 · Shape it in <code class="rounded bg-(--color-elevate-2) px-1 text-xs">src/cms.config.ts</code>
				— every collection you add gets a database, APIs and this admin automatically.
			</li>
		</ol>
	</div>
{/if}

{#if waiting.length > 0}
	<div class="mb-6 flex flex-wrap items-center gap-2 text-sm">
		<span class="text-(--color-muted)">Waiting to be published:</span>
		{#each waiting as col (col.slug)}
			<a
				href="/admin/{col.slug}?drafts=open"
				class="inline-flex items-center gap-1.5 rounded-full border border-(--color-border) px-3 py-1 hover:border-(--color-primary) hover:text-(--color-primary)"
			>
				<span class="font-semibold tabular-nums">{drafts[col.slug]}</span>
				{(drafts[col.slug] === 1 ? col.labels.singular : col.labels.plural).toLowerCase()}
			</a>
		{/each}
	</div>
{/if}

{#if recent.length > 0}
	<section class="mb-8">
		<h2 class="mb-2 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">Pick up where you left off</h2>
		<ul class="divide-y divide-(--color-border) overflow-hidden rounded-xl border border-(--color-border)">
			{#each recent as doc (doc.collection + doc.id)}
				<li>
					<a href="/admin/{doc.collection}/{doc.id}" class="flex items-center gap-3 bg-(--color-bg) px-4 py-2.5 text-sm hover:bg-(--color-elevate)">
						<span class="min-w-0 flex-1 truncate font-medium">{doc.title}</span>
						{#if doc.status === 'draft'}
							<span class="shrink-0 rounded-full border border-(--color-border) px-2 py-0.5 text-xs text-(--color-muted)">Draft</span>
						{/if}
						<span class="hidden w-28 shrink-0 truncate text-xs text-(--color-muted) sm:block">{doc.collectionLabel}</span>
						<time class="w-24 shrink-0 text-right text-xs text-(--color-muted)" datetime={doc.updatedAt} title={formatDate(doc.updatedAt)}>
							{timeAgo(doc.updatedAt)}
						</time>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<h2 class="mb-2 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">Collections</h2>
<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
	{#each collections as col (col.slug)}
		<div class="group relative rounded-xl border border-(--color-border) bg-(--color-elevate) p-5 transition-colors hover:border-(--color-primary)">
			<div class="flex items-baseline justify-between gap-3">
				<h3 class="font-medium">
					<!-- The whole card is the link; "New" sits above it. -->
					<a href="/admin/{col.slug}" class="after:absolute after:inset-0 after:rounded-xl focus:outline-none">{col.labels.plural}</a>
				</h3>
				<span class="text-2xl font-semibold text-(--color-primary) tabular-nums">
					{(counts[col.slug] ?? -1) >= 0 ? counts[col.slug] : '·'}
				</span>
			</div>
			{#if col.description}
				<p class="mt-2 text-xs text-(--color-muted)">{col.description}</p>
			{/if}
			<a
				href="/admin/{col.slug}/create"
				class="relative z-10 mt-3 inline-block text-xs text-(--color-muted) hover:text-(--color-primary)"
			>
				+ {col.upload ? 'Upload' : `New ${col.labels.singular.toLowerCase()}`}
			</a>
		</div>
	{/each}
</div>

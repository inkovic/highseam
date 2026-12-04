<script lang="ts">
	/**
	 * One cell of a collection list (1.9.0). The list route used to print
	 * `displayValue(doc[column])` for everything; this renders by what the
	 * column is: a status chip, a select's label instead of its stored value,
	 * a tick, a thumbnail, a related document's title, "3 days ago".
	 *
	 *   <ListCell collection={data.collection} {doc} column={colName} />
	 */
	import { displayValue, formatDate, timeAgo, type ClientCollection } from './client';

	let {
		collection,
		doc,
		column
	}: {
		collection: Pick<ClientCollection, 'fields'>;
		doc: Record<string, unknown>;
		column: string;
	} = $props();

	const field = $derived(collection.fields.find((f) => f.name === column));
	const value = $derived(doc[column]);
	const empty = $derived(
		value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
	);
	const kind = $derived.by(() => {
		if (column === '_status') return 'status';
		if (column === 'createdAt' || column === 'updatedAt') return 'when';
		switch (field?.type) {
			case 'checkbox':
				return 'bool';
			case 'date':
				return 'date';
			case 'select':
				return 'select';
			case 'upload':
				return 'upload';
			case 'number':
				return 'number';
			case 'richText':
			case 'html':
				return 'prose';
			case 'blocks':
			case 'array':
			case 'gallery':
				return 'rows';
			default:
				return 'text';
		}
	});

	function optionLabel(v: unknown): string {
		return field?.options?.find((o) => o.value === v)?.label ?? String(v);
	}
	/** Plain-text start of a rich text / html value. */
	function excerpt(v: unknown): string {
		let html = '';
		if (typeof v === 'string') html = v;
		else if (Array.isArray(v))
			html = v.map((n) => (n && typeof n === 'object' ? String((n as { html?: unknown }).html ?? '') : '')).join(' ');
		const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
		return text.length > 70 ? text.slice(0, 67) + '…' : text;
	}
	const uploads = $derived(
		kind === 'upload'
			? (Array.isArray(value) ? value : [value]).filter(
					(v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object'
				)
			: []
	);
	const rowNoun = $derived(field?.type === 'blocks' ? 'block' : field?.type === 'gallery' ? 'image' : 'row');
</script>

{#if kind === 'bool'}
	<!-- An unknown (NULL) checkbox is not "No". -->
	{#if value === true || value === 1 || value === 'true'}
		<span class="text-(--color-success)" title="Yes">✓<span class="sr-only"> Yes</span></span>
	{:else if empty}
		<span class="opacity-50">—</span>
	{:else}
		<span class="opacity-60" title="No">✕<span class="sr-only"> No</span></span>
	{/if}
{:else if empty}
	<span class="opacity-50">—</span>
{:else if kind === 'status'}
	{@const published = value === 'published'}
	<span
		class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium {published
			? 'border-(--color-success)/40 text-(--color-success)'
			: 'border-(--color-border) text-(--color-muted)'}"
	>
		<span class="h-1.5 w-1.5 rounded-full {published ? 'bg-(--color-success)' : 'bg-(--color-muted)'}"></span>
		{published ? 'Published' : value === 'draft' ? 'Draft' : String(value)}
	</span>
{:else if kind === 'when'}
	<time datetime={String(value)} title={formatDate(String(value))}>{timeAgo(String(value))}</time>
{:else if kind === 'date'}
	<time datetime={String(value)}>{formatDate(String(value))}</time>
{:else if kind === 'select'}
	{(Array.isArray(value) ? value : [value]).map(optionLabel).join(', ')}
{:else if kind === 'number'}
	<span class="tabular-nums">{String(value)}</span>
{:else if kind === 'prose'}
	{excerpt(value) || '—'}
{:else if kind === 'rows'}
	{@const n = Array.isArray(value) ? value.length : 0}
	{n} {rowNoun}{n === 1 ? '' : 's'}
{:else if kind === 'upload' && uploads.length > 0}
	<span class="inline-flex items-center gap-2">
		{#each uploads.slice(0, 3) as u (u.id)}
			{#if typeof u.url === 'string' && String(u.mimeType ?? '').startsWith('image/')}
				<img src={u.url} alt="" class="h-7 w-7 rounded border border-(--color-border) object-cover" loading="lazy" />
			{/if}
		{/each}
		<span class="truncate">{displayValue(uploads.length === 1 ? uploads[0] : uploads)}</span>
	</span>
{:else}
	{displayValue(value)}
{/if}

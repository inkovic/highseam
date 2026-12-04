<script lang="ts">
	import RelationPicker from './RelationPicker.svelte';
	import TagsInput from './TagsInput.svelte';
	import GalleryInput from './GalleryInput.svelte';
	import EmbedInput from './EmbedInput.svelte';
	import LinkInput from './LinkInput.svelte';
	import type { ClientField } from './client';

	interface RelOption {
		id: string;
		title: string;
		url?: string;
		mimeType?: string;
	}

	let {
		field,
		value = undefined,
		relOptions = {},
		error = undefined,
		mediaAspects = []
	}: {
		field: ClientField;
		value?: unknown;
		relOptions?: Record<string, RelOption[]>;
		error?: string;
		/** Aspect registry, forwarded to upload fields' in-context edit modal. */
		mediaAspects?: { name: string; ratio: string; contexts?: string[] }[];
	} = $props();

	const inputClass =
		'w-full rounded-(--radius) border border-(--color-border) bg-(--color-elevate) px-3 py-2 text-sm text-(--color-fg) placeholder-(--color-muted) focus:border-(--color-primary) focus:outline-none disabled:opacity-50';

	function asString(v: unknown): string {
		if (v === null || v === undefined) return '';
		return String(v);
	}
	function asJSON(v: unknown): string {
		if (v === null || v === undefined || v === '') return '';
		if (typeof v === 'string') return v;
		return JSON.stringify(v, null, 2);
	}
	function asDateInput(v: unknown): string {
		const s = asString(v);
		if (!s) return '';
		const d = new Date(s);
		if (Number.isNaN(d.getTime())) return '';
		return d.toISOString().slice(0, 10);
	}
	function isSelected(v: unknown, optionValue: string): boolean {
		if (Array.isArray(v)) return v.some((x) => relId(x) === optionValue || x === optionValue);
		return relId(v) === optionValue || v === optionValue;
	}
	/** A populated relationship arrives as a doc; an unpopulated one as an id. */
	function relId(v: unknown): string {
		if (v && typeof v === 'object' && 'id' in (v as Record<string, unknown>))
			return String((v as Record<string, unknown>).id);
		return String(v ?? '');
	}

	// 1.9.0: a live count for fields with a length limit, so the limit is
	// something you see while typing and not a validation error after Save.
	const counted = $derived(
		(field.type === 'text' || field.type === 'textarea') && (field.maxLength ?? 0) > 0
	);
	let typed = $state<number | null>(null);
	const length = $derived(typed ?? asString(value).length);
	const over = $derived(counted && length > (field.maxLength ?? Infinity));
	function count(e: Event) {
		typed = (e.currentTarget as HTMLInputElement | HTMLTextAreaElement).value.length;
	}
</script>

<div class="space-y-1.5">
	<label class="block text-xs font-medium tracking-wide text-(--color-muted) uppercase" for={field.name}>
		{field.label}
		{#if field.required}<span class="text-(--color-primary)">*</span>{/if}
	</label>

	{#if field.type === 'text' || field.type === 'email'}
		<input
			id={field.name}
			name={field.name}
			type={field.type === 'email' ? 'email' : 'text'}
			class={inputClass}
			value={asString(value)}
			placeholder={field.admin.placeholder}
			readonly={field.admin.readOnly}
			disabled={field.admin.readOnly}
			oninput={counted ? count : undefined}
			aria-invalid={error || over ? 'true' : undefined}
		/>
		{#if field.admin.preview === 'image' && asString(value)}
			<img src={asString(value)} alt={field.label} class="mt-2 max-h-40 rounded-(--radius) border border-(--color-border)" />
		{/if}
	{:else if field.type === 'textarea'}
		<textarea
			id={field.name}
			name={field.name}
			rows="4"
			class={inputClass}
			placeholder={field.admin.placeholder}
			oninput={counted ? count : undefined}
			aria-invalid={error || over ? 'true' : undefined}
			readonly={field.admin.readOnly}>{asString(value)}</textarea>
	{:else if field.type === 'richText'}
		<textarea
			id={field.name}
			name={field.name}
			rows="10"
			class="{inputClass} font-mono"
			placeholder={field.admin.placeholder ?? 'Markdown supported…'}
			readonly={field.admin.readOnly}>{asString(value)}</textarea>
		<p class="text-xs text-(--color-muted)">Rich text (markdown-backed)</p>
	{:else if field.type === 'number'}
		<input
			id={field.name}
			name={field.name}
			type="number"
			class={inputClass}
			value={asString(value)}
			min={field.min}
			max={field.max}
			step="any"
			readonly={field.admin.readOnly}
		/>
	{:else if field.type === 'checkbox'}
		<div class="flex items-center gap-2 pt-1">
			<input type="hidden" name={field.name} value="false" />
			<input
				id={field.name}
				name={field.name}
				type="checkbox"
				value="true"
				checked={value === true || value === 'true'}
				disabled={field.admin.readOnly}
				class="h-4 w-4 accent-(--color-primary)"
			/>
			<span class="text-sm text-(--color-muted)">{field.admin.description ?? 'Enabled'}</span>
		</div>
	{:else if field.type === 'date'}
		<input
			id={field.name}
			name={field.name}
			type="date"
			class={inputClass}
			value={asDateInput(value)}
			readonly={field.admin.readOnly}
			disabled={field.admin.readOnly}
		/>
	{:else if field.type === 'select'}
		<!-- 1.9.0: a multi-select with nothing chosen posts no entry at all, so
		     the old value stayed and the field could never be emptied. The empty
		     entry makes "nothing chosen" a value. -->
		{#if field.hasMany}<input type="hidden" name={field.name} value="" />{/if}
		<select
			id={field.name}
			name={field.name}
			multiple={field.hasMany}
			class={inputClass}
			disabled={field.admin.readOnly}
		>
			{#if !field.required && !field.hasMany}
				<option value="">—</option>
			{/if}
			{#each field.options ?? [] as opt (opt.value)}
				<option value={opt.value} selected={isSelected(value, opt.value)}>{opt.label}</option>
			{/each}
		</select>
	{:else if field.type === 'link'}
		<LinkInput name={field.name} {value} relationTo={field.linkTo ?? []} {relOptions} readOnly={field.admin.readOnly} />
	{:else if field.type === 'embed'}
		<EmbedInput name={field.name} {value} readOnly={field.admin.readOnly} />
	{:else if field.type === 'gallery'}
		<GalleryInput
			name={field.name}
			relationTo={field.relationTo ?? ''}
			{value}
			{mediaAspects}
			maxItems={field.maxItems}
			readOnly={field.admin.readOnly}
		/>
	{:else if field.type === 'relationship' || field.type === 'upload'}
		<RelationPicker
			name={field.name}
			options={relOptions[field.relationTo ?? field.name] ?? []}
			{value}
			hasMany={field.hasMany}
			required={field.required}
			relationTo={field.relationTo ?? ''}
			readOnly={field.admin.readOnly}
			searchUrl={field.relationTo ? `/api/${field.relationTo}/options` : ''}
			uploadUrl={field.type === 'upload' && field.relationTo ? `/api/${field.relationTo}` : ''}
			editable={field.type === 'upload'}
			{mediaAspects}
		/>
	{:else if field.type === 'json' && field.admin?.editor === 'tags'}
		<TagsInput name={field.name} {value} readOnly={field.admin.readOnly} />
	{:else if field.type === 'array' || field.type === 'json'}
		<textarea
			id={field.name}
			name={field.name}
			rows="6"
			class="{inputClass} font-mono text-xs"
			placeholder={field.type === 'array' ? '[ { ... }, { ... } ]' : '{ ... }'}
			readonly={field.admin.readOnly}>{asJSON(value)}</textarea>
		<p class="text-xs text-(--color-muted)">
			{field.type === 'array' ? `Array of rows — JSON (fields: ${(field.fields ?? []).map((f) => f.name).join(', ')})` : 'JSON'}
		</p>
	{/if}

	{#if counted || (field.admin.description && field.type !== 'checkbox' && field.type !== 'array' && field.type !== 'json')}
		<div class="flex items-start gap-3">
			{#if field.admin.description && field.type !== 'checkbox'}
				<p class="min-w-0 flex-1 text-xs text-(--color-muted)">{field.admin.description}</p>
			{/if}
			{#if counted}
				<p class="ml-auto shrink-0 text-xs tabular-nums {over ? 'font-medium text-(--color-danger)' : 'text-(--color-muted)'}" aria-live="polite">
					{length} / {field.maxLength}
				</p>
			{/if}
		</div>
	{/if}
	{#if error}
		<p class="text-xs text-(--color-danger)">{error}</p>
	{/if}
</div>

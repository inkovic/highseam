/**
 * Collection config contains functions (access, hooks, validate) that can't
 * cross the server/client boundary. These helpers produce a JSON-safe view of
 * the config for the admin UI.
 */
import type { CollectionConfig, Field, SelectOption } from '$lib/core/types';

export interface ClientField {
	name: string;
	type: Field['type'];
	label: string;
	required: boolean;
	unique: boolean;
	defaultValue?: unknown;
	admin: {
		description?: string;
		placeholder?: string;
		readOnly?: boolean;
		hidden?: boolean;
		group?: string;
		position?: 'sidebar';
		editor?: 'tags';
		preview?: 'image';
	};
	// type-specific
	options?: SelectOption[];
	hasMany?: boolean;
	relationTo?: string;
	fields?: ClientField[];
	blocks?: ClientBlock[];
	minRows?: number;
	maxRows?: number;
	maxItems?: number;
	/** link: collections internal links may target. */
	linkTo?: string[];
	/** richText: embeddable upload collection + relationship targets */
	uploads?: string;
	relationships?: string[];
	/** richText: allow embed nodes (paste-a-URL). */
	embeds?: boolean;
	minLength?: number;
	maxLength?: number;
	min?: number;
	max?: number;
}

export interface ClientBlock {
	slug: string;
	label: string;
	fields: ClientField[];
}

export interface ClientCollection {
	slug: string;
	labels: { singular: string; plural: string };
	auth: boolean;
	useAsTitle: string;
	defaultColumns: string[];
	description?: string;
	hidden: boolean;
	versioned: boolean;
	drafts: boolean;
	/** Offer Unpublish (versions.unpublish, default true). 1.8.1. */
	unpublish: boolean;
	upload: boolean;
	uploadAccept?: string;
	actions: { label: string; url: string; confirm?: string }[];
	groupsAs: 'tabs' | 'sections';
	filters: string[];
	hasPreview: boolean;
	fields: ClientField[];
}

export function labelize(name: string): string {
	return name
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/[-_]/g, ' ')
		.replace(/^./, (c) => c.toUpperCase());
}

function toClientField(f: Field): ClientField {
	const base: ClientField = {
		name: f.name,
		type: f.type,
		label: f.label ?? labelize(f.name),
		required: Boolean(f.required),
		unique: Boolean(f.unique),
		defaultValue: typeof f.defaultValue === 'function' ? undefined : f.defaultValue,
		admin: {
			description: f.admin?.description,
			placeholder: f.admin?.placeholder,
			readOnly: f.admin?.readOnly,
			hidden: f.admin?.hidden,
			group: f.admin?.group,
			position: f.admin?.position,
			preview: f.admin?.preview,
			editor: f.admin?.editor
		}
	};
	if (f.type === 'select') {
		base.options = f.options;
		base.hasMany = f.hasMany;
	}
	if (f.type === 'relationship') {
		base.relationTo = f.relationTo;
		base.hasMany = f.hasMany;
	}
	if (f.type === 'upload') {
		base.relationTo = f.relationTo;
		base.hasMany = f.hasMany;
	}
	if (f.type === 'gallery') {
		base.relationTo = f.relationTo;
		base.maxItems = f.maxItems;
	}
	if (f.type === 'link') base.linkTo = f.relationTo;
	if (f.type === 'array') base.fields = f.fields.map(toClientField);
	if (f.type === 'blocks') {
		base.blocks = f.blocks.map((b) => ({
			slug: b.slug,
			label: b.labels?.singular ?? labelize(b.slug),
			fields: b.fields.map(toClientField)
		}));
		base.minRows = f.minRows;
		base.maxRows = f.maxRows;
	}
	if (f.type === 'text' || f.type === 'textarea' || f.type === 'email') {
		base.minLength = f.minLength;
		base.maxLength = f.maxLength;
	}
	if (f.type === 'richText') {
		base.blocks = (f.blocks ?? []).map((b) => ({
			slug: b.slug,
			label: b.labels?.singular ?? labelize(b.slug),
			fields: b.fields.map(toClientField)
		}));
		base.uploads = f.uploads;
		base.relationships = f.relationships;
		base.embeds = f.embeds;
	}
	if (f.type === 'number') {
		base.min = f.min;
		base.max = f.max;
	}
	return base;
}

export function toClientCollection(col: CollectionConfig): ClientCollection {
	const useAsTitle = col.admin?.useAsTitle ?? (col.auth ? 'email' : 'id');
	const versionsCfg = typeof col.versions === 'object' ? col.versions : {};
	return {
		slug: col.slug,
		labels: col.labels ?? { singular: labelize(col.slug), plural: labelize(col.slug) },
		auth: Boolean(col.auth),
		versioned: Boolean(col.versions),
		drafts: Boolean(col.versions && (versionsCfg.drafts ?? false)),
		unpublish: Boolean(col.versions && (versionsCfg.drafts ?? false) && (versionsCfg.unpublish ?? true)),
		upload: Boolean(col.upload),
		uploadAccept:
			typeof col.upload === 'object' && col.upload.mimeTypes
				? col.upload.mimeTypes.map((m) => (m.endsWith('/') ? `${m}*` : m)).join(',')
				: undefined,
		actions: col.admin?.actions ?? [],
		groupsAs: col.admin?.groupsAs ?? 'sections',
		filters: col.admin?.filters ?? [],
		hasPreview: Boolean(col.admin?.preview),
		useAsTitle,
		defaultColumns:
			col.admin?.defaultColumns ??
			[useAsTitle, ...col.fields.slice(0, 3).map((f) => f.name)].filter(
				(v, i, a) => a.indexOf(v) === i
			),
		description: col.admin?.description,
		hidden: Boolean(col.admin?.hidden),
		fields: col.fields.map(toClientField)
	};
}

/**
 * Globals reuse the collection form machinery: synthesize a ClientCollection
 * whose slug routes back to /admin/globals/<slug>.
 */
export function toClientGlobal(g: import('$lib/core/types').GlobalConfig): ClientCollection {
	const label = g.label ?? labelize(g.slug);
	return {
		slug: `globals/${g.slug}`,
		labels: { singular: label, plural: label },
		auth: false,
		useAsTitle: 'id',
		defaultColumns: [],
		description: g.admin?.description,
		hidden: Boolean(g.admin?.hidden),
		versioned: false,
		drafts: false,
		unpublish: false,
		upload: false,
		actions: [],
		groupsAs: 'sections',
		filters: [],
		hasPreview: false,
		fields: g.fields.map(toClientField)
	};
}

/**
 * Best-effort display string for a cell value in the list view.
 *
 * A related document shows its title (title, name, label, email, filename,
 * slug, in that order), not its id. Until 1.9.0 the id won unless the caller
 * named a key, so a populated `author` column read as a uuid. Pass
 * `useAsTitleOfRelated` to pick the key yourself ('id' still gives the id).
 */
export function displayValue(value: unknown, useAsTitleOfRelated?: string): string {
	if (value === null || value === undefined || value === '') return '—';
	if (typeof value === 'boolean') return value ? 'Yes' : 'No';
	if (Array.isArray(value)) {
		if (value.length === 0) return '—';
		return clip(value.map((v) => displayValue(v, useAsTitleOfRelated)).join(', '));
	}
	if (typeof value === 'object') {
		const o = value as Record<string, unknown>;
		// A link value: { url } or { doc: { collection, id } }.
		if (o.doc && typeof o.doc === 'object' && !('id' in o)) {
			const d = o.doc as Record<string, unknown>;
			return clip(`${String(d.collection ?? '')} → ${displayValue(d.title ?? d.id)}`);
		}
		let picked: unknown = useAsTitleOfRelated ? o[useAsTitleOfRelated] : undefined;
		for (const key of ['title', 'name', 'label', 'email', 'filename', 'slug', 'url', 'id']) {
			if (picked !== undefined && picked !== null && picked !== '') break;
			picked = o[key];
		}
		// A localized title arrives as { en: '…', de: '…' }: show the first.
		if (picked && typeof picked === 'object' && !Array.isArray(picked))
			picked = Object.values(picked as Record<string, unknown>)[0];
		if (picked === undefined || picked === null || picked === '') {
			// Plain data (a json field): show it as data, never "[object]".
			try {
				return clip(JSON.stringify(value));
			} catch {
				return '[object]';
			}
		}
		return clip(String(picked));
	}
	const s = String(value);
	if (ISO_DATE.test(s)) return formatDate(s);
	return clip(s);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T/;
function clip(s: string): string {
	return s.length > 60 ? s.slice(0, 57) + '…' : s;
}

/** "4 Dec 2026, 18:27" — or the date alone when the time is midnight UTC (a date field). */
export function formatDate(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	if (/T00:00:00(\.000)?Z$/.test(iso))
		return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
	return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "just now", "5 min ago", "3 days ago"; older than a month falls back to the date. */
export function timeAgo(iso: string, now: number = Date.now()): string {
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return iso;
	const s = Math.round((now - t) / 1000);
	if (s < 0) return formatDate(iso);
	if (s < 45) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
	const d = Math.round(h / 24);
	if (d === 1) return 'yesterday';
	if (d < 31) return `${d} days ago`;
	return formatDate(iso);
}

const BUILT_IN_LABELS: Record<string, string> = {
	id: 'ID',
	_status: 'Status',
	createdAt: 'Created',
	updatedAt: 'Updated',
	email: 'Email'
};

/** The heading for a list column: the field's label, not its key (1.9.0). */
export function columnLabel(collection: Pick<ClientCollection, 'fields'>, name: string): string {
	return collection.fields.find((f) => f.name === name)?.label ?? BUILT_IN_LABELS[name] ?? labelize(name);
}

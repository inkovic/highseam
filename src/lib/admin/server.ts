/** Server-side helpers for the admin UI. */
import type { CMS } from '$lib/core/cms';
import type { CollectionConfig, Doc, Field, ReqContext } from '$lib/core/types';

export interface RelOption {
	id: string;
	title: string;
	/** Present for upload collections (image previews in the admin). */
	url?: string;
	mimeType?: string;
	filesize?: number;
	/** Conventional media metadata, surfaced for inherit-then-override. */
	alt?: string;
	caption?: string;
	credit?: string;
	tags?: string[];
	focalPoint?: import('$lib/core/media').FocalPoint;
}

/** Collect every collection slug referenced by relationship fields, recursively. */
function collectRelationTargets(fields: Field[], out: Set<string>): void {
	for (const field of fields) {
		if (field.type === 'relationship' || field.type === 'upload') out.add(field.relationTo);
		if (field.type === 'array') collectRelationTargets(field.fields, out);
		if (field.type === 'blocks')
			for (const block of field.blocks) collectRelationTargets(block.fields, out);
		if (field.type === 'richText') {
			if (field.uploads) out.add(field.uploads);
			for (const slug of field.relationships ?? []) out.add(slug);
			for (const block of field.blocks ?? []) collectRelationTargets(block.fields, out);
		}
	}
}

/**
 * Load id+title options for every collection referenced by relationship
 * fields (including inside arrays and blocks). Keyed by collection slug.
 */
export async function loadRelOptions(
	cms: CMS,
	req: ReqContext,
	col: CollectionConfig
): Promise<Record<string, RelOption[]>> {
	const targets = new Set<string>();
	collectRelationTargets(col.fields, targets);

	const out: Record<string, RelOption[]> = {};
	for (const slug of targets) {
		if (!cms.hasCollection(slug)) continue;
		const related = cms.collection(slug);
		const titleKey = related.admin?.useAsTitle ?? (related.auth ? 'email' : 'id');
		try {
			const { docs } = await cms.find(req, slug, { limit: 100, sort: titleKey }, { depth: 0 });
			out[slug] = docs.map((d: Doc) => ({
				id: d.id,
				title: String(d[titleKey] ?? d.id),
				...(typeof d.url === 'string' ? { url: d.url, mimeType: String(d.mimeType ?? '') } : {})
			}));
		} catch {
			out[slug] = [];
		}
	}
	return out;
}

export interface DashboardRecent {
	collection: string;
	collectionLabel: string;
	id: string;
	title: string;
	status: string | null;
	updatedAt: string;
}
export interface DashboardData {
	/** Documents per collection; -1 = no read access. */
	counts: Record<string, number>;
	/** Open (unpublished) drafts per drafts-enabled collection; zeros left out. */
	drafts: Record<string, number>;
	/** Most recently edited documents across content collections, newest first. */
	recent: DashboardRecent[];
	dbName: string;
}

/**
 * Everything the dashboard shows (1.9.0): counts, open drafts, and the
 * documents edited most recently, so the first screen answers "where was I?".
 * One query per collection, as the counts alone used to cost, plus one per
 * collection that has drafts.
 */
export async function loadDashboard(cms: CMS, req: ReqContext, limit = 8): Promise<DashboardData> {
	const counts: Record<string, number> = {};
	const drafts: Record<string, number> = {};
	const recent: DashboardRecent[] = [];

	for (const col of cms.collections) {
		if (col.admin?.hidden) continue;
		const titleKey = col.admin?.useAsTitle ?? (col.auth ? 'email' : 'id');
		const label = col.labels?.singular ?? col.slug;
		// Users and files are not "what I was writing".
		const content = !col.auth && !cms.uploadConfig(col);
		try {
			const res = await cms
				.find(req, col.slug, content ? { limit: 5, sort: '-updatedAt' } : { limit: 1 }, { depth: 0 })
				// A table without an updated-at column cannot sort by it: count only.
				.catch(() => cms.find(req, col.slug, { limit: 1 }, { depth: 0 }));
			counts[col.slug] = res.totalDocs;
			if (!content) continue;
			for (const d of res.docs) {
				if (typeof d.updatedAt !== 'string' || !d.updatedAt) continue;
				let title: unknown = d[titleKey];
				if (title && typeof title === 'object' && !Array.isArray(title)) title = Object.values(title)[0];
				recent.push({
					collection: col.slug,
					collectionLabel: label,
					id: String(d.id),
					title: title === null || title === undefined || title === '' ? String(d.id) : String(title),
					status: typeof d._status === 'string' ? d._status : null,
					updatedAt: d.updatedAt
				});
			}
		} catch {
			counts[col.slug] = -1; // no read access
			continue;
		}
		const v = col.versions;
		if (v && typeof v === 'object' && v.drafts) {
			try {
				const open = await cms.find(req, col.slug, { limit: 1, openDrafts: true }, { depth: 0 });
				if (open.totalDocs > 0) drafts[col.slug] = open.totalDocs;
			} catch {
				/* not readable: no draft count */
			}
		}
	}

	recent.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
	return { counts, drafts, recent: recent.slice(0, limit), dbName: cms.db.name };
}

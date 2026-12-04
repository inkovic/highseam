/**
 * Reference walking: every place a stored document points at another one.
 *
 * Usage scans ("used in N places", the media picker's unused filter) read
 * references through this, so a reference counts wherever the config lets
 * one live: a top-level field, a row of an array, a block in a layout, a
 * block node inside rich text, any depth. Before 1.9.0 the scans read
 * top-level fields only, so an image used inside a block showed as unused.
 */
import type { BlockConfig, Field } from './types';

export interface FoundRef {
	/** Collection the reference points at. */
	relationTo: string;
	id: string;
	/** Top-level field the reference sits under. */
	field: string;
}

type Row = Record<string, unknown>;

function isRow(v: unknown): v is Row {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function list(v: unknown): unknown[] {
	return Array.isArray(v) ? v : [v];
}
function idOf(v: unknown): string | null {
	if (typeof v === 'string') return v || null;
	// A populated relation (depth >= 1) or a gallery item: { id }.
	if (isRow(v) && typeof v.id === 'string' && v.id) return v.id;
	return null;
}

function walkFields(fields: Field[], data: Row, top: string | null, out: FoundRef[], locales: string[]) {
	for (const field of fields) {
		if (!(field.name in data)) continue;
		let value = data[field.name];
		const under = top ?? field.name;
		// A localized top-level field is stored as { <locale>: value }.
		if (
			top === null &&
			field.localized &&
			locales.length > 0 &&
			isRow(value) &&
			Object.keys(value).length > 0 &&
			Object.keys(value).every((k) => locales.includes(k))
		) {
			for (const v of Object.values(value)) walkValue(field, v, under, out, locales);
			continue;
		}
		walkValue(field, value, under, out, locales);
	}
}

function walkValue(field: Field, value: unknown, top: string, out: FoundRef[], locales: string[]) {
	if (value === null || value === undefined || value === '') return;
	switch (field.type) {
		case 'relationship':
		case 'upload':
		case 'gallery':
			for (const entry of list(value)) {
				const id = idOf(entry);
				if (id) out.push({ relationTo: field.relationTo, id, field: top });
			}
			return;
		case 'link': {
			const doc = isRow(value) ? value.doc : null;
			if (isRow(doc) && typeof doc.collection === 'string' && typeof doc.id === 'string' && doc.id)
				out.push({ relationTo: doc.collection, id: doc.id, field: top });
			return;
		}
		case 'array':
			for (const row of list(value)) if (isRow(row)) walkFields(field.fields, row, top, out, locales);
			return;
		case 'blocks':
			for (const row of list(value)) {
				if (!isRow(row)) continue;
				const block = field.blocks.find((b) => b.slug === row.blockType);
				if (block) walkFields(block.fields, row, top, out, locales);
			}
			return;
		case 'richText': {
			if (!Array.isArray(value)) return;
			for (const node of value as Row[]) {
				if (!isRow(node)) continue;
				if ((node.type === 'upload' || node.type === 'relationship') && typeof node.relationTo === 'string') {
					const id = idOf(node.value);
					if (id) out.push({ relationTo: node.relationTo, id, field: top });
				} else if (node.type === 'gallery' && typeof node.relationTo === 'string') {
					for (const item of list(node.items ?? [])) {
						const id = idOf(item);
						if (id) out.push({ relationTo: node.relationTo, id, field: top });
					}
				} else if (node.type === 'block' && isRow(node.fields)) {
					const block = (field.blocks ?? []).find((b) => b.slug === node.blockType);
					if (block) walkFields(block.fields, node.fields, top, out, locales);
				}
			}
			return;
		}
	}
}

/** Every reference held by one stored document (or global). */
export function collectRefs(fields: Field[], data: Row | null | undefined, locales: string[] = []): FoundRef[] {
	const out: FoundRef[] = [];
	if (data) walkFields(fields, data, null, out, locales);
	return out;
}

/** Can these fields hold a reference to `target` at all? Lets a scan skip whole collections. */
export function canReference(fields: Field[], target: string): boolean {
	const inBlocks = (blocks: BlockConfig[] | undefined) => (blocks ?? []).some((b) => canReference(b.fields, target));
	return fields.some((f) => {
		switch (f.type) {
			case 'relationship':
			case 'upload':
			case 'gallery':
				return f.relationTo === target;
			case 'link':
				// No relationTo on a link = it may point at any collection.
				return !f.relationTo || f.relationTo.includes(target);
			case 'array':
				return canReference(f.fields, target);
			case 'blocks':
				return inBlocks(f.blocks);
			case 'richText':
				return f.uploads === target || (f.relationships ?? []).includes(target) || inBlocks(f.blocks);
			default:
				return false;
		}
	});
}

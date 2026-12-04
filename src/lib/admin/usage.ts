/**
 * "Where is this used?" for the admin (1.9.0).
 *
 * Editing or deleting a shared document (a category, an author, an image)
 * changes every page that points at it. These helpers ask the server for
 * that list at the moment it matters.
 */
export interface Usage {
	collection: string;
	id: string;
	field: string;
	title: string;
}

/** The references to a document, or null when the list could not be loaded. */
export async function fetchUsage(collection: string, id: string): Promise<Usage[] | null> {
	try {
		const res = await fetch(`/api/${collection}/${encodeURIComponent(id)}/usage`);
		if (!res.ok) return null;
		const body = (await res.json()) as { usage?: Usage[] };
		return Array.isArray(body.usage) ? body.usage : null;
	} catch {
		return null;
	}
}

/**
 * The delete confirmation, with the blast radius in it: "Used in 3 places:
 * …". Falls back to the plain question when the usage list is unavailable
 * (an app whose stubs predate the usage route).
 */
export async function confirmDelete(collection: string, id: string, noun: string): Promise<boolean> {
	const usage = await fetchUsage(collection, id);
	if (!usage || usage.length === 0) return confirm(`Delete this ${noun}? This cannot be undone.`);
	const names = usage.slice(0, 5).map((u) => `  • ${u.title} (${u.collection})`);
	const more = usage.length > 5 ? `\n  … and ${usage.length - 5} more` : '';
	return confirm(
		`This ${noun} is used in ${usage.length} place${usage.length === 1 ? '' : 's'}:\n` +
			`${names.join('\n')}${more}\n\n` +
			`Deleting it leaves those references empty. Delete anyway? This cannot be undone.`
	);
}

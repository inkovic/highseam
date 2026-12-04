import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { handleREST } from '$lib/server/rest';
import { APIError } from '$lib/core/types';

/**
 * GET /api/:collection/:id/usage — every document (and global) that
 * references this one: [{ collection, id, field, title }]. Admin surface:
 * needs a signed-in user who can read the document. It scans the collections
 * that can hold such a reference, so the admin asks for it on demand rather
 * than on every page load.
 */
export const GET: RequestHandler = ({ locals, params }) =>
	handleREST(async () => {
		if (!locals.user) throw new APIError('Unauthorized', 401);
		await locals.cms.findByID({ user: locals.user }, params.collection, params.id, { depth: 0 });
		const usage = await locals.cms.findUsage(params.collection, params.id);
		return json({ usage, totalDocs: usage.length });
	});

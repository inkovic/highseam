import type { RequestHandler } from './$types';
import { serveMedia } from '$lib/server/media';

/**
 * GET /media/:key — serve a stored upload (dev: .data/uploads, prod: R2).
 * Range requests are answered (1.9.0), so audio and video can seek.
 */
export const GET: RequestHandler = ({ locals, params, request }) =>
	serveMedia(locals.cms.storage, params.key, request);

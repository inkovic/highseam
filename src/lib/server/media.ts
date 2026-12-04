/**
 * Serving stored uploads (1.9.0).
 *
 *   // src/routes/media/[...key]/+server.ts
 *   export const GET = ({ locals, params, request }) =>
 *     serveMedia(locals.cms.storage, params.key, request);
 *
 * Answers Range requests (206 + Content-Range), which is what lets an audio
 * or video player seek (Safari in particular expects it of media). With a storage that implements `read()` (R2 and the dev filesystem do)
 * only the requested bytes are read; otherwise the range is cut from `get()`.
 *
 * No framework imports: it takes a Request and returns a Response.
 */
import type { FileRange, FileStorage, StoredRead } from '$lib/core/types';

const IMMUTABLE = 'public, max-age=31536000, immutable';

/**
 * Parse a Range header. Returns null for "no usable range" (absent, not
 * bytes, several ranges, malformed): the whole file is the right answer then.
 */
export function parseRange(header: string | null): FileRange | null {
	if (!header) return null;
	const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!m) return null;
	const [, start, end] = m;
	if (start === '' && end === '') return null;
	if (start === '') {
		const suffix = Number(end);
		return suffix > 0 ? { suffix } : null;
	}
	const offset = Number(start);
	if (end === '') return { offset };
	const last = Number(end);
	if (last < offset) return null;
	return { offset, length: last - offset + 1 };
}

async function readFrom(storage: FileStorage, key: string, range: FileRange | null): Promise<StoredRead | null> {
	if (storage.read) return storage.read(key, range ?? undefined);
	// A storage without read(): cut the range out of the whole file.
	const file = await storage.get(key);
	if (!file) return null;
	const size = file.bytes.byteLength;
	let offset = 0;
	let length = size;
	if (range?.suffix !== undefined) {
		length = Math.min(range.suffix, size);
		offset = size - length;
	} else if (range) {
		offset = Math.min(range.offset ?? 0, size);
		length = Math.min(range.length ?? size - offset, size - offset);
	}
	const body = offset === 0 && length === size ? file.bytes : file.bytes.subarray(offset, offset + length);
	return { body, contentType: file.contentType, size, offset, length };
}

export async function serveMedia(
	storage: FileStorage | undefined,
	key: string,
	request: Request
): Promise<Response> {
	if (!storage) return new Response('No file storage configured', { status: 404 });
	if (!key || key.includes('..')) return new Response('File not found', { status: 404 });

	const range = parseRange(request.headers.get('range'));
	const file = await readFrom(storage, key, range);
	if (!file) return new Response('File not found', { status: 404 });

	const headers: Record<string, string> = {
		'content-type': file.contentType,
		'accept-ranges': 'bytes',
		'cache-control': IMMUTABLE
	};

	if (range) {
		// Asked for bytes the file does not have.
		if (file.length === 0 && file.size > 0) {
			return new Response(null, {
				status: 416,
				headers: { 'content-range': `bytes */${file.size}`, 'accept-ranges': 'bytes' }
			});
		}
		if (file.length < file.size) {
			headers['content-range'] = `bytes ${file.offset}-${file.offset + file.length - 1}/${file.size}`;
			headers['content-length'] = String(file.length);
			return new Response(file.body as BodyInit, { status: 206, headers });
		}
	}
	headers['content-length'] = String(file.size);
	return new Response(file.body as BodyInit, { status: 200, headers });
}

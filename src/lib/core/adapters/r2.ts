/** Cloudflare R2 file storage. */
import type { R2Bucket } from '@cloudflare/workers-types';
import type { FileRange, FileStorage, StoredFile, StoredRead } from '../types';

export class R2Storage implements FileStorage {
	readonly name = 'r2';

	constructor(private bucket: R2Bucket) {}

	async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
		await this.bucket.put(key, bytes as unknown as ArrayBuffer, {
			httpMetadata: { contentType }
		});
	}

	async get(key: string): Promise<StoredFile | null> {
		const obj = await this.bucket.get(key);
		if (!obj) return null;
		return {
			bytes: new Uint8Array(await obj.arrayBuffer()),
			contentType: obj.httpMetadata?.contentType ?? 'application/octet-stream'
		};
	}

	/** Stream the object (or a byte range of it) straight from R2. */
	async read(key: string, range?: FileRange): Promise<StoredRead | null> {
		const wanted =
			range?.suffix !== undefined
				? { suffix: range.suffix }
				: range?.offset !== undefined || range?.length !== undefined
					? { offset: range.offset ?? 0, ...(range.length !== undefined ? { length: range.length } : {}) }
					: undefined;
		let obj;
		try {
			obj = await this.bucket.get(key, wanted ? { range: wanted } : undefined);
		} catch {
			// R2 rejects a range that starts past the end; report the size so the
			// caller can answer 416.
			const head = await this.bucket.head(key);
			if (!head) return null;
			return {
				body: new Uint8Array(0),
				contentType: head.httpMetadata?.contentType ?? 'application/octet-stream',
				size: head.size,
				offset: head.size,
				length: 0
			};
		}
		if (!obj) return null;
		const r = obj.range as { offset?: number; length?: number; suffix?: number } | undefined;
		const offset = r?.suffix !== undefined ? Math.max(0, obj.size - r.suffix) : (r?.offset ?? 0);
		const length = r?.suffix !== undefined ? Math.min(r.suffix, obj.size) : (r?.length ?? obj.size - offset);
		return {
			body: obj.body as unknown as ReadableStream<Uint8Array>,
			contentType: obj.httpMetadata?.contentType ?? 'application/octet-stream',
			size: obj.size,
			offset,
			length
		};
	}

	async delete(key: string): Promise<void> {
		await this.bucket.delete(key);
	}
}

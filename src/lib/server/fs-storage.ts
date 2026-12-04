/** Filesystem storage for dev: files under .data/uploads/<key>. */
import type { FileRange, FileStorage, StoredFile, StoredRead } from '$lib/core/types';

export class FsStorage implements FileStorage {
	readonly name = 'fs';

	constructor(private base = '.data/uploads') {}

	async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
		const fs = await import('node:fs/promises');
		const path = `${this.base}/${key}`;
		await fs.mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true });
		await fs.writeFile(path, bytes);
		await fs.writeFile(`${path}.meta`, contentType);
	}

	async get(key: string): Promise<StoredFile | null> {
		if (key.includes('..')) return null;
		try {
			const fs = await import('node:fs/promises');
			const bytes = new Uint8Array(await fs.readFile(`${this.base}/${key}`));
			return { bytes, contentType: await this.typeOf(key) };
		} catch {
			return null;
		}
	}

	/** Read a byte range without loading the rest of the file. */
	async read(key: string, range?: FileRange): Promise<StoredRead | null> {
		if (key.includes('..')) return null;
		const fs = await import('node:fs/promises');
		let handle;
		try {
			handle = await fs.open(`${this.base}/${key}`, 'r');
		} catch {
			return null;
		}
		try {
			const { size } = await handle.stat();
			let offset = 0;
			let length = size;
			if (range?.suffix !== undefined) {
				length = Math.min(range.suffix, size);
				offset = size - length;
			} else if (range?.offset !== undefined || range?.length !== undefined) {
				offset = Math.min(range.offset ?? 0, size);
				length = Math.min(range.length ?? size - offset, size - offset);
			}
			const body = new Uint8Array(length);
			if (length > 0) await handle.read(body, 0, length, offset);
			return { body, contentType: await this.typeOf(key), size, offset, length };
		} finally {
			await handle.close();
		}
	}

	async delete(key: string): Promise<void> {
		if (key.includes('..')) return;
		const fs = await import('node:fs/promises');
		await fs.rm(`${this.base}/${key}`, { force: true });
		await fs.rm(`${this.base}/${key}.meta`, { force: true });
	}

	private async typeOf(key: string): Promise<string> {
		const fs = await import('node:fs/promises');
		return fs.readFile(`${this.base}/${key}.meta`, 'utf-8').catch(() => 'application/octet-stream');
	}
}

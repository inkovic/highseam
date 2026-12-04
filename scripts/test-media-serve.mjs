/**
 * /media Range requests (1.9.0).
 *   npx -y tsx scripts/test-media-serve.mjs
 *
 * The scenario: a podcast episode in an <audio> element. The player asks for
 * byte ranges to seek; the route used to ignore the header and send the whole
 * file with 200, so seeking restarted the download (and Safari would not play).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRange, serveMedia } from '../src/lib/server/media.ts';
import { FsStorage } from '../src/lib/server/fs-storage.ts';

let pass = 0,
	fail = 0;
function check(name, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
	if (!ok) console.log(`      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
	ok ? pass++ : fail++;
}

const BYTES = new Uint8Array(1000).map((_, i) => i % 251);
const text = (u8) => Array.from(u8).join(',');
const slice = (a, b) => text(BYTES.subarray(a, b));

/** A storage with only get(): what a custom adapter written before 1.9.0 looks like. */
const legacy = {
	name: 'legacy',
	reads: 0,
	async put() {},
	async delete() {},
	async get(key) {
		this.reads++;
		return key === 'a/ep.mp3' ? { bytes: BYTES, contentType: 'audio/mpeg' } : null;
	}
};
const dir = mkdtempSync(join(tmpdir(), 'hs-media-'));
const fsStore = new FsStorage(dir);
await fsStore.put('a/ep.mp3', BYTES, 'audio/mpeg');

async function ask(storage, key, range) {
	const res = await serveMedia(storage, key, new Request('http://x/media/' + key, range ? { headers: { range } } : {}));
	const body = new Uint8Array(await res.arrayBuffer());
	return {
		status: res.status,
		type: res.headers.get('content-type'),
		length: res.headers.get('content-length'),
		range: res.headers.get('content-range'),
		accepts: res.headers.get('accept-ranges'),
		body: text(body)
	};
}

console.log('\nparseRange');
check('bytes=0-99', parseRange('bytes=0-99'), { offset: 0, length: 100 });
check('bytes=500-', parseRange('bytes=500-'), { offset: 500 });
check('bytes=-200', parseRange('bytes=-200'), { suffix: 200 });
check('no header', parseRange(null), null);
check('several ranges: serve the whole file', parseRange('bytes=0-1,5-9'), null);
check('end before start', parseRange('bytes=9-2'), null);
check('other unit', parseRange('items=0-5'), null);

for (const [label, storage] of [
	['storage with read() (dev filesystem)', fsStore],
	['storage with only get()', legacy]
]) {
	console.log(`\n${label}`);
	const whole = await ask(storage, 'a/ep.mp3');
	check('no Range: 200, whole file', [whole.status, whole.length, whole.range, whole.accepts], [200, '1000', null, 'bytes']);
	check('whole body intact', whole.body === slice(0, 1000), true);
	check('content type kept', whole.type, 'audio/mpeg');

	const first = await ask(storage, 'a/ep.mp3', 'bytes=0-99');
	check('bytes=0-99: 206 + Content-Range', [first.status, first.length, first.range], [206, '100', 'bytes 0-99/1000']);
	check('the right bytes', first.body === slice(0, 100), true);

	const seek = await ask(storage, 'a/ep.mp3', 'bytes=600-');
	check('open-ended seek', [seek.status, seek.length, seek.range], [206, '400', 'bytes 600-999/1000']);
	check('the right bytes', seek.body === slice(600, 1000), true);

	const tail = await ask(storage, 'a/ep.mp3', 'bytes=-50');
	check('suffix range', [tail.status, tail.length, tail.range], [206, '50', 'bytes 950-999/1000']);
	check('the right bytes', tail.body === slice(950, 1000), true);

	const long = await ask(storage, 'a/ep.mp3', 'bytes=900-5000');
	check('end past the file is clamped', [long.status, long.length, long.range], [206, '100', 'bytes 900-999/1000']);

	const all = await ask(storage, 'a/ep.mp3', 'bytes=0-');
	check('bytes=0- is the whole file: 200', [all.status, all.length, all.range], [200, '1000', null]);

	const past = await ask(storage, 'a/ep.mp3', 'bytes=1000-');
	check('start past the end: 416', [past.status, past.range], [416, 'bytes */1000']);

	check('missing file: 404', (await ask(storage, 'a/nope.mp3')).status, 404);
	check('path traversal: 404', (await ask(storage, '../secret')).status, 404);
}

console.log('\nno storage');
check('404', (await serveMedia(undefined, 'a', new Request('http://x/media/a'))).status, 404);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

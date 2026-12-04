/**
 * SvelteKit-side wiring. This is the ONLY layer that knows about the runtime:
 * - Cloudflare Workers (D1/R2 bindings)  -> D1Adapter + R2Storage
 * - Node dev server                      -> MemoryAdapter (.data/db.json) + fs storage (.data/uploads)
 */
// esm-env, not $app/environment: SvelteKit 3 renamed that module ($app/env),
// and this file has to load under both 2 and 3.
import { DEV as dev } from 'esm-env';
import { env } from '$env/dynamic/private';
import { CMS } from '$lib/core/cms';
import { D1Adapter } from '$lib/core/adapters/d1';
import { MemoryAdapter } from '$lib/core/adapters/memory';
import { R2Storage } from '$lib/core/adapters/r2';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { CMSConfig, DatabaseAdapter, Doc } from '$lib/core/types';
import { FsStorage } from './fs-storage';

let nodeCms: CMS | null = null;
let warnedNoSecret = false;

function nodeFileAdapter(): DatabaseAdapter {
	return new MemoryAdapter({
		async load() {
			try {
				const fs = await import('node:fs/promises');
				const raw = await fs.readFile('.data/db.json', 'utf-8');
				return JSON.parse(raw);
			} catch {
				return null;
			}
		},
		async save(store) {
			const fs = await import('node:fs/promises');
			await fs.mkdir('.data', { recursive: true });
			await fs.writeFile('.data/db.json', JSON.stringify(store, null, 2));
		}
	});
}

/**
 * The Cloudflare bindings highseam reads. Loosely typed on purpose, so the
 * `env` exported by `cloudflare:workers` (typed by `wrangler types`) fits.
 */
export interface CMSBindings {
	DB?: unknown;
	BUCKET?: unknown;
	CMS_SECRET?: unknown;
}

/** True inside the Workers runtime (workerd), false on Node. */
function onWorkers(): boolean {
	return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

export function getCMS(cmsConfig: CMSConfig, platform?: App.Platform, bindings?: CMSBindings): CMS {
	// Where the bindings come from depends on the adapter: adapter-cloudflare
	// up to 7 puts them on `platform.env`; from 8 (SvelteKit 3) there is no
	// `platform`, and the app passes `env` from `cloudflare:workers`.
	const found = (platform?.env ?? bindings ?? {}) as CMSBindings;
	const secret =
		(typeof found.CMS_SECRET === 'string' ? found.CMS_SECRET : undefined) ?? env.CMS_SECRET ?? cmsConfig.secret;

	// With no secret the CMS signs with a built-in development value that is
	// in this package's source. Fine on a laptop; in production it means
	// anyone can mint a session. Say so, once per process (1.9.2). It does not
	// throw: a site that has run this way would go down on upgrade.
	if (!secret && !dev && !warnedNoSecret) {
		warnedNoSecret = true;
		console.error(
			'[highseam] CMS_SECRET is not set. Logins and preview links are being signed with the ' +
				'built-in development secret, which is public, so anyone can forge a session. ' +
				'Set CMS_SECRET to a long random value (Workers: `wrangler secret put CMS_SECRET`).'
		);
	}

	// Production on Cloudflare: a fresh, stateless CMS over the D1 binding.
	if (found.DB) {
		const storage = found.BUCKET ? new R2Storage(found.BUCKET as R2Bucket) : undefined;
		return new CMS({ ...cmsConfig, secret }, new D1Adapter(found.DB as D1Database), storage);
	}

	// On Workers with no database there is nothing to fall back to: the
	// in-memory store below would accept writes and lose them with the
	// isolate. Refuse, and say what to check (1.9.1).
	if (onWorkers() && !dev) {
		throw new Error(
			'[highseam] No D1 binding found. Bind a D1 database as `DB` in your wrangler config. ' +
				'With @sveltejs/adapter-cloudflare 8+ (SvelteKit 3) bindings are no longer on `event.platform`: ' +
				"pass them in src/hooks.server.ts — import { env } from 'cloudflare:workers'; " +
				'export const handle = createCMSHandle(cmsConfig, { env });'
		);
	}

	// Dev / Node: a singleton over the JSON-file store.
	if (!nodeCms) {
		if (!dev) {
			console.warn(
				'[highseam] No D1 binding found in production — falling back to ephemeral in-memory storage.'
			);
		}
		nodeCms = new CMS({ ...cmsConfig, secret }, nodeFileAdapter(), new FsStorage());
	}
	return nodeCms;
}

export const TOKEN_COOKIE = 'hs_token';

export async function getUserFromCookies(
	cms: CMS,
	cookies: { get(name: string): string | undefined }
): Promise<Doc | null> {
	return cms.authenticate(cookies.get(TOKEN_COOKIE));
}

/**
 * Drop-in SvelteKit handle: attaches `locals.cms` and `locals.user`
 * (API-key header first, then session cookie).
 *
 *   // src/hooks.server.ts
 *   import { createCMSHandle } from 'highseam/server';
 *   import cmsConfig from './cms.config';
 *   export const handle = createCMSHandle(cmsConfig);
 *
 * On Cloudflare with @sveltejs/adapter-cloudflare 8+ (SvelteKit 3), where the
 * bindings are no longer on `event.platform`, pass them:
 *
 *   import { env } from 'cloudflare:workers';
 *   export const handle = createCMSHandle(cmsConfig, { env });
 */
export function createCMSHandle(cmsConfig: CMSConfig, options: { env?: CMSBindings } = {}) {
	return async ({
		event,
		resolve
	}: {
		event: {
			locals: { cms: CMS; user: Doc | null };
			platform?: App.Platform;
			request: Request;
			cookies: { get(name: string): string | undefined };
		};
		resolve: (event: never) => Promise<Response> | Response;
	}) => {
		const cms = getCMS(cmsConfig, event.platform, options.env);
		event.locals.cms = cms;
		event.locals.user =
			(await cms.authenticateAPIKey(event.request.headers.get('authorization'))) ??
			(await getUserFromCookies(cms, event.cookies));
		return resolve(event as never);
	};
}

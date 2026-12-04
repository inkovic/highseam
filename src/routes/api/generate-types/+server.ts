import { json, text } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { generateTypes } from '$lib/core/typegen';

// import.meta.env.DEV, not $app/environment: SvelteKit 3 renamed that module.
const dev = import.meta.env.DEV;

/** GET /api/generate-types — returns the generated .ts source (dev only). */
export const GET: RequestHandler = async ({ locals }) => {
	if (!dev) return json({ message: 'Type generation is dev-only' }, { status: 403 });
	return text(generateTypes(locals.cms.config));
};

/** POST /api/generate-types — writes src/generated-types.ts (dev only). */
export const POST: RequestHandler = async ({ locals }) => {
	if (!dev) return json({ message: 'Type generation is dev-only' }, { status: 403 });
	const source = generateTypes(locals.cms.config);
	// A computed specifier: nothing to resolve when bundling for Workers, and
	// no need for @types/node in the app.
	const nodeFs = 'node:fs/promises';
	const fs = (await import(/* @vite-ignore */ nodeFs)) as {
		writeFile(path: string, data: string): Promise<void>;
	};
	await fs.writeFile('src/generated-types.ts', source);
	return json({ message: 'Wrote src/generated-types.ts', bytes: source.length });
};

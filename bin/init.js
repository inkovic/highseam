#!/usr/bin/env node
/**
 * highseam-init — scaffold highseam into an existing SvelteKit app.
 * Copies route stubs (REST + GraphQL + admin + media), hooks, a starter
 * cms.config.ts, Locals typing, and the admin theme. Never overwrites
 * existing files.
 */
import {
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const templates = join(pkgRoot, 'templates');
const pkgVersion = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf-8')).version;
const cwd = process.cwd();

/**
 * The major version of @sveltejs/adapter-cloudflare the app asks for, or 0.
 */
function adapterCloudflareMajor() {
	const appPkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf-8'));
	const range = { ...appPkg.dependencies, ...appPkg.devDependencies }['@sveltejs/adapter-cloudflare'];
	return range ? Number((String(range).match(/\d+/) ?? ['0'])[0]) : 0;
}

/**
 * @sveltejs/adapter-cloudflare 8 and later (SvelteKit 3) no longer put the
 * bindings on `event.platform`: hooks.server.ts has to hand highseam the `env`
 * from `cloudflare:workers`, or the CMS finds no database. Returns the hooks
 * file when the app is in that position and has not done it yet.
 * (1.9.1 drew this line at 9. `sv create` installs 8, which has no
 * `event.platform` either.)
 */
function cloudflareHooksGap() {
	if (adapterCloudflareMajor() < 8) return null;
	const hooksPath = ['src/hooks.server.ts', 'src/hooks.server.js'].map((f) => join(cwd, f)).find((f) => existsSync(f));
	if (!hooksPath) return null;
	return readFileSync(hooksPath, 'utf-8').includes('cloudflare:workers') ? null : hooksPath;
}

/** The app's own stylesheets that import Tailwind and do not scan highseam's components yet. */
function appTailwindSheets() {
	const found = [];
	const walk = (dir) => {
		if (!existsSync(dir)) return;
		for (const entry of readdirSync(dir)) {
			if (entry === 'node_modules' || entry.startsWith('.')) continue;
			const full = join(dir, entry);
			if (statSync(full).isDirectory()) walk(full);
			else if (entry.endsWith('.css') && entry !== 'highseam.css') {
				const css = readFileSync(full, 'utf-8');
				if (/@import\s+['"]tailwindcss['"]/.test(css) && !css.includes('highseam/dist')) found.push(full);
			}
		}
	};
	walk(join(cwd, 'src'));
	return found;
}

if (!existsSync(join(cwd, 'svelte.config.js')) && !existsSync(join(cwd, 'vite.config.ts'))) {
	console.error('✗ Run this inside a SvelteKit project (no svelte.config.js / vite.config.ts found).');
	process.exit(1);
}

// ---------------------------------------------------------------------------
// --check-stubs: detect stub drift. Route stubs are consumer-owned copies of
// framework surface, so a release that changes a stub silently half-disables
// itself on existing installs — the deploy succeeds, svelte-check passes, the
// feature just isn't wired. This reports, per stub, the template lines your
// copy is MISSING. Your own additions/customisations are never reported —
// they're legitimate. Exits non-zero on drift so it can gate a deploy.
// ---------------------------------------------------------------------------
if (process.argv.includes('--check-stubs')) {
	// Starter files (cms.config.ts, highseam.css, app.d.ts, .dev.vars.example)
	// are yours to diverge from and are not checked. Stubs are.
	const stubs = [];
	const collectStubs = (dir, rel) => {
		for (const entry of readdirSync(dir)) {
			const full = join(dir, entry);
			if (statSync(full).isDirectory()) collectStubs(full, `${rel}/${entry}`);
			else stubs.push([full, `src${rel}/${entry}`]);
		}
	};
	collectStubs(join(templates, 'routes'), '/routes');
	stubs.push([join(templates, 'hooks.server.ts'), 'src/hooks.server.ts']);

	const normalize = (s) => s.trim().replace(/\s+/g, ' ');
	// Lines too generic to mean anything on their own.
	const NOISE = /^([{}()[\];,]|<\/?[a-z]+>?|\/\/.*|\/?\*.*|<!--.*|-->|import type .*\$types.*)$|^.{0,3}$/i;

	let driftFiles = 0;
	let missingFiles = 0;
	for (const [tplPath, relDest] of stubs) {
		const destPath = join(cwd, relDest);
		if (!existsSync(destPath)) {
			console.log(`\n  ✗ ${relDest} — stub missing entirely (added in a later release?)`);
			missingFiles++;
			continue;
		}
		const tpl = readFileSync(tplPath, 'utf-8').split('\n');
		// Passing the Cloudflare bindings (adapter-cloudflare 8+) is the documented
		// variant of the hooks stub, not drift from it.
		const consumerRaw = readFileSync(destPath, 'utf-8').replace(
			'createCMSHandle(cmsConfig, { env })',
			'createCMSHandle(cmsConfig)'
		);
		const consumerLines = new Set(consumerRaw.split('\n').map(normalize));
		const consumerBlob = normalize(consumerRaw);

		const missing = [];
		for (let i = 0; i < tpl.length; i++) {
			const n = normalize(tpl[i]);
			if (!n || NOISE.test(n)) continue;
			// Line-set match, then whole-file substring match so reformatting
			// (wrapping, indentation) doesn't false-positive.
			if (consumerLines.has(n) || consumerBlob.includes(n)) continue;
			missing.push([i + 1, tpl[i].trim()]);
		}
		if (missing.length) {
			driftFiles++;
			console.log(`\n  ~ ${relDest} — missing ${missing.length} line(s) from the ${pkgVersion} template:`);
			for (const [ln, text] of missing.slice(0, 20)) console.log(`      L${ln}  ${text}`);
			if (missing.length > 20) console.log(`      … ${missing.length - 20} more`);
		}
	}

	// Not a stub, but the same kind of silent half-break (1.9.1).
	const unscanned = appTailwindSheets();
	for (const cssPath of unscanned) {
		console.log(
			`\n  ~ ${cssPath.replace(cwd + '/', '')} imports tailwindcss but does not scan highseam's admin components.` +
				`\n      Its base classes can override responsive ones in the admin. Add, after the import:` +
				`\n      @source "${relative(dirname(cssPath), join(cwd, 'node_modules/highseam/dist')).split('\\').join('/')}";`
		);
	}

	const hooksGap = cloudflareHooksGap();
	if (hooksGap) {
		console.log(
			`\n  ✗ ${hooksGap.replace(cwd + '/', '')} does not pass the Cloudflare bindings.` +
				`\n      @sveltejs/adapter-cloudflare 8+ has no event.platform, so highseam finds no D1 database:` +
				`\n      import { env } from 'cloudflare:workers';` +
				`\n      export const handle = createCMSHandle(cmsConfig, { env });`
		);
	}

	if (driftFiles || missingFiles) {
		console.log(`
Drift in ${driftFiles + missingFiles} of ${stubs.length} stub(s). "Missing" means the installed
templates have these lines and your copy doesn't — usually a release changed
the stub after you scaffolded. Review against node_modules/highseam/templates/
and port what applies; if a line is absent because you customised it away,
that's legitimate — don't blind-copy. Stub changes are listed per release in
the CHANGELOG under "Stub changes".
`);
		process.exit(1);
	}
	console.log(`\n  ✓ All ${stubs.length} stubs contain their ${pkgVersion} template lines. No drift.\n`);
	process.exit(unscanned.length || hooksGap ? 1 : 0);
}

// ---------------------------------------------------------------------------
// --migrate: rewrite an app that was using the old package name.
// Purely textual — nothing in your database or storage is affected by the
// rename, so this is the whole migration.
// ---------------------------------------------------------------------------
if (process.argv.includes('--migrate')) {
	const dry = process.argv.includes('--dry-run');
	const REPLACEMENTS = [
		[/(['"`])svelte-payload(\/|['"`])/g, '$1highseam$2'],
		[/svelte-payload\.css/g, 'highseam.css'],
		[/node_modules\/svelte-payload/g, 'node_modules/highseam'],
		[/--sp-canvas/g, '--hs-canvas'],
		[/data-sp-theme/g, 'data-hs-theme'],
		[/svelte-payload-init/g, 'highseam-init']
	];
	const EXT = /\.(svelte|ts|js|css|json|md)$/;
	const touched = [];

	const walk = (dir) => {
		for (const entry of readdirSync(dir)) {
			if (entry === 'node_modules' || entry === '.git' || entry === '.svelte-kit') continue;
			const full = join(dir, entry);
			if (statSync(full).isDirectory()) {
				walk(full);
				continue;
			}
			if (!EXT.test(entry)) continue;
			const before = readFileSync(full, 'utf-8');
			let after = before;
			for (const [re, to] of REPLACEMENTS) after = after.replace(re, to);
			if (after !== before) {
				if (!dry) writeFileSync(full, after);
				touched.push(full.replace(cwd + '/', ''));
			}
		}
	};
	walk(join(cwd, 'src'));

	// The stylesheet itself gets a new name.
	const oldCss = join(cwd, 'src/svelte-payload.css');
	const newCss = join(cwd, 'src/highseam.css');
	if (existsSync(oldCss) && !existsSync(newCss)) {
		if (!dry) {
			cpSync(oldCss, newCss);
			rmSync(oldCss);
		}
		touched.push('src/svelte-payload.css → src/highseam.css');
	}

	console.log(`\n${dry ? '[dry run] would update' : 'Updated'} ${touched.length} file(s):`);
	for (const f of touched) console.log(`    ${f}`);
	console.log(`
Remaining steps (not automatable):
  1. npm uninstall svelte-payload && npm i highseam
  2. Everyone gets logged out once — the session cookie changed name.
  3. Nothing in your database or R2 changes. Collections, documents,
     versions, globals and file keys are all keyed by YOUR slugs.
`);
	process.exit(0);
}

const created = [];
const skipped = [];

function copyFile(src, dest) {
	if (existsSync(dest)) {
		skipped.push(dest.replace(cwd + '/', ''));
		return;
	}
	mkdirSync(dirname(dest), { recursive: true });
	cpSync(src, dest);
	created.push(dest.replace(cwd + '/', ''));
}

function copyTree(srcDir, destDir) {
	for (const entry of readdirSync(srcDir)) {
		const src = join(srcDir, entry);
		const dest = join(destDir, entry);
		if (statSync(src).isDirectory()) copyTree(src, dest);
		else copyFile(src, dest);
	}
}

// Routes
copyTree(join(templates, 'routes'), join(cwd, 'src/routes'));

// Config + hooks
copyFile(join(templates, 'cms.config.ts'), join(cwd, 'src/cms.config.ts'));
copyFile(join(templates, 'hooks.server.ts'), join(cwd, 'src/hooks.server.ts'));

// Theme
copyFile(join(templates, 'highseam.css'), join(cwd, 'src/highseam.css'));

// app.d.ts: replace only if it's still the untouched skeleton default.
const appDts = join(cwd, 'src/app.d.ts');
if (!existsSync(appDts) || readFileSync(appDts, 'utf-8').includes('// interface Locals {}')) {
	mkdirSync(dirname(appDts), { recursive: true });
	writeFileSync(appDts, readFileSync(join(templates, 'app.d.ts')));
	created.push('src/app.d.ts');
} else {
	skipped.push('src/app.d.ts (add Locals.cms / Locals.user yourself — see templates/app.d.ts)');
}

// ---------------------------------------------------------------------------
// Wiring: init must leave a RUNNING app, or say exactly why not. The admin
// theme needs Tailwind v4; a missing plugin 500s the whole site on first
// `dev`, which is the worst possible first impression.
// ---------------------------------------------------------------------------

const updated = [];
const manual = [];

// 1. vite.config: add the Tailwind plugin when the file is recognizable.
const viteConfigPath = ['vite.config.ts', 'vite.config.js']
	.map((f) => join(cwd, f))
	.find((f) => existsSync(f));
if (viteConfigPath) {
	const vite = readFileSync(viteConfigPath, 'utf-8');
	if (!vite.includes('@tailwindcss/vite')) {
		if (vite.includes('sveltekit') && vite.includes('plugins: [')) {
			const patched = vite
				.replace(/(import\s.+from\s+['"]@sveltejs\/kit\/vite['"];?)/, "$1\nimport tailwindcss from '@tailwindcss/vite';")
				.replace('plugins: [', 'plugins: [tailwindcss(), ');
			writeFileSync(viteConfigPath, patched);
			updated.push(viteConfigPath.replace(cwd + '/', '') + ' (added @tailwindcss/vite plugin)');
		} else {
			manual.push(`add the Tailwind plugin to ${viteConfigPath.replace(cwd + '/', '')}:\n       import tailwindcss from '@tailwindcss/vite';\n       plugins: [tailwindcss(), sveltekit()]`);
		}
	}
}

// 2. Root layout: import the theme once.
const layoutPath = join(cwd, 'src/routes/+layout.svelte');
if (existsSync(layoutPath)) {
	const layout = readFileSync(layoutPath, 'utf-8');
	if (!layout.includes('highseam.css')) {
		if (layout.includes('<script')) {
			writeFileSync(layoutPath, layout.replace(/(<script[^>]*>)/, "$1\n\timport '../highseam.css';"));
			updated.push('src/routes/+layout.svelte (imported highseam.css)');
		} else {
			writeFileSync(layoutPath, `<script>\n\timport '../highseam.css';\n</script>\n\n` + layout);
			updated.push('src/routes/+layout.svelte (imported highseam.css)');
		}
	}
} else {
	writeFileSync(
		layoutPath,
		`<script lang="ts">\n\timport '../highseam.css';\n\tlet { children } = $props();\n</script>\n\n{@render children()}\n`
	);
	created.push('src/routes/+layout.svelte');
}

// 2b. An app that already has a Tailwind stylesheet (sv create --add
// tailwindcss) now has two Tailwind builds, and only highseam.css scans the
// package's admin components. The sheet that loads later can then override a
// responsive class used in the package with its own base class (the app's
// `.hidden` beating highseam.css's `md:flex`). Have the app's build scan the
// package too, so each sheet is consistent on its own.
for (const cssPath of appTailwindSheets()) {
	const css = readFileSync(cssPath, 'utf-8');
	const rel = relative(dirname(cssPath), join(cwd, 'node_modules/highseam/dist')).split('\\').join('/');
	const patched = css.replace(
		/(@import\s+['"]tailwindcss['"][^;]*;)/,
		`$1\n/* highseam's admin components (see highseam.css) */\n@source "${rel}";`
	);
	if (patched !== css) {
		writeFileSync(cssPath, patched);
		updated.push(`${cssPath.replace(cwd + '/', '')} (added @source for highseam's admin components)`);
	}
}

// 2c. Cloudflare bindings under adapter-cloudflare 8+ (see cloudflareHooksGap).
const hooksGap = cloudflareHooksGap();
if (hooksGap) {
	const hooks = readFileSync(hooksGap, 'utf-8');
	const relHooks = hooksGap.replace(cwd + '/', '');
	if (hooks.includes('createCMSHandle(cmsConfig)')) {
		writeFileSync(
			hooksGap,
			`import { env } from 'cloudflare:workers';\n` +
				hooks.replace(
					'createCMSHandle(cmsConfig)',
					'createCMSHandle(cmsConfig, { env })'
				)
		);
		updated.push(`${relHooks} (passes the Cloudflare bindings: adapter-cloudflare 8+ has no event.platform)`);
		if (!existsSync(join(cwd, 'worker-configuration.d.ts'))) {
			manual.push(
				`type the bindings (hooks.server.ts imports 'cloudflare:workers'):\n` +
					`       npx wrangler types\n` +
					`       then add "worker-configuration.d.ts" to "include" in tsconfig.json`
			);
		}
	} else {
		manual.push(
			`pass the Cloudflare bindings in ${relHooks} (adapter-cloudflare 8+ has no event.platform):\n` +
				`       import { env } from 'cloudflare:workers';\n` +
				`       export const handle = createCMSHandle(cmsConfig, { env });`
		);
	}
}

// 3. .gitignore: the skeleton ignores .env* but knows nothing about wrangler
// or highseam conventions. Without these lines a consumer commits
// .dev.vars (CMS_SECRET) and .data/ (the dev store — which contains user
// PASSWORD HASHES and all content after the first dev session).
const gitignorePath = join(cwd, '.gitignore');
const ignoreEntries = ['.data', '.dev.vars*', '!.dev.vars.example'];
const existingIgnore = existsSync(gitignorePath) ? readFileSync(gitignorePath, 'utf-8') : '';
const missingIgnore = ignoreEntries.filter(
	(e) => !existingIgnore.split('\n').some((l) => l.trim() === e || l.trim() === e.replace('*', ''))
);
if (missingIgnore.length > 0) {
	writeFileSync(
		gitignorePath,
		existingIgnore.replace(/\n*$/, '\n') +
			`\n# highseam — secrets + local dev store (contains password hashes)\n` +
			missingIgnore.join('\n') +
			'\n'
	);
	updated.push(`.gitignore (added ${missingIgnore.join(', ')})`);
}

// 4. Secrets example (real .dev.vars stays gitignored).
copyFile(join(templates, '.dev.vars.example'), join(cwd, '.dev.vars.example'));

// 5. Dependencies: detect what's missing and the package manager in use.
const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf-8'));
const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
const missingDeps = ['tailwindcss', '@tailwindcss/vite'].filter((d) => !allDeps[d]);
const pm = existsSync(join(cwd, 'pnpm-lock.yaml'))
	? 'pnpm add -D'
	: existsSync(join(cwd, 'yarn.lock'))
		? 'yarn add -D'
		: existsSync(join(cwd, 'bun.lockb')) || existsSync(join(cwd, 'bun.lock'))
			? 'bun add -d'
			: 'npm i -D';

console.log('\nhighseam scaffolded.\n');
if (created.length) console.log('  created:\n' + created.map((f) => `    + ${f}`).join('\n'));
if (updated.length) console.log('  wired:\n' + updated.map((f) => `    ~ ${f}`).join('\n'));
if (skipped.length) console.log('  skipped (already exist):\n' + skipped.map((f) => `    = ${f}`).join('\n'));

const steps = [];
if (missingDeps.length) steps.push(`REQUIRED — install Tailwind v4 (the admin needs it):\n       ${pm} ${missingDeps.join(' ')}`);
for (const m of manual) steps.push(`REQUIRED — ${m}`);
steps.push('npm run dev → open /admin and create the first user (they become admin).');
steps.push('Shape your content in src/cms.config.ts — collections there get a database,\n     REST + GraphQL APIs, and admin UI automatically. Your own routes are untouched;\n     the CMS lives under /admin and /api.');

if (adapterCloudflareMajor() === 8) {
	// Seen with 8.0.4 and SvelteKit 3.4.1, in an app with no highseam in it:
	// `redirect()` from a load function or endpoint answers 500 under
	// `vite dev`. The admin redirects to its login page, so /admin shows a 500.
	steps.unshift(
		`REQUIRED for dev: move to @sveltejs/adapter-cloudflare 9. With 8 (what \`sv create\` installs),\n` +
			`     redirect() answers 500 under \`vite dev\` (seen with 8.0.4), and the admin redirects to its login page:\n` +
			`       ${pm} @sveltejs/adapter-cloudflare@9\n` +
			`     then remove "main" from your wrangler config (9 sets the Worker entry itself).`
	);
}

console.log('\nNext steps:');
steps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
console.log(`
Production (Cloudflare): bind D1 as DB, R2 as BUCKET, set CMS_SECRET.
With @sveltejs/adapter-cloudflare 8+ (SvelteKit 3), run this again after
installing the adapter: it wires the bindings into src/hooks.server.ts.
Docs: https://highseam.com · https://github.com/inkovic/highseam
`);

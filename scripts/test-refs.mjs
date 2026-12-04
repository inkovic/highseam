/**
 * Usage scans find a reference wherever the config lets one live (1.9.0).
 *   npx -y tsx scripts/test-refs.mjs
 *
 * The scenario: an image is used only inside a layout block. The media page
 * said "Used in 0 places" and the picker's unused filter offered it for
 * deletion, because the scans read top-level fields only.
 */
import { CMS, globalsSlug } from '../src/lib/core/cms.ts';
import { MemoryAdapter } from '../src/lib/core/adapters/memory.ts';

let pass = 0,
	fail = 0;
function check(name, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
	if (!ok) console.log(`      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
	ok ? pass++ : fail++;
}

const config = {
	secret: 'test',
	localization: { locales: ['en', 'de'], defaultLocale: 'en' },
	collections: [
		{ slug: 'media', fields: [{ name: 'alt', type: 'text' }] },
		{ slug: 'authors', admin: { useAsTitle: 'name' }, fields: [{ name: 'name', type: 'text' }] },
		{
			slug: 'pages',
			admin: { useAsTitle: 'title' },
			fields: [
				{ name: 'title', type: 'text', localized: true },
				{ name: 'cover', type: 'upload', relationTo: 'media', localized: true },
				{ name: 'author', type: 'relationship', relationTo: 'authors' },
				{ name: 'related', type: 'relationship', relationTo: 'pages', hasMany: true },
				{ name: 'shots', type: 'gallery', relationTo: 'media' },
				{
					name: 'layout',
					type: 'blocks',
					blocks: [
						{ slug: 'hero', fields: [{ name: 'image', type: 'upload', relationTo: 'media' }, { name: 'cta', type: 'link', relationTo: ['pages'] }] },
						{
							slug: 'team',
							fields: [{ name: 'people', type: 'array', fields: [{ name: 'who', type: 'relationship', relationTo: 'authors' }, { name: 'photo', type: 'upload', relationTo: 'media' }] }]
						}
					]
				},
				{
					name: 'body',
					type: 'richText',
					uploads: 'media',
					blocks: [{ slug: 'figure', fields: [{ name: 'image', type: 'upload', relationTo: 'media' }] }]
				}
			]
		},
		{ slug: 'notes', fields: [{ name: 'text', type: 'text' }] }
	],
	globals: [{ slug: 'site', label: 'Site settings', fields: [{ name: 'logo', type: 'upload', relationTo: 'media' }, { name: 'nav', type: 'array', fields: [{ name: 'to', type: 'link' }] }] }]
};

const db = new MemoryAdapter();
const cms = new CMS(config, db);
await cms.init();
const m = {};
for (const k of ['top', 'localized', 'gallery', 'block', 'nested', 'rtNode', 'rtBlock', 'logo', 'unused'])
	m[k] = (await db.create('media', { alt: k })).id;
const ann = (await db.create('authors', { name: 'Ann' })).id;
const bob = (await db.create('authors', { name: 'Bob' })).id;
const home = await db.create('pages', { title: { en: 'Home', de: 'Start' } });
const about = await db.create('pages', {
	title: { en: 'About' },
	cover: { en: m.top, de: m.localized },
	author: ann,
	related: [home.id],
	shots: [{ id: m.gallery, alt: 'x' }],
	layout: [
		{ blockType: 'hero', image: m.block, cta: { doc: { collection: 'pages', id: home.id } } },
		{ blockType: 'team', people: [{ who: bob, photo: m.nested }] }
	],
	body: [
		{ type: 'paragraph', html: 'hi' },
		{ type: 'upload', relationTo: 'media', value: m.rtNode },
		{ type: 'block', blockType: 'figure', fields: { image: m.rtBlock } }
	]
});
await db.create(globalsSlug('site'), { logo: m.logo, nav: [{ to: { doc: { collection: 'pages', id: about.id } } }] });

const usedIn = async (slug, id) => (await cms.findUsage(slug, id)).map((u) => `${u.collection}/${u.title}/${u.field}`);

console.log('\nfindUsage: every place a reference can live');
check('top-level upload', await usedIn('media', m.top), ['pages/About/cover']);
check('localized upload (other locale)', await usedIn('media', m.localized), ['pages/About/cover']);
check('gallery item', await usedIn('media', m.gallery), ['pages/About/shots']);
check('upload inside a block', await usedIn('media', m.block), ['pages/About/layout']);
check('upload inside an array inside a block', await usedIn('media', m.nested), ['pages/About/layout']);
check('rich text upload node', await usedIn('media', m.rtNode), ['pages/About/body']);
check('upload inside a rich text block node', await usedIn('media', m.rtBlock), ['pages/About/body']);
check('upload on a global', await usedIn('media', m.logo), ['globals/Site settings/logo']);
check('unused stays unused', await usedIn('media', m.unused), []);
check('relationship at top level', await usedIn('authors', ann), ['pages/About/author']);
check('relationship inside an array inside a block', await usedIn('authors', bob), ['pages/About/layout']);
check('hasMany relationship + link in a block: one entry per field', await usedIn('pages', home.id), ['pages/About/related', 'pages/About/layout']);
check('link on a global (no relationTo = any collection)', await usedIn('pages', about.id), ['globals/Site settings/nav']);
check('a global use links to its edit page', (await cms.findUsage('media', m.logo)).map((u) => `/admin/${u.collection}/${u.id}`), ['/admin/globals/site']);

console.log('\nreferencedIds: the picker\'s "unused" filter');
const ref = await cms.referencedIds('media');
check('everything in use is listed', Object.entries(m).filter(([, id]) => ref.has(id)).map(([k]) => k), ['top', 'localized', 'gallery', 'block', 'nested', 'rtNode', 'rtBlock', 'logo']);
check('the unused one is not', ref.has(m.unused), false);
check('a collection nothing points at', [...(await cms.referencedIds('notes'))], []);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

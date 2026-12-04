/**
 * Globals: a partial update leaves the fields it does not mention alone.
 *   npx -y tsx scripts/test-globals.mjs
 *
 * The scenario (seen from a consumer on 1.8.1): a script POSTs one field to
 * /api/globals/<slug>. Every other field that has a defaultValue was written
 * back to its default, because defaults were applied to the input on every
 * save, not only the first.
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
async function errorsOf(fn) {
	try {
		await fn();
		return null;
	} catch (err) {
		return err.errors ?? String(err);
	}
}

const fields = [
	{ name: 'title', type: 'text', required: true, defaultValue: 'My podcast' },
	{ name: 'language', type: 'select', defaultValue: 'en', options: [{ label: 'English', value: 'en' }, { label: 'German', value: 'de' }] },
	{ name: 'author', type: 'text' },
	{ name: 'owner', type: 'text', required: true },
	{ name: 'explicit', type: 'checkbox' },
	{ name: 'support', type: 'array', fields: [{ name: 'label', type: 'text' }] }
];
const req = { user: { id: 'u1', email: 'a@b.c' } };

function fresh(extra = {}) {
	const db = new MemoryAdapter();
	const cms = new CMS({ secret: 'test', collections: [], globals: [{ slug: 'show', fields }], ...extra }, db);
	return { cms, db };
}

console.log('\nfirst save: defaults fill what the input leaves out');
{
	const { cms } = fresh();
	const doc = await cms.updateGlobal(req, 'show', { owner: 'Peter' });
	check('defaults applied', [doc.title, doc.language, doc.explicit], ['My podcast', 'en', false]);
	check('required field without a default still checked', await errorsOf(() => fresh().cms.updateGlobal(req, 'show', { author: 'x' })), {
		owner: 'owner is required'
	});
}

console.log('\npartial update: saved values survive');
{
	const { cms } = fresh();
	await cms.updateGlobal(req, 'show', { title: 'Talehoard', language: 'de', author: 'Peter', owner: 'Peter', explicit: true });
	const doc = await cms.updateGlobal(req, 'show', { support: [{ label: 'Buy me a coffee' }] });
	check('the posted field is saved', doc.support, [{ label: 'Buy me a coffee' }]);
	check('fields with a default keep their saved value', [doc.title, doc.language], ['Talehoard', 'de']);
	check('a checked checkbox stays checked', doc.explicit, true);
	check('fields without a default keep theirs', [doc.author, doc.owner], ['Peter', 'Peter']);
	const read = await cms.findGlobal(req, 'show');
	check('and that is what is stored', [read.title, read.language, read.explicit], ['Talehoard', 'de', true]);
}

console.log('\nupdate: an explicit empty value is an edit, not a request for the default');
{
	const { cms } = fresh();
	await cms.updateGlobal(req, 'show', { title: 'Talehoard', language: 'de', owner: 'Peter' });
	const doc = await cms.updateGlobal(req, 'show', { language: '' });
	check('cleared optional field stays cleared', doc.language, null);
	check('clearing a required field is refused', await errorsOf(() => cms.updateGlobal(req, 'show', { title: '' })), {
		title: 'title is required'
	});
	check('and nothing was written', (await cms.findGlobal(req, 'show')).title, 'Talehoard');
}

console.log('\nupdate: the stored document is what gets validated');
{
	const { cms } = fresh();
	await cms.updateGlobal(req, 'show', { owner: 'Peter' });
	check('a required field already stored is not asked for again', await errorsOf(() => cms.updateGlobal(req, 'show', { author: 'P' })), null);
	check('an invalid value is still refused', await errorsOf(() => cms.updateGlobal(req, 'show', { language: 'fr' })), {
		language: 'Invalid option: fr'
	});
}

console.log('\na field added to the config later gets its default on the next save');
{
	const { cms, db } = fresh();
	// Stored before `language` and `explicit` existed in the config.
	await db.create(globalsSlug('show'), { title: 'Talehoard', owner: 'Peter' });
	const doc = await cms.updateGlobal(req, 'show', { author: 'Peter' });
	check('never-stored fields are filled', [doc.language, doc.explicit], ['en', false]);
	check('stored fields are not', doc.title, 'Talehoard');
}

console.log('\nlocalized global: a partial update in one locale');
{
	const lfields = [
		{ name: 'title', type: 'text', localized: true, required: true, defaultValue: 'My podcast' },
		{ name: 'language', type: 'text', defaultValue: 'en' },
		{ name: 'author', type: 'text' }
	];
	const db = new MemoryAdapter();
	const cms = new CMS(
		{
			secret: 'test',
			collections: [],
			globals: [{ slug: 'show', fields: lfields }],
			localization: { locales: ['en', 'de'], defaultLocale: 'en' }
		},
		db
	);
	await cms.updateGlobal(req, 'show', { title: 'Talehoard', language: 'de' });
	await cms.updateGlobal(req, 'show', { title: 'Geschichtenhort' }, { locale: 'de' });
	await cms.updateGlobal(req, 'show', { author: 'Peter' }, { locale: 'de' });
	const all = await cms.findGlobal(req, 'show', { locale: 'all' });
	check('both locales kept', all.title, { en: 'Talehoard', de: 'Geschichtenhort' });
	check('unlocalized default field kept', all.language, 'de');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

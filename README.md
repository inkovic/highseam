# highseam

**[highseam.com](https://highseam.com)** · [npm](https://www.npmjs.com/package/highseam) · [CHANGELOG](./CHANGELOG.md) · [ROADMAP](./ROADMAP.md)

A config-driven CMS for SvelteKit that runs at the edge and can sit on top of
the database you already have.

One `src/cms.config.ts` in, three things out: a data layer (schema-less
documents, or column-per-field over your existing D1 tables), REST + GraphQL
APIs, and a full admin panel. The core is framework-agnostic where it counts
— the same engine runs on Node and Cloudflare Workers (D1 + R2), with zero
SvelteKit imports.

- Collections, globals, drafts + version history, scheduled publishing,
  document locking, localization, hooks, plugins, generated TS types, and
  access control down to query constraints.
- Structured rich text with images, document references, and your own typed
  components inside the flow — sanitized server-side.
- A media library where one original is the source of truth: focal points
  with live aspect previews, in-context editing from any image chip,
  per-placement presentation, provenance-aware bulk imports.
- Themes are token files (default: **lodestone**). Route stubs are yours to
  customise; upgrades are drift-checked.

## Install

In any SvelteKit project (SvelteKit 3, or 2.12 and later):

```sh
npm i highseam
npx highseam-init      # scaffolds routes, hooks, cms.config.ts, theme
npm run dev            # → /admin, create the first user
```

The scaffolder copies thin route stubs (REST + GraphQL + admin + media) that
import from the package — delete what you don't need, customize what you do.
Everything is driven by your `src/cms.config.ts`.

**Gotchas:**

- **Don't nest the CMS app inside another pnpm project** (e.g. `app/cms/`):
  pnpm hoists resolution to the parent and the package's deps (`graphql`)
  won't resolve. Scaffold a sibling directory instead.
- **Table-backed collections + local dev:** your LOCAL D1 starts empty, so a
  collection mapped to an existing remote table will report "table does not
  exist" until you seed it:
  `npx wrangler d1 execute <db-name> --local --file schema.sql`.
- **Consumer Tailwind must scan the package.** The scaffolded
  `highseam.css` includes `@source "../node_modules/highseam/dist"`
  — Tailwind v4 doesn't scan `node_modules`, so without it the admin's
  utilities (tabs, grids, picker) don't generate and the layout collapses. If
  you scaffolded before 0.4.0, add that line.
- **Your own Tailwind stylesheet should scan the package too.** An app that
  already has a Tailwind entry (`sv create --add tailwindcss`) ends up with
  two Tailwind builds, and only `highseam.css` reads the package up front.
  In dev, the first page load after starting the server could then render
  admin components with their responsive classes overridden by your sheet's
  base classes. `highseam-init` adds `@source ".../node_modules/highseam/dist"`
  to your sheet; `--check-stubs` reports a sheet that lacks it.
- **Use `@sveltejs/adapter-cloudflare` 9 on SvelteKit 3.** `sv create`
  installs 8 today. With 8.0.4 and SvelteKit 3.4.1, `redirect()` answers 500
  under `vite dev` (reproduced in an app with no highseam in it), and the
  admin redirects to its login page, so `/admin` shows a 500. Move to 9
  (`npm i -D @sveltejs/adapter-cloudflare@9`) and remove `"main"` from your
  wrangler config; 9 sets the Worker entry itself. `highseam-init` says so
  when it sees 8.
- **First visits 500 once in dev on the Cloudflare adapter (8+).** Dev runs
  on the Workers runtime there and Vite pre-bundles server dependencies as it
  meets them, so the first visit to each admin page can answer 500 while it
  re-bundles. Reload; it stops once `node_modules/.vite` is warm. Do not
  exclude highseam from `ssr.optimizeDeps`: that trades the 500s for broken
  hydration in the admin.
- **Cloudflare on SvelteKit 3 (`@sveltejs/adapter-cloudflare` 8+):** bindings
  are no longer on `event.platform`, so `hooks.server.ts` passes them:
  `import { env } from 'cloudflare:workers'` and
  `createCMSHandle(cmsConfig, { env })`. `highseam-init` writes that when it
  sees the adapter (run it again after installing the adapter), and
  `--check-stubs` reports it. Without it, on Workers, highseam refuses to
  start rather than quietly keep content in memory. Run `npx wrangler types`
  and add `worker-configuration.d.ts` to `tsconfig.json`'s `include` so the
  import is typed.
- **Don't name your app `highseam`** — npm/pnpm refuse a dependency whose
  name matches the host package.
- **Install from npm, always.** Releases go out with `npm publish`; consumers
  bump the version and `pnpm install`. Never vendor a `file:` tarball into an
  app: it forks that app off the release line every other app is on. A fix
  an app needs goes into highseam and ships as a release.
- **Dep-scan warnings on install:** some bundlers' dependency scanners log
  `UNRESOLVED_IMPORT` for `$app/*` imports inside highseam's packaged admin
  components. Cosmetic — SvelteKit resolves those aliases at build time and
  builds pass. Silence it with `optimizeDeps: { exclude: ['highseam'] }` in
  vite config if it bothers you.
- Engine updates arrive via `npm i highseam@<version>`; scaffolded stubs are
  yours and don't auto-update. After upgrading, run
  `npx highseam-init --check-stubs` — it reports any template lines your
  stubs are missing (your customisations are never flagged) and exits
  non-zero, so it can gate a deploy. Releases that touch stubs name the
  files in the CHANGELOG under "Stub changes".

## Quick start (this repo — the demo app)

```sh
npm install
npm run dev
```

Open http://localhost:5173/admin — you'll be prompted to create the first user
(they become an admin). Or load demo content first:

```sh
curl -X POST http://localhost:5173/api/seed \
  -H 'content-type: application/json' \
  -d '{"email":"admin@example.com","password":"password123"}'
```

## How it works

Everything is driven by **`src/cms.config.ts`** — the equivalent of
`payload.config.ts`. Declare a collection there and it automatically gets:

- a database presence (no migrations needed)
- REST endpoints at `/api/<slug>` with auth, validation, and access control
- a full admin UI at `/admin/<slug>` (list, search, sort, paginate, create, edit, delete)

```ts
const posts = defineCollection({
  slug: 'posts',
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'status', 'author'] },
  access: {
    // Access functions can return booleans OR query constraints:
    read: ({ req }) => (req.user ? true : { status: { equals: 'published' } }),
    create: ({ req }) => Boolean(req.user)
  },
  hooks: {
    beforeValidate: [({ data }) => { /* auto-slug, stamp publishedAt, ... */ }]
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', unique: true },
    { name: 'status', type: 'select', options: [/* … */], defaultValue: 'draft' },
    { name: 'author', type: 'relationship', relationTo: 'users' },
    { name: 'content', type: 'richText' }
  ]
});
```

Field types: `text`, `textarea`, `email`, `number`, `checkbox`, `date`,
`select` (+`hasMany`), `relationship` (+`hasMany`), `upload`, `gallery`
(ordered uploads with per-item alt/caption), `link` (a document or a URL),
`embed` (a URL resolved to a provider), `richText` (structured nodes), `html`
(sanitized), `blocks`, `array` (a repeater), `json`.

## REST API

```
GET    /api/posts?where[status][equals]=published&limit=10&page=1&sort=-createdAt&depth=1
POST   /api/posts
GET    /api/posts/:id
PATCH  /api/posts/:id
DELETE /api/posts/:id
POST   /api/users/login        # sets httpOnly cookie, returns JWT
POST   /api/users/logout
GET    /api/users/me
```

Where operators: `equals`, `not_equals`, `contains`, `in`, `greater_than`,
`less_than`, `exists`. `depth` controls relationship population (related docs are
only populated if the requester has read access to them).

## Local API

Server-side, skip HTTP entirely:

```ts
const posts = await locals.cms.find({ user: locals.user }, 'posts', {
  where: { featured: { equals: true } }
});
await locals.cms.create({ user: null }, 'posts', data, { overrideAccess: true });
```

## Architecture

```
src/cms.config.ts          ← your collections (the only file you usually touch)
src/lib/core/              ← framework-agnostic engine (zero SvelteKit imports)
  types.ts                 ← field/collection/access/hook types
  cms.ts                   ← Local API: CRUD + access + hooks + population
  validate.ts              ← config-driven validation & coercion
  crypto.ts                ← Web Crypto only: PBKDF2 passwords, HS256 JWTs
  adapters/memory.ts       ← in-memory/JSON-file adapter (dev)
  adapters/d1.ts           ← Cloudflare D1 adapter (prod, schema-less JSON docs)
src/lib/server/            ← SvelteKit wiring (adapter selection, cookies)
src/lib/admin/             ← admin UI components (rendered from config)
src/routes/api/...         ← generated REST endpoints
src/routes/admin/...       ← generated admin panel
```

The core uses **only Web Crypto** (no bcrypt, no jsonwebtoken, no Node built-ins),
so it runs identically in `vite dev`, Node, and Cloudflare Workers. Storage is an
adapter interface — JSON file in dev (`.data/db.json`), D1 in production; swapping
databases never touches collection code.

## Deploying to Cloudflare

```sh
wrangler d1 create highseam-db   # then uncomment the binding in wrangler.toml
npm run deploy
```

Set a strong `CMS_SECRET` (a Pages env var, or `wrangler secret put CMS_SECRET`
on Workers). Without one, highseam signs logins with a development value that
is in its source, and logs an error saying so on every cold start. The CMS
auto-detects the D1 binding.

## Live preview (two separate apps, one database)

Add `admin.preview.url(doc, token)` to a collection — it returns the public
URL the admin shows in a preview pane (form left, resizable iframe right; the
function runs server-side so the CMS never learns your route shape). The admin
mints a short-lived token signed with `CMS_SECRET`; your public site (a
separate deploy sharing the DB) verifies it and renders unpublished content:

```ts
// public site — src/routes/[type]/[slug]/+page.server.ts
import { verifyPreviewToken } from 'highseam/preview';
const claims = await verifyPreviewToken(env.CMS_SECRET, url.searchParams.get('token'));
const doc = claims ? await readDraft(claims.collection, claims.id) : await readPublished(slug);
```

Two modes: the iframe reloads on save (Mode A), and the form postMessages the
in-progress doc as you type for true live preview (Mode B) — subscribe with
`onPreviewData(cb)`. Drop `<PreviewBanner/>` (from
`highseam/PreviewBanner.svelte`) into the previewed page. See
`src/routes/preview/venues/[id]` for a working reference.

**Click-to-edit.** Mark what each element shows and a click on it in the
preview pane jumps the form to that field (tab opened, field focused):

```svelte
<script>import { previewField } from 'highseam/preview';</script>
<h1 use:previewField={'title'}>{post.title}</h1>
<div use:previewField={'content'}>…</div>
```

It is a plain function (`previewField(node, 'title')`), so it works outside
Svelte too, and does nothing when the page is not inside the preview pane.
Links and controls inside a marked element keep working; Alt-click jumps
from those. `src/routes/posts/[slug]` is the working reference.

## Admin: theming, tabs, filters, bulk

- **The frame** — `<AdminShell {data}>` (from
  `highseam/admin/AdminShell.svelte`) is the whole admin frame: sidebar,
  small-screen menu, ⌘K / Ctrl-K jump palette (collections, globals, "New …",
  documents by title), a per-browser theme switch, toasts. The layout stub is
  that one component, so the frame updates with the package; replace it with
  your own markup to build a different one. `<Dashboard {data}>` +
  `loadDashboard()` are the first screen: recent edits, drafts waiting to be
  published, collections.
- **Where is this used?** — every document page can list what references it
  (`<UsageList>`, `GET /api/<collection>/<id>/usage`), and Delete names those
  places before asking. The scan reads references at any depth: blocks,
  array rows, block nodes in rich text, localized fields, globals.
- **Theme** — `admin.theme: 'light' | 'dark' | 'system'`. The built-in dark
  theme is **lodestone** (a lode is a seam of ore; a lodestone is the miners'
  compass). A highseam theme is nothing more than a CSS token file — see
  `highseam/themes/lodestone.css` for the canonical documented reference:
  copy it, change values, import after `highseam.css`. Every color is a
  `--color-*` variable; the editor surface is its own `--hs-canvas` token.
- **Form layout** — `admin.group` on fields + `admin.groupsAs: 'tabs'`
  turns a 60-field form into tabs; `admin.position: 'sidebar'` pulls meta
  fields into a side column.
- **Filters** — `admin.filters: [...]` renders faceted, combinable controls
  (select / boolean / has-content / contains) that build `where` queries,
  URL-synced. Straight SQL for table-backed collections.
- **Bulk** — select rows → publish / unpublish / delete / run a document
  action across the selection.

## Table-backed collections (sit on top of an existing database)

The D1 adapter has two modes. Default is schema-less JSON documents; add
`table` to a collection and it maps onto an **existing SQL table**, one
column per field (the Directus model) — your pipeline-owned relational data
gets the same admin, REST, and GraphQL as everything else:

```ts
const venues = defineCollection({
  slug: 'venues',
  table: { name: 'venues', autoId: true,
           timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
  fields: [/* names must match column names */]
});
```

Where/sort compile to plain SQL, checkbox fields marshal to 0/1, and
array/blocks/json/richText fields marshal to JSON text columns. Integer
autoincrement and uuid ids both supported; timestamps optional. (Drafts
require a `_status` column; localized fields and upload collections aren't
supported in table mode.) In dev the collection runs on the JSON store.

## HTML fields

`type: 'html'` stores a sanitized HTML string — built for content produced
as HTML by external pipelines (AI writers, migrations). Server-side
sanitizer strips scripts/styles/event handlers and unsafe URLs on every
write; the admin edits it with a WYSIWYG (visual + HTML source modes). Use
alongside structured `richText`, each where it fits.

## Drafts & versions

Add `versions: { drafts: true }` to a collection and it gets a managed
`_status` ('draft' | 'published'), full version history in a shadow store, and
a draft workflow in both APIs and the admin (Save draft / Publish / Unpublish /
Restore, with status badges and a versions sidebar):

```
PATCH /api/posts/:id?draft=true          # save a draft; published doc untouched
GET   /api/posts/:id?draft=true          # read the latest draft (update access)
POST  /api/posts/:id/publish             # promote latest draft
POST  /api/posts/:id/unpublish           # hide from published-only readers
GET   /api/posts/:id/versions            # history, newest first
POST  /api/posts/:id/versions/:vid/restore
```

Combined with query-constraint access control
(`read: ({ req }) => req.user ? true : { _status: { equals: 'published' } }`),
anonymous consumers never see unpublished content.

## Blocks

The `blocks` field is a flexible layout builder: an ordered list of
typed sections. Declare block shapes in config; the admin renders an
interactive editor (add / remove / reorder, per-block fields). Values store as
`[{ blockType: 'hero', ... }, { blockType: 'quote', ... }]` — see the `pages`
collection's `layout` field for a working example with four block types.

## Media & uploads

Mark a collection `upload: true` (optionally with `mimeTypes` / `maxFileSize`)
and its documents carry a stored file with managed `filename`, `mimeType`,
`filesize`, and `url` fields. Files live on disk in dev (`.data/uploads`) and
in **R2** in production (uncomment the bucket in `wrangler.toml`), served from
`/media/<key>` with immutable cache headers and Range support (audio and
video seek; R2 streams only the bytes asked for). Reference uploads from other
collections with the `upload` field type — they populate like relationships:

One original is the source of truth. Declare a `focalPoint` field and the
editor becomes a hotspot picker with live crop previews per registered aspect
(`media.aspects` in config); every thumbnail crops toward the hotspot;
`mediaSrc()` builds Cloudflare Image Resizing URLs with gravity from the
focal point. Any image chip opens the media doc's edit surface in a modal —
no page round trip. Rich-text placements can choose a per-use aspect without
touching the original. Bulk imports (`cms.importMedia` /
`POST /api/<slug>/import`) are provenance-aware: externalKey dedupe, adopted
storage keys, per-item outcomes.

```sh
curl -b cookies -X POST /api/media -F 'file=@photo.jpg' -F 'alt=A photo'
```

## Globals

Singletons (site settings, nav, footer) declared under `globals` in the
config. `GET/POST /api/globals/<slug>`, edited in the admin under their own
sidebar section, with the same field types and access control as collections.

`POST` takes a partial body: a field you leave out keeps its saved value. A
`defaultValue` fills a field the first time it is stored, never over a saved
value (1.8.2), and what gets validated is the document as it will be stored.

## Generated TypeScript types

`npm run generate:types` (dev server running) writes `src/generated-types.ts`
from your config — select fields become literal unions, blocks become
discriminated unions on `blockType`, relationships/uploads become
`string | Related`.

## GraphQL

`POST /api/graphql` with an auto-generated schema: per-collection queries
(`Posts(where, limit, page, sort)`, `Post(id, draft)`), mutations
(`createPost`, `updatePost`, `deletePost`, `publishPost`, `unpublishPost`),
globals, `login`, and `me`. Relationship fields resolve lazily, so query depth
follows your GraphQL selection set. Same access control as REST.

```graphql
{ Posts { docs { title category { title } author { email } } } }
```

## Plugins

A plugin is a config transform, applied in order by
`defineConfig`. See `src/lib/plugins/last-modified-by.ts` — it injects a
read-only field plus a `beforeChange` hook into chosen collections.

## API keys

`auth: { apiKeys: true }` issues each user a key at creation (visible only to
themselves and admins). Authenticate any REST or GraphQL call with:

```
Authorization: users API-Key <key>
```

## Autosave

Drafts-enabled collections autosave in the admin: edits debounce into
background draft saves (published doc untouched), with a status indicator.

## Rich text (structured, with embedded components)

`richText` fields store a JSON array of typed nodes — the Lexical-equivalent.
Text blocks carry sanitized inline HTML (server-enforced whitelist:
strong/em/code/a/s/u); everything else is a first-class node INSIDE the
document flow:

```ts
{
  name: 'content', type: 'richText',
  uploads: 'media',            // embeddable images
  relationships: ['posts'],    // embeddable document references
  blocks: [calloutBlock, ctaBlock]  // typed components, defined in config
}
```

The admin renders a block editor: contenteditable text blocks with a
formatting toolbar, plus add/reorder/delete for lists, quotes, code, dividers,
images, embeds, and your components — each component edits its own typed
fields inline.

Built for the paste-then-reformat loop. Paste a document (Word, Docs, HTML, an
AI draft) and it lands as one node per block; then **Enter** splits a node at
the caret, **Backspace** at a node's start merges it back, and selecting part
of a paragraph and clicking **H2** promotes just that selection — splitting the
node around it. Markdown prefixes (`## `, `> `, `- `, `1. `, `---`) convert an
empty paragraph as you type, ⌘/Ctrl+⌥+1/2/3 set the focused node's type, and
⌘/Ctrl+Shift+V pastes as plain text. `$lib/RichTextRenderer.svelte` renders it on the frontend
(`/posts/<slug>` is a working example, with `extractRichTextRefs` resolving
embedded documents server-side). Legacy markdown strings still work.

## Localization

Set `localization: { locales: ['en', 'es'], defaultLocale: 'en' }` and mark
fields `localized: true`. Values are stored per-locale and flattened on read
with default-locale fallback. `?locale=es` on any REST endpoint (or the
`locale` arg in GraphQL) targets that locale for reads AND writes;
`locale=all` returns the raw per-locale objects. Filtering and unique checks
are locale-aware, and the admin gets a locale switcher on edit pages.

## Scheduled publishing

With `versions: { drafts: true, schedulePublish: true }`, drafts whose
`publishAt` date has passed are auto-promoted to published (swept lazily on
reads — no job runner needed).

## Document locking

Opening a document in the admin takes a 5-minute rolling edit lock. A second
editor sees a warning banner naming the current editor; locks release on
save/publish/delete or expire on their own.

## Scope: what's in, what's not

In: config-driven collections, the full field-type set (including `blocks`,
`upload`, structured `richText`, sanitized `html`), auth collections + API
keys, access control (boolean + query-constraint), hooks (`beforeValidate`,
`beforeChange`, `afterChange`, `afterRead`, `beforeDelete`, `afterDelete`),
unique fields, defaults, validation, pagination/filtering/sorting,
relationship population with depth, **drafts & version history** (save draft
/ publish / unpublish / restore / prune), **autosave**, **scheduled
publishing**, **document locking**, **localization** (per-field, locale
fallback, locale-aware queries), **media** (fs/R2 storage, focal points +
aspect previews, in-context editing, `mediaSrc()` transforms, provenance
imports), **globals**, **generated TS types**, **GraphQL**, **plugins**,
first-user onboarding, REST + Local APIs, table-backed collections over
existing D1 tables, auto-generated admin, the **repeater** for array fields,
**gallery**, **embed** and **link** fields, **upload dedupe** by content
hash, **field-scoped drafts** on table-backed collections, a **⌘K palette**,
**where-used**, **click-to-edit** from the preview, Range requests on media.

Not yet (see [ROADMAP](./ROADMAP.md)): named collection queries, a
large-file / direct-to-R2 upload path (uploads are read into memory to hash
them), side-by-side translation, release bundles (several drafts published
together). Not
planned near-term: jobs/queues, email flows (verification /
forgot-password), multi-tenancy, admin i18n, collaborative cursors.

Lineage, honestly: highseam began as a study of Payload's config-driven
architecture and grew into its own thing — Sanity-flavoured editing, a
Directus-flavoured bring-your-own-tables mode, and a media model of its own.
The config surface will feel familiar to Payload users on purpose.

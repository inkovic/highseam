# Changelog

## 1.9.4 — 2026-12-06 · repeater rows keep their own editors when moved

Found on PawScapes: a row added to a reels block and moved to the top took
its caption and date with it and left its URL behind.

- **Repeater rows are keyed by identity, not by position.** The row loop in
  the repeater (`blocks` and `array` fields, including an `array` inside a
  rich-text block) was keyed by index. Add, move and remove changed the data
  correctly, but every row's components stayed where they were and were
  handed the next row's values. Text, number, date, select and checkbox
  inputs followed, because they read their value on every render. Editors
  that copy their value once when created did not: embed, link, gallery,
  tags, relationship and upload pickers, rich text and nested repeaters went
  on showing the row that used to be in that position.
- **What it could do to the data.** The stored order was right while the
  screen was wrong, so a save straight after a move was correct. But an
  embed box writes its value back on blur: clicking into a stale URL box and
  out again, without typing, put the wrong row's URL on that row, or cleared
  it. Worth a look at any repeater with an embed sub-field that was
  reordered or had a row removed in the admin.
- Each row now gets a stable key held beside the rows and never serialized,
  so the stored value is the same shape as before. A row's collapsed state
  already travelled with it.
- **Removing an item from a bullet or numbered list removes that item on
  screen too.** The same fault, one level down: list items in rich text were
  looped by position and each box is painted once. Take the middle item out
  of three and the editor went on showing the first two, while the data held
  the first and third. Saving then was right; typing in a box first wrote
  the wrong item's text over the right one. The list is now painted again
  from the data when an item is removed.
- Both were then checked on a real document page, not only on the component:
  a repeater on the form and one inside a rich-text block, each row carrying
  an embed, a link, tags, an upload, a gallery, rich text and a nested
  repeater. Move a row to the top, remove a row, save, read the document
  back.

No stub changes.

## 1.9.3 — 2026-12-04 · GraphQL in dev on the Cloudflare adapter

One more from the same run as 1.9.2, found a few hours later while taking
screenshots for the docs.

- **GraphQL works in dev on the Cloudflare adapter, and needs no `graphql`
  of your own.** The endpoint stub imported `graphql` from the app while
  highseam built the schema with its own import. A dev server that
  pre-bundles server dependencies (the Cloudflare adapter on SvelteKit 3)
  gave each a separate copy, and graphql-js refuses to run a schema from
  another copy ("Duplicate "graphql" modules"): every query answered 500 in
  dev. Production builds were fine. `highseam/core/graphql.js` now exports
  the executor, and the stub imports it from there. With that stub an app no
  longer has to add `graphql` as a direct dependency under pnpm.

### Stub changes

- `routes/api/graphql/+server.ts`: `graphql` is imported from
  `highseam/core/graphql.js` with `getSchema`, not from `'graphql'`. The old
  stub keeps working wherever it worked before.

## 1.9.2 — 2026-12-04 · found by following our own tutorial

Four things a new app met between `sv create` and its first deploy. All
were found by doing exactly that for the docs.

- **Generated types resolve in your app.** `src/generated-types.ts` typed a
  `richText` field as `import("./richtext").RichTextNode[]`, a path that
  exists inside highseam and nowhere else, so any app with a rich text field
  failed its type check on the generated file. It is now
  `import("highseam/core/richtext.js")`. Regenerate
  (`POST /api/generate-types`) to pick it up.
- **`@sveltejs/adapter-cloudflare` 8 is handled like 9.** 1.9.1 wired the
  Cloudflare bindings into `hooks.server.ts` for adapter 9 and later. 8 has
  no `event.platform` either, and 8 is what `sv create` installs.
  `highseam-init` and `--check-stubs` now draw the line at 8.
- **`highseam-init` tells you to leave adapter 8.** With 8.0.4 and SvelteKit
  3.4.1, `redirect()` answers 500 under `vite dev`. That is not highseam's
  (an app with nothing but SvelteKit in it does the same), but the admin
  redirects to its login page, so the first thing a new install showed was a
  500 on `/admin`. Adapter 9.0.1 does not have the problem. The scaffolder
  prints the two steps: install 9, remove `"main"` from the wrangler config.
- **A missing `CMS_SECRET` is logged as an error in production.** With no
  secret, logins and preview links are signed with a development value that
  is in this package's source, so anyone can forge a session. That was
  silent. It now logs once per process, on Workers and Node. It does not
  throw, because a site that has been running this way would go down on
  upgrade; check your logs after upgrading, and set the secret if you see it.

Known and left: with the Cloudflare adapter on SvelteKit 3, dev runs on the
Workers runtime and Vite pre-bundles server dependencies as it first meets
them. The admin is one entry point per page, so the first visit to each admin
page (dashboard, a list, a document) can answer 500 while Vite re-bundles and
reloads. Reload and it is fine, and it stops once `node_modules/.vite` is
warm. Excluding highseam from the server pre-bundle removes the 500s and
breaks hydration of the admin instead, so that is not the fix; listing the
entry points up front probably is, and is not done yet.

No stub changes.

## 1.9.1 — 2026-12-04 · SvelteKit 3

`npm i highseam` in a newly scaffolded app failed with a peer-dependency
error: SvelteKit 3 has been `latest` since 1 October and the peer range
stopped at 2. Widening the range was not enough on its own; these are the
things a fresh SvelteKit 3 app actually hit, each found by scaffolding one
(`sv create`, 3.4.1), installing the packed release, running
`highseam-init`, `svelte-check`, the dev server, and a production build on
workerd (`wrangler dev`) with D1 and R2.

- **Peer range: `@sveltejs/kit` `^3.0.0 || ^2.12.0`.** 2.12 is the first
  release with `$app/state`, which the admin has imported since 1.8.
- **No `$app/environment` in the package or the stubs.** SvelteKit 3 renamed
  it (`$app/env`), so the old import does not resolve there. The package uses
  `esm-env` (a new dependency, the one Svelte itself uses); the
  generate-types stub uses `import.meta.env.DEV`.
- **Cloudflare bindings on `@sveltejs/adapter-cloudflare` 9.** That adapter
  no longer sets `event.platform`, which is where highseam looked for `DB`
  and `BUCKET`. Unchanged, a deployed app would have found no database and
  fallen back to its in-memory store: pages render, writes are accepted, and
  they are gone with the isolate. Now:
  - `createCMSHandle(cmsConfig, { env })` takes the bindings, with `env`
    imported from `cloudflare:workers` in `hooks.server.ts`. `platform.env`
    is still read first, so adapter-cloudflare 7 apps change nothing.
  - `highseam-init` writes that into `hooks.server.ts` when the app has
    adapter-cloudflare 9+, and `--check-stubs` reports a hooks file that
    lacks it.
  - On Workers with no D1 binding, highseam now throws with that
    instruction instead of using the in-memory store. (On Node the
    in-memory fallback and its warning are unchanged.)
- **Stubs type-check under SvelteKit 3:** `hooks.server.ts` no longer
  imports the `Handle` type (it moved to `@sveltejs/kit/hooks`); the list
  page copies `page.url.search` (the URL is read-only in 3); the
  generate-types stub no longer needs `@types/node`.
- **The admin frame's layout is plain CSS.** `AdminShell` laid itself out
  with responsive utility classes. In an app with its own Tailwind
  stylesheet there are two Tailwind builds, and on the first dev page load
  the app's sheet did not yet know the package's classes, so its `.hidden`
  beat the frame's `md:flex` and the sidebar did not show on desktop. The
  frame's show/hide and positioning are now scoped CSS, `highseam-init` adds
  an `@source` line for the package to the app's own Tailwind sheet, and in
  dev the shell warns in the console if it detects the override.
- **Create and global forms get the media registries** (`mediaAspects`,
  `galleryLayouts`), as the edit form does. Creating a media document logged
  a false "stubs predate 1.3.0" warning, and gallery layouts were not
  offered on those forms.

Known and left: under SvelteKit 3 the dev server prints one deprecation
notice for `$env/dynamic/private` (highseam reads `CMS_SECRET` through it).
It works in 2 and 3; its replacement exists only in 3. The stubs still use
`json()` from `@sveltejs/kit`, deprecated in 3 and working in both.
This repo's own demo app is still built on SvelteKit 2.

### Stub changes

- `hooks.server.ts`: no `Handle` import. With adapter-cloudflare 9+:
  `import { env } from 'cloudflare:workers'` and
  `createCMSHandle(cmsConfig, { env })`.
- `routes/admin/[collection]/+page.svelte`: `pageState.url.search`.
- `routes/api/generate-types/+server.ts`: `import.meta.env.DEV`; untyped
  dynamic import of `node:fs/promises`.
- `routes/admin/[collection]/create/+page.server.ts` + `+page.svelte`,
  `routes/admin/globals/[global]/+page.server.ts` + `+page.svelte`:
  `mediaAspects` and `galleryLayouts` loaded and passed to `<DocForm>`.

## 1.9.0 — 2026-12-04 · the editor's release: a frame that travels, jump anywhere, where-used, click-to-edit, media seeking

Nothing here changes stored data or an existing API. An app that upgrades
and ports no stubs still gets everything marked **(package)**; the rest
arrives when it ports the stubs listed at the end.

### For the person editing

- **The admin frame is a package component** (`highseam/admin/AdminShell.svelte`).
  The layout stub was 77 lines of sidebar markup that every app owned a copy
  of, so the frame could not improve without a hand port, and it had no
  small-screen layout at all (a consumer wrote its own). The stub is now
  `<AdminShell {data}>`, and the shell brings:
  - a sidebar that stays put while a long form scrolls (Log out used to sit
    at the bottom of the page, not the window);
  - under 768px, a top bar and a slide-over menu;
  - a theme switch (System / Light / Dark) per browser, in a `hs_theme`
    cookie; `admin.theme` in the config is the default it starts from.
- **⌘K / Ctrl-K: jump anywhere.** Collections, globals, "New …" for each
  collection, and documents by title from every collection as you type (the
  pickers' `/api/<collection>/options?q=` endpoint, so read access applies).
  Inside a rich-text editor ⌘K is still "add link".
- **A dashboard that answers "where was I?"** (`loadDashboard` +
  `Dashboard.svelte`): the documents edited most recently across content
  collections, how many drafts are waiting to be published (each links to the
  list's "Unpublished changes" filter), then the collections with a "New"
  link. The database adapter line only shows on an empty install. Same number
  of queries as the counts cost before, plus one per collection with drafts.
- **Lists read like a list** (`ListCell.svelte`, `columnLabel`): column
  headings are field labels ("Published at", not `publishedAt`; "Status", not
  `_status`); status is a chip; a select shows its label; a checkbox is a
  tick and an unknown one is a dash; `createdAt`/`updatedAt` read "3 days
  ago" with the date on hover; an upload shows a thumbnail; rich text shows
  the start of its text; blocks and arrays show a count.
- **A related document shows its title, not its id (package).**
  `displayValue` tried `id` first unless told otherwise, so a populated
  `author` column printed a uuid. It now prefers title, name, label, email,
  filename, slug. Passing `'id'` still gives the id. Plain objects print as
  JSON, never `[object]`.
- **Where is this used?** on every document (`UsageList.svelte`,
  `GET /api/<collection>/<id>/usage`), on demand, and **Delete says what
  still points at the document** before it asks (`confirmDelete`). Media
  documents keep their always-loaded list.
- **Usage scans see every reference (package).** `findUsage` and
  `referencedIds` read top-level fields only. An image used inside a block,
  an array row, a block node in rich text, a localized field, or a global
  showed "Used in 0 places — safe to delete", and the media picker's Unused
  filter offered it. One walker (`core/refs.ts`) now reads every place the
  config lets a reference live. A use on a global is reported as collection
  `globals`. `npm run test:refs`.
- **Click a thing in the preview to edit it** (`previewField` in
  `highseam/preview`). Mark elements on the previewed page
  (`<h1 use:previewField={'title'}>`); clicking one scrolls the form to that
  field, opens its tab or section, focuses it and flashes the row. The
  listening side is in `DocForm` **(package)**, so an app only adds the
  marks. Links and controls inside a marked element keep working (Alt-click
  to jump from those). Outside the preview pane the action does nothing.
- **A character count on fields with `maxLength` (package)**, live, red past
  the limit, so the limit is visible before Save refuses it.
- **Sub-field parity and smaller things (package):** a multi-select can be
  emptied (with nothing chosen it posted no entry, so the old value stayed);
  the password field on a user form is `autocomplete="new-password"` so a
  browser does not fill a saved password into someone else's record;
  errors on blocks, rich-text and HTML fields sit directly under the field.

### For audio and video

- **`/media/<key>` answers Range requests** (`serveMedia` in
  `highseam/server/media.js`): 206 with `Content-Range`, 416 past the end,
  `Accept-Ranges: bytes`. A player can seek without downloading from the
  start (Safari in particular expects this of media). Storage adapters
  gain an optional `read(key, range)`; R2 and the dev filesystem implement
  it, so only the requested bytes are read and a whole file is streamed, not
  buffered. A custom storage without `read()` still gets Range, cut from
  `get()`. `npm run test:serve`.

### Drafts

- **A draft that edits nothing is not kept (table mode, package).** An
  autosave after an edit was typed back, or Save draft with no change, left
  an open draft with an empty edit list that counted as "Unpublished
  changes". Such a save now removes the open draft and returns the live
  document.

### Stub changes

Apps own their copies; `npx highseam-init --check-stubs` lists the lines.
Running `npx highseam-init` again adds new files and skips existing ones.

- `routes/admin/+layout.svelte`: replaced by `<AdminShell {data}>`. An app
  with its own frame can keep it; nothing else depends on the change.
- `routes/admin/+layout.server.ts`: `theme` reads the `hs_theme` cookie
  first. Without this the switch still works, applied after load.
- `routes/admin/+page.server.ts` + `+page.svelte`: `loadDashboard` +
  `<Dashboard {data}>`.
- `routes/admin/[collection]/+page.svelte`: `columnLabel` in the headings and
  search placeholder, `<ListCell>` in the cells.
- `routes/admin/[collection]/[id]/+page.svelte`: `<UsageList>` (media: with
  the loaded list; others: on demand); Delete goes through `confirmDelete`;
  the header and the side column wrap on narrow screens.
- `routes/admin/[collection]/[id]/+page.server.ts`: only the newest leading
  draft row is marked as the open draft (older consecutive draft rows are
  autosaves from before 1.8.1). Carried by a consumer since November.
- `routes/api/[collection]/[id]/usage/+server.ts`: **new**.
- `routes/media/[...key]/+server.ts`: one line, `serveMedia(...)`.
- `routes/admin/login/+page.svelte`, `create-first-user/+page.svelte`:
  `autocomplete` on the email and password inputs.

## 1.8.2 — 2026-12-04 · a partial update to a global keeps saved fields; help text on sub-fields

Both reported by a consumer (Talehoard, 1.8.1 on D1).

- **A partial update to a global no longer resets fields that have a
  `defaultValue`.** `updateGlobal` applied defaults to the input on every
  save, so `POST /api/globals/show` with only `{ "support": [...] }` saved
  `support` and also wrote `title` and `language` back to their defaults, and
  unticked every checkbox the body did not mention. The admin form posts every
  field, so it never showed there; a script, the REST or GraphQL API, or a
  plugin's own save hit it. Now:
  - a default fills a field the first time it is stored (the first save of
    the global, or the first save after the field is added to the config);
  - a field that has a stored value and is left out of the input is left
    alone, as on a collection update;
  - validation runs on the document as it will be stored, so a partial body
    is not refused for a required field that is already saved (before, it was
    refused unless that field had a default).
  One change you can see in the admin: emptying a field that has a default
  now saves it empty (or fails validation if it is required) instead of
  quietly putting the default back. Collections always behaved that way.
  Collection `update` never applied defaults and is unchanged.
  `npm run test:globals`.
- **Sub-fields show their `admin.placeholder` and `admin.description`.** Rows
  of an `array` or `blocks` field and block nodes inside rich text rendered
  each sub-field's label and input only. Placeholders now show on text,
  email, textarea and number sub-fields, and the description shows under any
  sub-field.

No stub changes.

## 1.8.1 — 2026-11-04 · one draft entry, restore into the draft, "Unpublished changes" filter

Found testing 1.8.0 drafts on a real table-backed collection (PawScapes venues).

- **An open draft is ONE version entry.** Autosave and Save draft update it in
  place; before, every autosave appended a version (10 entries in 9 minutes for
  three edits), each labelled with what changed since the previous autosave,
  and they pushed real published versions past `maxPerDoc`. Now:
  - the open draft is one row on top, labelled "Unpublished draft · <fields>"
    with everything it changes vs the live doc (table mode: its edit list), and
    timestamped with its last save;
  - Publish replaces that row with the published snapshot; Discard draft
    deletes it (1.8.0 added a copy of the live doc instead);
  - `maxPerDoc` counts published history only, so the draft never pushes it out;
  - consecutive draft rows from before 1.8.1 fold into one on the next save.
  Every collection with drafts, document mode included.
- **Restore into the draft (table mode with drafts).** Restore used to write the
  whole old snapshot onto the live row: for a table other code also writes,
  that silently rolled back those writes too (photos, ratings) and bypassed
  review. Now it loads the old version into the draft: every field that differs
  from the row now, listed on the draft entry ("Restore to draft"). Review in
  the preview, then Publish or Discard draft. Document mode unchanged.
- **A live write no longer closes an open draft (table mode).** A write through
  the CMS without `draft` (a document action, the API) used to add a published
  version above the draft, so the editor showed no draft any more. While a
  draft is open such writes add no history row (writes made with SQL never
  did); the draft stays on top.
- **"Unpublished changes" list filter.** Draft collections get a Drafts select
  (Any / Unpublished changes) next to the facets; `find(…, { openDrafts: true })`
  in the Local API. A subquery on the versions store, so it holds for any
  number of docs (no bound-id limits) and uses `documents_parent`.
- **`versions.unpublish: false`** hides Unpublish (editor and list bulk) and makes
  `unpublish()` refuse, for collections whose visibility is their own field.
  Bulk Publish on the list now asks for confirmation.
- README: releases go through npm; the old tarball gotcha is gone.

### Stub changes
- `routes/admin/[collection]/[id]/+page.server.ts`: the version list marks the
  open draft and labels it vs the live doc; `restoreToDraft` in page data.
- `routes/admin/[collection]/[id]/+page.svelte`: "Unpublished draft ·" label,
  no Restore on the open draft, "Restore to draft" + its toast, Unpublish
  follows `collection.unpublish`.
- `routes/admin/[collection]/+page.server.ts` + `+page.svelte`: Drafts filter
  (`?drafts=open`), bulk Unpublish follows `collection.unpublish`, bulk
  Publish confirms.

## 1.8.0 — 2026-11-03 · field-scoped drafts for table-backed collections

- **Drafts on table-backed collections carry only the fields they edit.**
  Until now a draft was a full copy of the document, and Publish copied it
  back over the row. That is right for document-mode collections, which only
  the CMS writes. Table-backed collections usually share their table with
  other writers (pipelines, imports, SQL backfills), so publishing a week-old
  draft silently undid whatever those wrote in between. Now, for a collection
  with both `table` and `versions: { drafts: true }`:
  - a draft save records which fields differ from the live row
    (`_draftFields` in the version snapshot; empty-vs-null and object key
    order are not edits, same rule as compare, and an unticked checkbox over
    a NULL column is not an edit either, so "unknown" survives a publish);
  - draft reads (`findByID(…, { draft: true })`, the editor, previews) show
    the current row with those fields on top; with no open draft they show
    the row itself, not the last snapshot;
  - Publish writes only those fields plus `_status`, and validates the row as
    it will be after publishing.
  Partial draft saves (`PATCH /api/:collection/:id?draft=true`) accumulate;
  setting a field back to the live value drops it from the draft. Version
  history and Compare still store full snapshots. Restore still writes a whole
  snapshot back (an explicit choice). Drafts saved before 1.8.0 have no edit
  list and are treated as full copies. Document mode is unchanged.
- **Discard draft.** `cms.discardDraft(req, slug, id)` throws away the open
  draft: the live doc becomes the latest version again, nothing is written to
  the doc. The editor shows a "Discard draft" button (with a confirm) while
  there are unpublished changes. Every collection with drafts, not only table
  mode. Before, the only way out of a draft was restoring an old version.
- **Table mode with drafts needs a `_status` column** on the table (as
  before): `ALTER TABLE <t> ADD COLUMN _status TEXT NOT NULL DEFAULT 'published'`.
- **Index for version lookups.** The D1 adapter now creates
  `documents_parent ON documents (collection, json_extract(data, '$.parent'), created_at)`
  at init. Latest-version, history and prune queries filtered on the parent
  with a scan of every snapshot in the collection. On a large live database,
  run that `CREATE INDEX IF NOT EXISTS` yourself at a quiet moment first.
- `npm test` includes `test:drafts` (field-scoped drafts against the memory
  adapter; runs through `npx tsx`).

### Stub changes
- `routes/admin/[collection]/[id]/+page.server.ts`: new `discardDraft`
  action. `+page.svelte`: "Discard draft" button and its toast.
- `routes/admin/[collection]/[id]/+page.server.ts`: "Unpublished changes"
  also shows when a draft is pending over a published doc (in table mode the
  row's `updatedAt` moves with outside writes, so the timestamp test alone
  missed it). `npx highseam-init --check-stubs` lists the line.

## 1.7.5 — 2026-09-25 · compare ignores empty-vs-null, Esc closes the link popover

- **Compare versions no longer reports empty fields as changed.** Older
  snapshots store a cleared field as `""` (or `[]`), newer ones as `null` or
  no key, so a save could list "Published At, Updated on" as changed and the
  panel showed "— → —". `undefined`, `null`, `""` and `[]` now count as the
  same empty value, in both the list summaries (`changedFields`) and the
  panel (`diffDocs`). `0` and `false` are still values. Found on real data.
- **Esc closes the link popover wherever the focus is.** It only worked from
  the URL box, so a popover opened by clicking a link (the caret stays in the
  text) ignored Esc, and in full screen it held full screen open too, since
  full screen's Esc waits for the popover. One Esc now closes the popover; the
  next exits full screen.

No template changes: consumers only bump the package.

## 1.7.4 — 2026-09-25 · preview pane, full-screen editing, version compare, link editing, inline code toggle

- **Live preview is a proper pane.** With the preview open, the document page
  is two panes: the form, and the preview at a width you set by dragging the
  divider (or arrow keys on it; double-click resets), remembered per browser.
  A "Phone" toggle narrows the frame to 390px. Versions and media usage move
  under the form. Before, form, preview and versions shared one flex row: the
  preview started at 480px and grew, and the form's fixed 18rem meta column
  left the main fields a sliver. Toggling the preview no longer remounts the
  form, so unsaved edits survive it.
- **DocForm's meta column follows the form's width, not the viewport's**
  (measured with a size observer; under 48rem). Narrower than that, the meta
  panel sits on top as a one-line toggle listing its fields; it opens itself
  when a meta field has an error. Collapsed fields stay in the DOM and still
  submit. (Not a CSS container query: `container-type` contains layout, which
  traps `position: fixed` descendants such as the full-screen editors.)
- **Full-screen editing beside the preview.** Top-level richText and html
  fields get a ⤢ button: the editor fills the window left of the live
  preview (same width split), with Show/Hide preview and Done; Esc exits. It
  is restyled in place, never moved, so the form, autosave, ⌘S and the
  preview push keep working. State shared via `admin/editor-ui.svelte.js`.
- **The preview follows autosave.** DocForm fires `highseam:autosaved` after
  a draft autosave; the doc page reloads the preview (Mode A). PreviewBanner
  keeps the preview's scroll position across those reloads (sessionStorage,
  key `highseam:preview-scroll:<path>`).
  Consumers: re-copy `routes/admin/[collection]/[id]/+page.svelte` from
  `templates/` for the pane layout; DocForm's change comes with the package.
- **Compare versions.** The versions list shows which fields each save
  changed, and "Compare" opens a review panel (Sanity-style): every kept
  version on the left; on the right the selected version's changes field by
  field, against the save before it or against the latest. Text shows a word
  diff; richText and html a paragraph diff with the words marked inside
  changed paragraphs (blocks as one line: type + text fields; link URLs
  shown); other values before → after. Restore from the panel (confirms
  first). Snapshots load on demand from the new
  `admin/[collection]/[id]/versions` endpoint (signed in + update access),
  two at a time, cached. Diffing lives in `admin/version-diff.ts` (Myers,
  with a readability pass) and is unit-tested (`npm run test:diff`, now part
  of `npm test`). Consumers: re-copy the `[id]` route folder from
  `templates/` (page, page server, and the new `versions/+server.ts`).
- **Links in rich text can be edited and removed.** The link button used
  `window.prompt`, which always opened empty, so a link could never be seen,
  changed or removed. A popover in the editor now adds a link to the
  selection, or edits the link under the caret (⌘K, or click a link in the
  text): URL, new tab, nofollow, Open ↗, Remove link. Bare domains get
  `https://`; `javascript:` / `data:` are refused (the server strips them
  too). Works in list items; nested editors in block fields handle their own.
- **`</>` toggles.** It unwraps inline code the selection touches instead of
  only ever wrapping (⌘E). Bold, italic, strike, code and link buttons light
  up while the caret is inside that format.
- **HtmlInput's link prompt shows the current URL** (it opened empty); clear
  it to remove the link.

## 1.7.3 — 2026-09-25 · every block sub-field inside richText gets its editor

- **Block nodes inside a richText field: `embed`, `gallery`, `date` and tags
  (`json` with `admin.editor: 'tags'`) sub-fields get their editors**
  (EmbedInput, GalleryInput, a date input, TagsInput), as BlocksInput rows
  already did. They fell through to a text input, so a gallery block dropped
  into a body showed `[object Object],[object Object]` for its images, and
  typing in the box replaced the stored value with a string. Found on
  PawScapes' Gallery and "Video / social embed" rich-text blocks.
- **No text-input fallthrough for structured values.** A `blocks` or `json`
  sub-field, or any sub-field whose value is an object or array (a type added
  later), edits as JSON in a textarea, as in BlocksInput.

## 1.7.2 — 2026-09-18 · blocks inside richText get real editors

- **Block nodes inside a richText field: `richText`, `array` and `link`
  sub-fields get the real editors.** RichTextInput's block-node editor still
  rendered a richText sub-field as a textarea (the 1.7.1 fix only covered
  BlocksInput) and an `array` sub-field as a text input, so a `faq` block
  (items array) or a `sectionImage` block (nested body) dropped into a body
  could not be authored. Nested RichTextInput / BlocksInput / LinkInput in
  callback mode, same as inside `blocks` rows. Found on PawScapes when the
  landing `sectionImage` + `faq` blocks were allowed inside venue bodies
  (content splitting).
- **`richText` coercion recurses into block nodes' sub-fields** (as
  `array`/`blocks` already did): a nested richText is sanitized server-side
  (its inline HTML was passing through untouched), and nested arrays, links,
  embeds and galleries get their JSON-string / upgrade paths.

## 1.7.1 — 2026-09-16 · richText inside blocks

- **richText sub-fields inside `blocks` / `array` rows get the real editor.**
  BlocksInput rendered them as a plain textarea bound to the node array, so
  the form showed `[object Object],[object Object]` and a save wrote that
  string over the nodes. RichTextInput now takes `submitHidden`, `onChange`
  and `showLabel` like the other row-capable inputs and BlocksInput uses it;
  `galleryLayouts` is forwarded from DocForm → BlocksInput → nested rows.
  Found on PawScapes' destination landing sections (a `sectionImage` block
  with a `body` richText) the first time one was opened in the admin.
- **LinkInput no longer overflows inside a block row.** The collection
  select carried `w-full` from the shared input class and won the cascade
  over `w-auto`, shoving the relation picker outside the card. The select is
  `w-auto shrink-0` and the row wraps.

## 1.7.0 — 2026-08-14 · Wave 2

The link primitive plus rich-text ergonomics. Zero stub changes.

- **`link` field** — internal document reference OR external URL, one value,
  one picker: `{ doc: { collection, id } } | { url }`, optional `newTab`.
  Internal links are stored **by id and resolved at render**, so slug renames
  never break stored links — the no-redirects policy expressed as a field
  type; the internal-link rewrite migration this replaces should never need
  to run again. Declare `relationTo: ['pages', …]` to enable the internal
  picker (omit for URL-only fields). External urls accept http(s), mailto:,
  tel:, and site-relative paths — protocol-relative and javascript: are
  rejected. `linkHref(value, routes)` maps resolved targets to your URLs and
  returns null for unpopulated/dangling links (skip the anchor, don't render
  a dead '#'); `linkAttrs()` pairs `target="_blank"` with `rel="noopener"`.
  Usage scans (`referencedIds`/`findUsage`) count link references, and
  top-level link fields populate `doc.resolved` at depth ≥ 1.
  **Migration contract: raw href strings lift to `{ url }` — including
  inside blocks** (see below).
- **Coercion now recurses into blocks and array rows.** The upgrade paths
  (link/embed strings, gallery bare-id arrays) previously held only at the
  top level; the values they were written for live inside blocks. Caught by
  our own e2e before it half-landed on the consumer.
- **Slash-command insert.** Type `/` in an empty paragraph: a filterable
  menu of everything the + menu offers (headings, lists, image, gallery,
  embed, your components); type to filter, arrows + Enter, Escape closes.
- **Drag to reorder nodes.** Every rich-text node card grows a ⠿ handle;
  drop indicator shows the insertion point.

Known contract, unchanged from every ref type before it: values inside
blocks/array rows don't auto-populate — resolve refs at read (consumers
already do this for relationships in blocks). `linkHref` returning null for
unpopulated internal links is the graceful half of that contract.

Deliberately not shipped (Wave 2 had three items on the roadmap):
edit-inside-MediaPicker stays behind its trigger — no field report has shown
metadata-fixing-during-selection yet.

Stub changes: none.

## 1.6.0 — 2026-08-13 · Wave 1

The enhanced-fields wave, in the consumer-pressure-tested order: repeater
first (gallery rides it), then gallery, embed, and dedupe. Primitives, not
elements — see ROADMAP.md for what was deliberately not built.

- **The repeater.** `array` sub-fields inside blocks render as real
  add/remove/reorder rows — recursively — instead of a JSON textarea. Rows
  everywhere (blocks and arrays) now collapse to a one-line summary. Row
  add/remove/move correctly mark the form dirty (they're button clicks; no
  native input event fired before).
- **Tags chips editor.** `json` fields that are really string lists opt in
  with `admin: { editor: 'tags' }` — type, Enter adds, ✕ removes, Backspace
  eats the last chip. The hand-typed-JSON-array era ends. (Old JSON-string
  values parse on first edit.)
- **`gallery`** — field type and rich-text node. Ordered upload refs with
  per-item alt/caption overrides riding the `resolveMedia()` precedence;
  identity stays on the media doc. Editor: MediaPicker multi-add, focal-aware
  thumbs, ✎ Edit modal per item, reorder. Per-placement `layout` (from the
  new `media.galleryLayouts` registry — the node stores the NAME, your CSS
  owns the look; the reference renderer emits `data-layout`) and optional
  per-placement `aspect`. Populates like relationships: items gain a `doc`
  at depth ≥ 1. **Migration contract: bare id arrays are accepted and lifted
  to the item shape** — existing stored galleries survive their first save.
- **`embed`** — field type and rich-text node. Paste a URL; the server
  resolves it at save to `{ provider, embedId, title?, thumbUrl? }` via a
  provider registry. Core resolves **YouTube, Vimeo, and any provider you
  register with a fixed oEmbed endpoint — nothing else**; there is no oEmbed
  discovery on purpose (fetching arbitrary editor URLs server-side is an
  SSRF vector; a registry of fixed hosts isn't). Third-party HTML is never
  stored — renderers build iframes from the allowlist. Reference renderer:
  youtube-nocookie, click-to-load facade off the resolved poster frame,
  plain-link fallback for unresolved URLs (flagged loudly in the editor).
  Pasting a bare provider URL into an empty rich-text paragraph becomes an
  embed node. **Migration contract: raw URL strings lift to `{ url }`.**
  Resolution is best-effort: no network → provider + id still fill from URL
  parsing alone.
- **Upload dedupe (content hash).** Uploads carry a managed `contentHash`
  (SHA-256); identical bytes return the existing document (transient
  `_deduped: true` flag) instead of a second doc + storage key. Applies to
  `importMedia` too (new per-item action `'deduped'`) — but only when
  externalKey identity found nothing, and never overwriting provenance.
  Read access applies to the dedupe lookup, so an invisible doc can't leak
  through a hash hit. Opt out per collection: `upload: { dedupe: false }`.
  Table-backed upload collections need a `contentHash` column.

**Stub changes** (run `npx highseam-init --check-stubs` after upgrading):

- `src/routes/admin/[collection]/[id]/+page.server.ts` — load() also returns
  `galleryLayouts: cms.config.media?.galleryLayouts ?? []`.
- `src/routes/admin/[collection]/[id]/+page.svelte` — passes
  `galleryLayouts={data.galleryLayouts}` to `<DocForm>`.
- `src/routes/api/[collection]/import/+server.ts` — result type includes the
  `'deduped'` action.

## 1.5.2 — 2026-08-10

- **Upload sub-fields inside blocks get ✎ Edit… too.** 1.5.0 wired in-context
  media editing on upload fields and rich-text upload nodes but skipped
  upload sub-fields inside `blocks`/`array` rows (and inside rich-text block
  nodes). Now all picker surfaces offer the same edit modal. Patch-sized fix,
  shipped ahead of the roadmap queue on purpose.
- ROADMAP revised against the consumer pressure-test: Wave 1 resequenced
  (repeater first — gallery's editor is repeater machinery), migration
  standing rule (new node types accept-and-upgrade previously stored shapes),
  X dropped from core embed resolvers into the registry (our own argument,
  applied to our own list), upload dedupe (content hash) added to Wave 1,
  crop rect added to Wave 3 with its evidence acknowledged, link field's
  evidence status corrected, collection queries redesigned around a named
  registry.

Stub changes: none.

## 1.5.1 — 2026-08-10

QoL, from the first production day of 1.5.0: the aspect select was the one
control on an upload node whose effect an editor couldn't see until the page
rendered.

- **The node preview shows the crop the reader will get.** When
  `fields.aspect` is set, the upload node's thumbnail renders with the exact
  three properties the renderer emits — `aspect-ratio`, `object-fit: cover`,
  focal `object-position` — and re-renders the moment you change the select.
  Absent aspect = natural thumbnail, unchanged.
- **`RichTextRenderer` no longer falls back to filename for `alt`.** Missing
  alt now renders `alt=""` (decorative) instead of a screen reader announcing
  "IMG_2041.jpg". Filename remains a fine lightbox label and a poor caption;
  captions were already alt-only. (Adopted from the consumer's own renderer
  fix — if yours copies the old template, take the same rule.)

Stub changes: none.

## 1.5.0 — 2026-08-10

Media round 3, from a real editing session: in-context editing, honest
previews, per-placement presentation. The organizing principle stays clean —
the media doc is identity (bytes, focal point, metadata defaults); a
placement is presentation (how this one use renders).

- **In-context media editing.** Every image chip — upload fields and
  rich-text upload nodes — gets ✎ Edit…, opening the media doc's edit
  surface (focal point, aspect previews, alt/caption/credit/tags) in a modal
  over the doc you're editing. Fields come from the collection's own schema
  rendered with the same FieldInput as the full page — one editing surface,
  not a second, lesser form. Saves PATCH through the public API (access,
  hooks, validation all apply). The host form is untouched: modal inputs are
  namespaced so a host save can never pick them up (both venue and media
  declaring `tags` was live ammunition), input events stop at the modal
  boundary so host dirty-tracking never fires, and Cmd-S inside the modal
  saves the modal, not the doc under it. `→ media` full-page deep link stays.
- **Honest previews.** A selected image on an upload field now renders as an
  actual thumbnail (focal-aware, like every thumb since 1.3.0), not a
  filename pill — an editor placing photography sees the photograph. Full
  size is one click away (lightbox in the edit modal).
- **Per-placement aspect on rich-text upload nodes.** `fields.aspect` (ratio
  string; absent = natural — fully non-breaking) with a small select on the
  node card. The sanitizer whitelists it: parseable ratios only, everything
  else on `fields` is dropped. `RichTextRenderer` renders aspected uses with
  `aspect-ratio` + `object-fit: cover` steered by the doc's focal point;
  custom renderers should do the same.
- **One registry, scoped.** Placement vocabulary comes from the same
  `media.aspects` registry, via optional
  `contexts: ('preview' | 'placement')[]` per entry (absent = both). Crop
  strips and placement selects filter accordingly; the node stores the ratio
  string, so config choices stay reversible.

Deferred, on purpose: editing from inside the MediaPicker grid (modal-in-modal;
the chip covers the flow that had evidence) and placement aspect on upload
*fields* (their rendering is consumer layout; no field report yet).

**Stub changes** (run `npx highseam-init --check-stubs` after upgrading):

- `src/routes/api/[collection]/options/+server.ts` — `?schema=1` mode
  returning the collection's client field definitions (auth-gated). Without
  it, the edit modal opens with the image and focal picker but no metadata
  fields.

## 1.4.0 — 2026-08-08

Stub drift made detectable. 1.3.0 half-landed on its only production consumer:
the focal picker worked, but the aspect previews never appeared, because the
consumer's admin route stub predated the release and never passed
`mediaAspects` through. No error anywhere — config valid, install correct,
deploy green. Stubs are consumer-owned on purpose (that's what makes them
customisable); the gap was that drift was invisible.

- **`npx highseam-init --check-stubs`** diffs every consumer stub against the
  installed templates and reports, per file, the template lines your copy is
  missing. Your own customisations are never flagged — only absences. Exits
  non-zero on drift, so it can gate a deploy or run in CI after every
  `npm i highseam@latest`.
- **Dev-mode drift warning in the editor.** When a collection declares a
  `focalPoint` field but the admin route never passed `mediaAspects` (the
  prop is `undefined`, not `[]`), DocForm now `console.warn`s in dev with the
  exact stub, the exact line to add, and the `--check-stubs` pointer. Silent
  half-features are the worst kind of broken.
- **Changelog convention, starting retroactively with 1.3.0:** any release
  that touches a template stub names the file(s) under a "Stub changes"
  heading. If you scaffolded before that release, run `--check-stubs`.

Stub changes: none. (Both fixes live in the packaged library and CLI.)

## 1.3.0 — 2026-08-08

The media editor round, driven by a production field report: one original in
storage, art direction by focal point, zero variant uploads.

- **Focal-point picker.** Upload docs that declare a `focalPoint` field (json)
  now get a hotspot editor in place of the plain image preview — click or drag
  to place the point, Clear to remove. Writes through the normal form
  pipeline, so dirty tracking, autosave-draft, and Cmd-S all behave.
- **Aspect registry + live previews.** Declare the ratios your frontend
  actually renders in `media.aspects` (config), e.g.
  `{ name: 'card', ratio: '3:2' }`. The editor shows a live crop preview per
  aspect, steered by the focal point, so editors see every crop the moment
  they place the point. No registry → picker still works, no strips.
- **`mediaSrc(doc, { width, aspect | height, quality })`** builds Cloudflare
  Image Resizing URLs (`/cdn-cgi/image/…`) with `gravity` from the stored
  focal point. No dimensions → returns the original URL unchanged, so it's
  safe to adopt everywhere before enabling resizing on your zone. Plus
  `parseRatio()`, both exported from `highseam`.
- **Thumbnails honor the focal point everywhere** — admin gallery grid, the
  media picker modal, and relation-picker chips all crop toward the hotspot
  (`focalPoint` now surfaces on the options endpoint / `RelOption`).
- **Fixed: `highseam/themes/*.css` and `highseam/assets/*` imports.** The
  exports map rewrote every subpath to `dist/*.js`, breaking
  `highseam/themes/lodestone.css` and `highseam/assets/favicon.svg` for
  consumers. Non-JS assets now pass through untouched.
- README gotcha for harmless `UNRESOLVED_IMPORT` dep-scan noise on `$app/*`
  imports (silence with `optimizeDeps: { exclude: ['highseam'] }`).
- Starter config now ships a two-aspect registry as a worked example.

Deliberately not shipped: manual per-aspect crop rectangles. The hotspot
covers the aspect-cropping cases we have field evidence for; rects add a
storage schema and a four-handle UI we'd be guessing at. Send evidence.

**Stub changes** (added retroactively — run `npx highseam-init --check-stubs`
if you scaffolded before 1.3.0):

- `src/routes/admin/[collection]/[id]/+page.server.ts` — load() now returns
  `mediaAspects: cms.config.media?.aspects ?? []`.
- `src/routes/admin/[collection]/[id]/+page.svelte` — passes
  `mediaAspects={data.mediaAspects}` to `<DocForm>`.
- Starter `cms.config.ts` gained a `media.aspects` example (starter, not a
  stub — existing configs are unaffected).

## 1.2.1 — 2026-08-07 · security-adjacent fix, upgrade recommended

- **init now protects `.gitignore`.** The SvelteKit skeleton ignores `.env*`
  but not wrangler/highseam conventions, so a consumer could commit
  `.dev.vars` (your `CMS_SECRET`) and — worse, by default — `.data/`, the
  local dev store, which contains **user password hashes** and all content
  after the first dev session. `highseam-init` now appends `.data`,
  `.dev.vars*` and `!.dev.vars.example` to `.gitignore` (idempotent), and
  ships a `.dev.vars.example`.
- **If you scaffolded before 1.2.1:** add those three lines to `.gitignore`
  yourself. If a `.dev.vars` was ever committed, rotate `CMS_SECRET`
  (invalidates sessions + preview tokens; users just log in again). If
  `.data/` was ever pushed to a public repo, treat those user passwords as
  compromised and scrub the history.

Reported from the field by the highseam.com build. (The system works.)



## 1.2.0 — 2026-08-06

Out-of-the-box experience, audited cold and fixed. (First release informed by
walking the public-registry path as a stranger rather than by a field report.)

- **The quickstart no longer 500s.** Following the old init steps literally on
  a fresh SvelteKit app crashed the entire site on first `npm run dev` —
  Tailwind was a prerequisite hidden in a comment. `highseam-init` now wires
  the `@tailwindcss/vite` plugin into `vite.config` and imports the theme in
  your root layout automatically (when those files are recognizable; exact
  manual steps otherwise), detects your package manager, and prints the one
  REQUIRED install command as step 1 — not a footnote. Init leaves a running
  app or says precisely why not.
- **The starter config now shows the flagship.** It previously scaffolded
  users + a bare pages collection — no uploads, no blocks, no embeds, so the
  media system and block editor were invisible until you hand-wrote config.
  The starter is still three collections, but now: a `media` upload collection
  (with the metadata conventions pre-declared), and pages with a sidebar
  cover image, tabbed layout, and rich text carrying image embeds, page
  embeds, and a typed Callout block.
- **Empty states guide instead of shrug.** A pristine dashboard shows a
  three-step "First steps" card; unfiltered empty lists say "No pages yet —
  create the first one" instead of the filter-implying "No documents match".
- **The original theme has a name: `lodestone`.** A lode is a seam of ore; a
  lodestone is the miners' compass. A highseam theme is just a CSS token
  file — `highseam/themes/lodestone.css` ships as the canonical documented
  reference: copy, change values, import after `highseam.css`.



## 1.1.0 — 2026-08-05

Media provenance + import — designed against a real 8.4k-image mirror
pipeline rather than guessed.

- **`cms.importMedia()` + `POST /api/<collection>/import`.** Create-or-update
  keyed on importer-declared identity (`source.externalKey` by default —
  never URL equality, because signed origin URLs rot and re-mint differently
  for the same photo). JSON batches (≤50/call, per-item outcomes
  created/updated/unchanged/error + summary) for paced, resumable, idempotent
  runs; multipart mode for bytes+provenance in one call.
- **Adopt-in-place.** `storageKey` can reference an object that already
  exists in storage: a corpus backfill creates documents without moving a
  byte. Adopted keys are importer-owned — highseam never auto-deletes them
  (`_adopted` marker; replacing bytes through the CMS clears it).
- **Re-mint semantics.** Same `externalKey` with a new originUrl / new
  storage key (e.g. `.jpg` → `.webp`) updates the existing doc: identity and
  usage backlinks survive; no versions on media (replace is the point).
- **`firstUsedIn` is history.** Importer-settable at create, never silently
  overwritten afterwards; live usage stays computed (`findUsage`).
- **Provenance search + panel.** `source.externalKey`, `firstUsedIn.slug`
  and `firstUsedIn.title` join the picker's search fields when declared —
  find an image by the venue slug you remember. Media edit pages gain a
  "Used in N places" panel with backlinks, plus source / origin / first-used
  provenance and an importer-owned indicator.
- Importer timestamps: state them inside `source` (e.g. `mirroredAt`) —
  system `createdAt` remains the import-run date by design.



## 1.0.0 — 2026-08-04 · renamed to **highseam**

The project was previously published as `svelte-payload`. That name described
where it came from rather than what it is, and leaned on someone else's
trademark. It is now **highseam** — a config-driven CMS that runs at the edge
and can sit on top of the database you already have.

**Nothing in your data moves.** The `documents` table, collection slugs,
`_status`, version stores, globals, `_locks`, and every R2 key are keyed by
*your* collection slugs, never by the package name. Your `cms.config.ts` API
is unchanged. Your `/api/...` and `/admin/...` URLs are unchanged.

Migrating an existing app:

```sh
npm uninstall svelte-payload && npm i highseam
npx highseam-init --migrate      # add --dry-run to preview
```

The codemod rewrites imports, `svelte-payload.css` → `highseam.css`, the
Tailwind `@source` path, and `--sp-canvas` → `--hs-canvas` across `src/`.
Two things it can't do for you: the session cookie is now `hs_token`, so
everyone is logged out once; and if you re-copy stubs from `templates/` on
upgrade (recommended), do that as usual.

Renamed identifiers: `--sp-canvas` → `--hs-canvas`, `data-sp-theme` →
`data-hs-theme`, cookie `sp_token` → `hs_token`, bin `svelte-payload-init` →
`highseam-init`.

### Also in 1.0.0 — admin quality pass

- **The save bar is sticky and acknowledges the click.** It no longer scrolls
  out of reach on long forms, the pressed button shows a spinner and "Saving…"
  immediately instead of leaving you waiting for a toast, and both buttons
  disable during the request. An "Unsaved changes" hint sits alongside.
- **Validation errors can no longer hide.** With `groupsAs: 'tabs'`, an error
  on a field in an inactive tab was completely invisible — the save just
  appeared to do nothing. Tabs now show an error-count badge, the form jumps
  to the first tab containing an error, and the field is scrolled into view.



Engine (`dist/`, installed from the tarball) upgrades cleanly via `npm i`.
Scaffolded route stubs are ejected at init time and do NOT auto-update —
re-run templates by hand if a release notes a stub change.

## 0.6.0 — 2026-08-04

Media system v2, part one: finding images, and describing them once.

- **Modal media browser.** Upload fields now open a real library: thumbnail
  grid, search-as-you-type, mime/unused filters, sort, paging, keyboard
  traversal (arrows + enter), and upload-from-inside-the-modal. Nothing is
  loaded until you open it, so it doesn't care how large the library is.
  Ordinary relationships keep the lightweight inline typeahead — the right
  tool for a short list.
- **One endpoint grew rather than a new one appearing.**
  `/api/<collection>/options` now supports `page`/`limit` (returning
  `totalDocs`/`totalPages`), `mime`, `unused`, `sort`, and — for upload
  collections — OR-matching across `filename`, `alt`, `caption`, `credit`,
  `tags` and `source.originUrl`. `Where` is AND-only, so the OR runs as
  parallel access-checked queries merged by id.
- **Media metadata by convention, not injection.** If your upload collection
  declares `alt` / `caption` / `credit` / `tags` / `focalPoint`, they become
  the inherited defaults; if it doesn't, nothing changes. The framework never
  forces a schema on your media collection.
- **`resolveMedia(doc, overrides)`** in core so every renderer resolves
  inheritance identically: image metadata as the default, per-use overrides on
  top, `undefined` meaning inherit and `''` meaning "deliberately empty".
  Ships with `focalObjectPosition()` — honours a hotspot through plain CSS
  `object-fit: cover`, no transform layer required.
- **Usage scanning:** `cms.referencedIds(slug)` and `cms.findUsage(slug, id)`,
  covering direct relationship/upload fields *and* rich-text embeds. Computed
  on demand (O(collections), not O(documents)) rather than as a maintained
  index — always correct, no write-path complexity. Powers the `unused` filter
  and, later, safe-delete warnings.
- Tests: `npm test` (richtext split + media inheritance, 46 assertions).

## 0.5.1 — 2026-08-04

Media UX, and one consistency pull-back.

- **Inline upload from the field.** Upload fields now take a file directly —
  choose or drag-drop — creating the document and selecting it, instead of
  making you leave for the media collection and come back. It POSTs multipart
  to the collection's own create endpoint, so access control, mime/size limits
  and hooks apply exactly as they do for a normal create. No bespoke upload
  route. Works in plain fields, rich-text embeds, and block sub-fields.
- **Media collections render as a gallery.** Collections with `upload: true`
  get a thumbnail grid in the admin list instead of a table of filenames,
  with select-to-bulk still available. Non-upload collections are unchanged.
- **Pull-back: one picker everywhere.** `BlocksInput` was the last editor
  still using a plain `<select>` for relationships (and had grown a bespoke
  upload preview on top of it). It now uses `RelationPicker` like the other
  two — deleting the special case and gaining search, async lookup, chips and
  thumbnails for free.
- **Actionable storage error.** "No file storage configured" now names the
  missing R2 binding and the command to create the bucket, instead of being a
  bare 500. The demo `wrangler.toml` ships the R2 binding uncommented —
  `wrangler dev` simulates it locally with no remote bucket.

## 0.5.0 — 2026-07-25

Post-paste reformatting in the rich text editor. 0.4.1 made paste produce
correct nodes; this makes the resulting block structure editable, which is the
other half of the paste-then-reformat loop.

- **Split on Enter.** Enter in a text node splits it at the caret; the tail
  becomes a new paragraph and the caret follows it. Shift+Enter still inserts
  a `<br>`. Implemented with `Range.extractContents()`, so inline markup is
  closed and reopened correctly rather than sliced mid-tag.
- **Merge on Backspace at node start.** Joins into the previous text node with
  the caret at the join point. Embeds (upload / relationship / block /
  divider) are never concatenated into — backspace on an empty node removes
  that node, and a non-empty one is left alone.
- **Selection-aware block type.** New Text / H2 / H3 / ❝ toolbar buttons. With
  a collapsed caret they retype the whole node (as before); with a sub-range
  selected they split the node into before / selected / after and apply the
  type to the middle. "Select `The rules.` → H2" now does the obvious thing
  instead of promoting the entire paragraph.
- **Empty-inline pruning.** `extractContents()` leaves an empty `<strong></strong>`
  shell on the far side of a cut; new `pruneEmptyInline()` (exported from
  core) strips those so they don't accumulate across splits.
- **Markdown input rules** on an otherwise-empty paragraph: `## `, `### `,
  `> `, `- `/`* `, `1. `, `---`. They only fire when the marker is all that's
  been typed, so they can't eat existing content.
- **Keyboard:** ⌘/Ctrl+⌥+1/2/3 → Text/H2/H3 on the focused node;
  ⌘/Ctrl+Shift+V pastes as plain text, discarding source markup.
- **Add buttons insert after the focused node** instead of always appending.
- Tests: `npm run test:richtext` (jsdom) covers split inside `<strong>`,
  across an `<a>` with attributes, at node start/end, the three-way selection
  split, merge join points, and empty detection.
- No config or stub API changes; pure engine upgrade.

## 0.4.0 — 2026-06-13

Consumer-migration hardening (from a real 8.4k-row adoption).

- **Fix: consumer Tailwind now scans the shipped admin.** The `svelte-payload.css`
  stub carries `@source "../node_modules/svelte-payload/dist"` — without it,
  utilities used only inside packaged components (tab strips, grids, the
  relation picker) never generate and the admin layout collapses. Add this
  line if you're upgrading an app scaffolded before 0.4.0.
- **Fix: SEO attributes survive an `html`-field save.** The sanitizer now
  keeps a `rel` whitelist (nofollow / noopener / noreferrer / sponsored / ugc)
  and `target="_blank"` (force-adding noopener), instead of collapsing every
  link to `rel="noopener"`. Applies to both `html` fields and rich-text inline
  links. `javascript:`/`data:` hrefs are still dropped.
- **Async relationship search** — new `/api/<collection>/options?q=&ids=`
  endpoint (access-checked); the picker debounce-fetches matches instead of
  requiring every row preloaded, so relationships/uploads to large
  (table-backed, 8k-row) collections scale. The searchable picker now also
  drives rich-text upload/relationship embeds and block sub-fields (previously
  plain `<select>`s over preloaded options).
- **Toast store renamed** `toasts.svelte.ts` → `toast-store.svelte.ts` to
  remove the case-insensitive twin of `Toasts.svelte` entirely (belt-and-
  suspenders over the 0.3.2 `.js` fix).
- Stub changes: `svelte-payload.css` (the `@source`), plus the picker/embeds
  ride the packaged `dist` (no stub edit needed). Re-copy `svelte-payload.css`
  from `templates/` on upgrade.

## 0.3.2 — 2026-06-13

Packaging bugfix (thanks to a consumer report).

- **Fix: case-insensitive self-import in the packaged `dist`.** The toast
  runes module `toasts.svelte.ts` compiles to `toasts.svelte.js` and sits
  beside the `Toasts.svelte` component. Importing it extensionless
  (`./toasts.svelte`) case-insensitively resolves to `Toasts.svelte` itself on
  macOS/Windows, breaking every consumer — it only surfaced in the built
  package, since dev-mode resolution probes `.ts` before the ambiguous exact
  match. Now imported as `./toasts.svelte.js` (and the edit-stub template
  emits `svelte-payload/admin/toasts.svelte.js`). The template builder no
  longer double-appends `.js` to specifiers that already carry it.

## 0.3.1 — 2026-06-13

Editing-loop polish (no new systems — tightening the daily experience).

- **Searchable reference picker** — relationship/upload fields now use a
  type-to-filter picker with removable chips (single + hasMany), replacing the
  raw `<select multiple>`. Filters the loaded option list client-side, so it's
  fine against large targets. Image options show thumbnails.
- **Toasts + action UX** — a toast system replaces inline save banners;
  document actions show an inline spinner while running, honor the `confirm`
  flag, disable during the request, and surface the returned message as a
  toast (then refresh the doc + preview).
- **Unsaved-changes guard + ⌘/Ctrl-S** — the edit form tracks dirty state and
  warns before in-app navigation or tab close; Cmd/Ctrl-S saves. The guard
  re-arms after each save.
- No config or stub API changes; pure engine (`dist/`) upgrade. Re-copy the
  edit stub only if you want the toast-based save feedback.

## 0.3.0 — 2026-06-12

Live preview, theming, and directory-scale admin (8k-row feedback, round 2).

- **Live Preview** — `admin.preview.url(doc, token)` on a collection. The
  admin mints a short-lived HS256 token (your `CMS_SECRET`) and shows a
  resizable preview iframe beside the form: reloads on save (Mode A) and
  postMessages the in-progress doc as you type (Mode B). New front-end export
  **`svelte-payload/preview`** (`verifyPreviewToken`, `onPreviewData`,
  `isPreviewing`) + **`svelte-payload/PreviewBanner.svelte`** — wire the
  public site in ~10 lines. `src/routes/preview/venues/[id]` is a reference
  implementation.
- **Theming** — `admin.theme: 'light' | 'dark' | 'system'` (default system).
  All colors are overridable `--color-*` tokens; the editor canvas is its own
  `--sp-canvas` token so it can stay "paper" in a dark shell — or not.
- **Tabs + sidebar** — `admin.groupsAs: 'tabs' | 'sections'`; per-field
  `admin.position: 'sidebar'` for a meta column.
- **Faceted filters** — `admin.filters: ['suburb', 'dog_friendly', ...]`
  renders combinable controls (select / yes-no / has-content / contains) that
  build `where` queries (straight SQL in table mode), with URL-synced state.
- **Bulk actions** — row select → bulk publish / unpublish / delete, and bulk
  **run a document action** (e.g. enrich 50 rows).
- **Image-preview fields** (`admin.preview: 'image'`), per-doc "Open on site"
  link, `upload hasMany` galleries.
- Stub change: list + edit page stubs gained filters/bulk/preview — re-copy
  from `templates/` to pick them up in an existing app.

## 0.2.0 — 2026-06-12

Adoption feedback release (driven by a real 8,400-row deployment).

- **Field grouping** — `admin.group: 'Details'` on any field renders it in a
  collapsible section; ungrouped fields stay on top. Tames wide table-backed
  edit forms.
- **Custom document actions** — `admin.actions: [{ label, url, confirm? }]`
  on a collection renders buttons on the edit page that POST
  `{ collection, id }` to your endpoint (e.g. "Generate with AI").
- **Friendly D1 table errors** — `no such table` / `no such column` on
  table-backed collections now explain the local-vs-remote D1 situation and
  the wrangler seed command instead of dumping a SQLite stack.
- **`defineGlobal()`** helper for config symmetry with `defineCollection()`.
- **`upload` fields support `hasMany`** — image galleries on one field
  (multi-select in admin, array population in APIs).
- **Breaking (custom adapters only):** `DatabaseAdapter.init` receives
  `AdapterStoreInfo[]` instead of `string[]` (carried over from 0.1.x
  table-mode work; no change needed unless you wrote your own adapter).
- Stub change: `admin/[collection]/[id]/+page.svelte` gained action buttons —
  re-copy from templates if you want them in an existing app.

## 0.1.0 — 2026-06-10/11

Initial release: config-driven collections; generated REST + GraphQL + admin;
auth (sessions + API keys); access control (boolean or query constraints);
hooks; drafts & versions (publish/unpublish/restore/prune, autosave,
scheduled publishing); blocks; structured rich text with embedded components
(+ XSS-safe sanitizer + renderer); HTML fields; media/uploads (fs + R2);
globals; localization; document locking; plugins (config transforms);
generated TS types; table-backed collections (D1 column-per-field);
packaging + `svelte-payload-init` scaffolder.

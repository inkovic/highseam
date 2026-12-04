<script lang="ts">
	/**
	 * The admin frame: sidebar, small-screen drawer, ⌘K palette, theme switch,
	 * toasts (1.9.0).
	 *
	 * It lives in the package so the layout route stub stays a few lines and
	 * the frame improves with `npm update` instead of a hand port:
	 *
	 *   <AdminShell {data}>{@render children()}</AdminShell>
	 *
	 * `data` is what the stub's +layout.server.ts returns. Signed out (login,
	 * first user) it renders the page centred, with no frame.
	 */
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import type { Snippet } from 'svelte';
	import { DEV } from 'esm-env';
	import CommandPalette from './CommandPalette.svelte';
	import Toasts from './Toasts.svelte';

	type Theme = 'system' | 'light' | 'dark';
	interface ShellData {
		user?: Record<string, unknown> | null;
		title?: string;
		theme?: string;
		collections?: { slug: string; labels: { singular: string; plural: string }; upload?: boolean }[];
		globals?: { slug: string; label: string }[];
	}

	let { data, children }: { data: ShellData; children: Snippet } = $props();

	const title = $derived(data.title ?? 'highseam');
	const collections = $derived(data.collections ?? []);
	const globals = $derived(data.globals ?? []);

	function isActive(slug: string): boolean {
		const p = page.url.pathname;
		return p === `/admin/${slug}` || p.startsWith(`/admin/${slug}/`);
	}

	// --- theme: the config's choice, unless this browser picked its own ---
	const THEMES: Theme[] = ['system', 'light', 'dark'];
	const asTheme = (v: unknown): Theme | null => (THEMES.includes(v as Theme) ? (v as Theme) : null);
	let picked = $state<Theme | null>(null);
	const theme = $derived<Theme>(picked ?? asTheme(data.theme) ?? 'system');
	$effect(() => {
		// A stub older than 1.9.0 does not read the cookie on the server; pick
		// it up here so the choice still holds after a reload.
		const m = document.cookie.match(/(?:^|;\s*)hs_theme=(\w+)/);
		const saved = asTheme(m?.[1]);
		if (saved && saved !== theme) picked = saved;
	});
	function cycleTheme() {
		const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
		picked = next;
		document.cookie = `hs_theme=${next}; path=/; max-age=31536000; samesite=lax`;
	}
	const themeLabel = $derived(theme === 'system' ? 'System' : theme === 'light' ? 'Light' : 'Dark');

	// --- small screens: the sidebar is a drawer ---
	let navOpen = $state(false);
	afterNavigate(() => {
		navOpen = false;
	});

	let paletteOpen = $state(false);
	let isMac = $state(false);
	$effect(() => {
		isMac = /Mac|iPhone|iPad/.test(navigator.platform ?? '');
	});

	// Stylesheet check (dev only). An app with its own Tailwind stylesheet runs
	// two Tailwind builds once highseam.css is added, and only highseam.css
	// scans this package up front. Seen on the first dev page load of a fresh
	// SvelteKit 3 app: the app's sheet, loaded later, did not have this
	// package's responsive classes yet, so its base class (`hidden`) beat the
	// one used here (`md:block`). The frame's layout is in the style block below so it cannot
	// break that way, but the other admin components can; say how to fix it.
	let probe: HTMLSpanElement | undefined = $state();
	$effect(() => {
		if (!DEV || !probe || !window.matchMedia('(min-width: 768px)').matches) return;
		if (getComputedStyle(probe).display !== 'none') return;
		console.warn(
			'[highseam] Your own Tailwind stylesheet is overriding responsive classes in the admin components ' +
				'(two Tailwind builds, and only highseam.css scans the package). Add this line to your stylesheet, ' +
				'after its @import "tailwindcss":\n\n    @source "../node_modules/highseam/dist";\n\n' +
				'(path relative to that file). `npx highseam-init` does it for you.'
		);
	});

	const linkClass = (on: boolean) =>
		`block rounded-(--radius) px-3 py-2 text-sm transition-colors ${
			on ? 'bg-(--color-elevate-2) font-medium text-(--color-primary)' : 'text-(--color-fg) hover:bg-(--color-elevate-2)'
		}`;
</script>

<svelte:head>
	<title>{title} — Admin</title>
</svelte:head>

<div data-hs-theme={theme} class="min-h-screen bg-(--color-bg) text-(--color-fg)">
	<Toasts />
	{#if data.user}
		<CommandPalette bind:open={paletteOpen} {collections} {globals} />

		<!-- Small screens: a top bar; the sidebar slides in over the page. -->
		<header class="hs-top items-center gap-3 border-b border-(--color-border) bg-(--color-elevate) px-3 py-2.5">
			<button
				type="button"
				onclick={() => (navOpen = true)}
				aria-label="Open menu"
				aria-expanded={navOpen}
				class="rounded-(--radius) p-1.5 text-(--color-fg) hover:bg-(--color-elevate-2)"
			>
				<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
			</button>
			<a href="/admin" class="flex min-w-0 items-center gap-2">
				<span class="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-(--color-primary)"></span>
				<span class="truncate font-semibold tracking-tight">{title}</span>
			</a>
			<button
				type="button"
				onclick={() => (paletteOpen = true)}
				aria-label="Search"
				class="ml-auto rounded-(--radius) p-1.5 text-(--color-muted) hover:bg-(--color-elevate-2) hover:text-(--color-fg)"
			>
				<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
			</button>
		</header>
		{#if navOpen}
			<button type="button" class="hs-backdrop cursor-default bg-black/40" aria-label="Close menu" onclick={() => (navOpen = false)}></button>
		{/if}

		<div class="hs-frame">
			<!-- No transform on this or any ancestor of <main>: the full-screen
			     editors are position: fixed and must resolve against the window. -->
			<aside class="hs-side border-r border-(--color-border) bg-(--color-elevate)" class:open={navOpen}>
				<a href="/admin" class="flex items-center gap-2 border-b border-(--color-border) px-5 py-4">
					<span class="inline-block h-2.5 w-2.5 rounded-full bg-(--color-primary)"></span>
					<span class="truncate font-semibold tracking-tight">{title}</span>
				</a>
				<div class="px-3 pt-3">
					<button
						type="button"
						onclick={() => {
							navOpen = false;
							paletteOpen = true;
						}}
						class="flex w-full items-center gap-2 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-1.5 text-left text-sm text-(--color-muted) hover:border-(--color-primary) hover:text-(--color-fg)"
					>
						<svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
						<span class="flex-1">Jump to…</span>
						<kbd class="rounded border border-(--color-border) px-1 text-[10px]">{isMac ? '⌘' : 'Ctrl '}K</kbd>
					</button>
				</div>
				<nav class="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-3" aria-label="Admin">
					<p class="px-2 pt-2 pb-1 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">Collections</p>
					{#each collections as col (col.slug)}
						<a href="/admin/{col.slug}" aria-current={isActive(col.slug) ? 'page' : undefined} class={linkClass(isActive(col.slug))}>
							{col.labels.plural}
						</a>
					{/each}
					{#if globals.length > 0}
						<p class="px-2 pt-4 pb-1 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">Globals</p>
						{#each globals as g (g.slug)}
							<a
								href="/admin/globals/{g.slug}"
								aria-current={isActive(`globals/${g.slug}`) ? 'page' : undefined}
								class={linkClass(isActive(`globals/${g.slug}`))}
							>
								{g.label}
							</a>
						{/each}
					{/if}
				</nav>
				<div class="space-y-2 border-t border-(--color-border) p-3">
					<p class="truncate px-2 text-xs text-(--color-muted)" title={String(data.user.email ?? '')}>{data.user.email}</p>
					<div class="flex gap-2">
						<button
							type="button"
							onclick={cycleTheme}
							title="Theme: {themeLabel}. Click to change."
							aria-label="Theme: {themeLabel}. Click to change."
							class="flex items-center gap-1.5 rounded-(--radius) border border-(--color-border) px-2.5 py-1.5 text-sm text-(--color-muted) hover:text-(--color-fg)"
						>
							{#if theme === 'light'}
								<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
							{:else if theme === 'dark'}
								<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
							{:else}
								<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
							{/if}
							<span class="text-xs">{themeLabel}</span>
						</button>
						<form method="POST" action="/admin/logout" class="flex-1">
							<button class="w-full rounded-(--radius) border border-(--color-border) px-3 py-1.5 text-left text-sm text-(--color-muted) hover:text-(--color-fg)">
								Log out
							</button>
						</form>
					</div>
				</div>
			</aside>
			<main class="hs-main">
				{@render children()}
			</main>
		</div>
		<!-- Dev-only probe for the two-stylesheet problem (see the effect above). -->
		{#if DEV}<span bind:this={probe} class="hidden md:block" aria-hidden="true"></span>{/if}
	{:else}
		<main class="flex min-h-screen items-center justify-center p-6">
			{@render children()}
		</main>
	{/if}
</div>

<style>
	/* The frame's own layout is plain CSS, not responsive utility classes: an
	   app's second Tailwind stylesheet can override those (see the probe in
	   the script), and a frame with no sidebar is not a failure to risk. */
	.hs-top {
		display: flex;
		position: sticky;
		top: 0;
		z-index: 30;
	}
	.hs-backdrop {
		position: fixed;
		inset: 0;
		z-index: 40;
	}
	.hs-side {
		display: none;
		flex-direction: column;
		position: fixed;
		top: 0;
		bottom: 0;
		left: 0;
		z-index: 50;
		width: 16rem;
	}
	.hs-side.open {
		display: flex;
	}
	.hs-main {
		min-width: 0;
		flex: 1 1 0%;
		padding: 1rem;
	}
	@media (min-width: 768px) {
		.hs-frame {
			display: flex;
		}
		.hs-top,
		.hs-backdrop {
			display: none;
		}
		.hs-side,
		.hs-side.open {
			display: flex;
			position: sticky;
			z-index: auto;
			width: 15rem;
			height: 100vh;
			flex-shrink: 0;
		}
		.hs-main {
			padding: 2rem;
		}
	}
</style>

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

// First-screen layout: the item list must start near the top of a 375px-wide
// phone. Controls share two rows, the demo notice is a small pill, and the
// totals sit below the list. These checks read the source, so the layout is
// pinned without a browser; the screenshot check lives in the UI review.
const page = fs.readFileSync(path.join(__dirname, '..', 'src/app/page.tsx'), 'utf8');

test('type and status filters share one row: the category tabs and one status select', () => {
  assert.match(page, /className="flex items-center gap-2"\s*>\s*\n\s*<div className="tracking-tabs-rail min-w-0 flex-1">/);
  assert.match(page, /<select\s+id="tracking-status-filter"/);
  assert.doesNotMatch(page, /All Status/, 'the six status buttons are replaced by one select');
  assert.match(page, /<option value="all">All status<\/option>/);
});

test('status select keeps every status and keeps its analytics event', () => {
  assert.match(page, /Object\.entries\(TrackingStatus\)\.map\(\(\[_key, value\]\) => \(\s*<option key=\{value\} value=\{value\}>/);
  assert.match(page, /setSelectedStatus\(e\.target\.value as TrackingStatus \| 'all'\)\s*\n\s*analytics\.track\('collection_filtered', \{ filter: 'status' \}\)/);
  assert.match(page, /<label htmlFor="tracking-status-filter" className="sr-only">Filter by status<\/label>/);
});

test('favourites toggle keeps its name and announces its pressed state', () => {
  assert.match(page, /aria-pressed=\{showFavoritesOnly\}/);
  assert.match(page, /<span className="sr-only sm:not-sr-only">Favorites only<\/span>/);
});

test('demo or sync notice is a compact disclosure; a sync problem opens by itself', () => {
  assert.match(page, /<div role="status" className="mb-4">/);
  assert.match(page, /<details open=\{!isDemoMode\}/);
  assert.match(page, /<summary[^>]*>\s*\n\s*<span className="size-2/);
  assert.doesNotMatch(page, /tracking-console-notice mb-6/);
});

test('totals come after the item list, not above it', () => {
  const list = page.indexOf('id="tracking-results"');
  const totals = page.indexOf('aria-label="Collection totals"');
  assert.ok(list > 0 && totals > 0, 'both regions exist');
  assert.ok(totals > list, 'stats render below the list');
  assert.ok(page.indexOf('Favorites</CardDescription>') > totals, 'all four totals are in the section below the list');
});

test('header and main use tighter padding on phones', () => {
  assert.match(page, /container mx-auto px-4 py-3 sm:py-4/);
  assert.match(page, /<main id="main-content" className="container mx-auto px-4 py-4 sm:py-8">/);
});

test('header button names what it adds, in normal case', () => {
  assert.match(page, /<Plus className="w-5 h-5 mr-2" \/>\s*\n\s*Add item\n/);
  assert.doesNotMatch(page, /Add signal/i, 'no internal word on the add button');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src/app/globals.css'), 'utf8');
  const header = css.match(/\.tracking-console-header button \{[^}]*\}/)[0];
  assert.doesNotMatch(header, /text-transform:\s*uppercase/, 'header buttons keep their normal case');
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  manilaMonthDay,
  normalizeSeasonSetting,
  resolveSeason,
  seasonForDate,
  SEASON_SETTINGS,
} from '../src/components/seasonal/seasons.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** Noon in Manila on the given calendar date (04:00 UTC). */
const manila = (iso: string) => new Date(`${iso}T04:00:00Z`);

test('auto season follows the Philippine calendar', () => {
  assert.equal(seasonForDate(manila('2026-08-31')), 'fall');
  assert.equal(seasonForDate(manila('2026-09-01')), 'winter');
  assert.equal(seasonForDate(manila('2026-12-25')), 'winter');
  assert.equal(seasonForDate(manila('2027-01-06')), 'winter');
  assert.equal(seasonForDate(manila('2027-01-07')), 'spring');
  assert.equal(seasonForDate(manila('2027-02-28')), 'spring');
  assert.equal(seasonForDate(manila('2028-02-29')), 'spring');
  assert.equal(seasonForDate(manila('2027-03-01')), 'summer');
  assert.equal(seasonForDate(manila('2027-05-31')), 'summer');
  assert.equal(seasonForDate(manila('2027-06-01')), 'fall');
});

test('auto season uses the Manila date, not UTC', () => {
  // 17:00 UTC on August 31 is already 01:00 on September 1 in Manila.
  assert.deepEqual(manilaMonthDay(new Date('2026-08-31T17:00:00Z')), { month: 9, day: 1 });
  assert.equal(seasonForDate(new Date('2026-08-31T17:00:00Z')), 'winter');
  // 15:59 UTC on January 6 is still January 6 in Manila; 16:00 UTC is January 7.
  assert.equal(seasonForDate(new Date('2027-01-06T15:59:00Z')), 'winter');
  assert.equal(seasonForDate(new Date('2027-01-06T16:00:00Z')), 'spring');
});

test('manual, auto and off settings resolve as chosen', () => {
  const december = manila('2026-12-06');
  assert.equal(resolveSeason('off', december), null);
  assert.equal(resolveSeason('auto', december), 'winter');
  assert.equal(resolveSeason('summer', december), 'summer');
  assert.equal(resolveSeason('fall', december), 'fall');
  assert.equal(resolveSeason('spring', december), 'spring');
  assert.equal(resolveSeason('winter', manila('2027-04-01')), 'winter');
});

test('unknown stored or fetched values fall back to auto', () => {
  for (const setting of SEASON_SETTINGS) assert.equal(normalizeSeasonSetting(setting), setting);
  assert.equal(normalizeSeasonSetting('monsoon'), 'auto');
  assert.equal(normalizeSeasonSetting(null), 'auto');
  assert.equal(normalizeSeasonSetting(3), 'auto');
});

test('the migration allows exactly the settings the frontend knows', () => {
  const migration = read('supabase/migrations/20261206063301_site_season_settings.sql');
  const allowed = /CHECK \(season IN \(([^)]+)\)\)/.exec(migration)?.[1];
  assert.ok(allowed, 'the season column has a CHECK list');
  const values = allowed.split(',').map(value => value.trim().replace(/'/g, ''));
  assert.deepEqual([...values].sort(), [...SEASON_SETTINGS].sort());
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /GRANT UPDATE \(season\) ON public\.site_season_settings TO authenticated;/);
  assert.match(migration, /USING \(\(SELECT public\.get_user_role\(\)\) = 'devcom_head'\)/);
  assert.match(migration, /WITH CHECK \(\(SELECT public\.get_user_role\(\)\) = 'devcom_head'\)/);
  assert.doesNotMatch(migration, /SECURITY DEFINER/);
});

test('seasonal decorations: public pages only, lazy, light and accessible', () => {
  const app = read('src/App.tsx');
  const navBar = read('src/components/NavBar.tsx');
  const hero = read('src/components/Hero.tsx');
  const layer = read('src/components/seasonal/SeasonalLayer.tsx');
  const store = read('src/components/seasonal/seasonStore.ts');
  const field = read('src/components/seasonal/ParticleField.tsx');
  const garland = read('src/components/seasonal/Garland.tsx');
  const heroDecor = read('src/components/seasonal/HeroSeasonal.tsx');
  const toggle = read('src/components/seasonal/SeasonEffectsToggle.tsx');
  const css = read('src/index.css');

  // Mounted in the public shell, never in the admin console.
  assert.match(app, /<SeasonalOverlay \/>/);
  assert.match(navBar, /<SeasonalGarland \/>/);
  assert.match(navBar, /<SeasonEffectsToggle /);
  assert.match(hero, /<SeasonalHeroDecor \/>/);
  for (const path of ['src/admin/AdminApp.tsx', 'src/admin/sections/SettingsRoles.tsx', 'src/admin/components/SeasonalThemePanel.tsx']) {
    assert.doesNotMatch(read(path), /SeasonalLayer|ParticleField|Garland|HeroSeasonal/, `${path} does not mount decorations`);
  }

  // The drawings load lazily, only when a season is on.
  assert.match(layer, /lazy\(\(\) => import\('\.\/ParticleField'\)\)/);
  assert.match(layer, /lazy\(\(\) => import\('\.\/Garland'\)\)/);
  assert.match(layer, /lazy\(\(\) => import\('\.\/HeroSeasonal'\)\)/);
  assert.match(layer, /if \(!season \|\| !animate\) return null;/);

  // One small request per visit, one column, 'auto' when the table cannot answer.
  assert.match(store, /\.from\('site_season_settings'\)/);
  assert.match(store, /\.select\('season'\)/);
  assert.doesNotMatch(store, /select\('\*'\)/);
  assert.match(store, /if \(inFlight\) return inFlight;/);
  assert.match(store, /return currentSeasonSetting\(\);/);
  assert.match(store, /prefers-reduced-motion: reduce/);
  assert.match(store, /ccis:season-effects:off/);

  // The canvas never takes a click, is hidden from assistive tech, and sleeps in hidden tabs.
  assert.match(field, /aria-hidden="true"/);
  assert.match(field, /pointer-events-none fixed inset-0/);
  assert.match(field, /visibilitychange/);
  assert.match(field, /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/);
  assert.match(field, /cancelAnimationFrame/);
  assert.match(garland, /aria-hidden="true"/);
  assert.match(garland, /pointer-events-none absolute inset-x-0 top-full/);
  assert.match(heroDecor, /aria-hidden="true"/);
  assert.match(heroDecor, /pointer-events-none absolute inset-0/);

  // The visitor switch is a labelled toggle.
  assert.match(toggle, /aria-pressed=\{!effectsOff\}/);
  assert.match(toggle, /aria-label="Seasonal effects"/);

  // Reduced motion stops every seasonal animation and hides the sleigh.
  assert.match(css, /\.animate-twinkle, \.animate-sway, \.animate-spin-slow \{ animation: none; \}/);
  assert.match(css, /\.animate-sleigh \{ animation: none; display: none; \}/);
  assert.match(css, /html\[data-booting\] \.seasonal-canvas \{ opacity: 0; \}/);

  // No image files: every drawing is inline SVG or canvas.
  for (const source of [field, garland, heroDecor, read('src/components/seasonal/art/Parol.tsx'), read('src/components/seasonal/art/SantaSleigh.tsx'), read('src/components/seasonal/art/Snowman.tsx'), read('src/components/seasonal/art/SeasonAccents.tsx')]) {
    assert.doesNotMatch(source, /<img|\.webp|\.png|\.jpe?g|\.gif/);
  }
});

test('admin: the DevCom Head picks the season in Settings', () => {
  const settings = read('src/admin/sections/SettingsRoles.tsx');
  const panel = read('src/admin/components/SeasonalThemePanel.tsx');
  const roleAccess = read('src/admin/roleAccess.ts');

  assert.match(settings, /type Tab = 'roles' \| 'theme' \| 'season' \| 'photos';/);
  assert.match(settings, /\{tab === 'season' && <SeasonalThemePanel \/>\}/);
  assert.match(roleAccess, /settings: \['devcom_head'\]/);
  assert.match(panel, /\.update\(\{ season: selected \}\)/);
  assert.match(panel, /\.eq\('id', 1\)/);
  assert.match(panel, /setSeasonSettingCache\(row\.season\)/);
  assert.match(panel, /type="radio"/);
  assert.doesNotMatch(panel, /\.insert\(|\.delete\(\)/, 'the one row is fixed');
});

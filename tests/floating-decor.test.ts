import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const decor = read('src/components/home/Decor.tsx');

test('the floating layer is decorative only and rests when motion should', () => {
  assert.match(decor, /export function FloatingDecor/);
  assert.match(decor, /aria-hidden="true" className="float-decor pointer-events-none absolute inset-0/);
  const css = read('src/index.css');
  assert.match(css, /html\[data-booting\] \.float-decor \.animate-bob/);
  assert.match(css, /html\[data-effects-off\] \.float-decor \.animate-bob,\s*html\[data-effects-off\] \.float-decor \.animate-float \{ animation: none; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\)[\s\S]*\.animate-bob, \.animate-float \{ animation: none; \}/);
  const season = read('src/components/seasonal/seasonStore.ts');
  assert.match(season, /toggleAttribute\('data-effects-off', off\)/);
});

test('every tool chip is a real local logo file', () => {
  const files = [...decor.matchAll(/file: '([a-z0-9-]+\.svg)'/g)].map(match => match[1]);
  assert.ok(files.length >= 6, 'the tool list is read from Decor.tsx');
  for (const file of files) {
    const bytes = statSync(new URL(`../public/icons/tools/${file}`, import.meta.url)).size;
    assert.ok(bytes > 0 && bytes <= 24 * 1024, `${file} is a small local SVG`);
  }
  statSync(new URL('../public/icons/tools/icons-credits.json', import.meta.url));
  assert.match(read('src/components/Footer.tsx'), /Product names and logos are trademarks of their owners\./);
});

test('floating icons appear on the six public pages and nowhere else', () => {
  const pages = [
    'src/components/Hero.tsx',
    'src/App.tsx',
    'src/components/about/AboutHeader.tsx',
    'src/components/Announcements.tsx',
    'src/components/Registration.tsx',
    'src/pages/GalleryPage.tsx',
    'src/pages/ShowcasePage.tsx',
  ];
  for (const page of pages) assert.match(read(page), /<FloatingDecor items=\{/, `${page} carries floating icons`);

  for (const page of ['src/pages/PatchPage.tsx', 'src/pages/MessagesPage.tsx', 'src/pages/AccountPage.tsx', 'src/pages/AuthPage.tsx', 'src/pages/PrivacyPolicyPage.tsx']) {
    assert.doesNotMatch(read(page), /FloatingDecor/, `${page} stays without floating icons`);
  }
  for (const file of readdirSync(new URL('../src/admin/', import.meta.url), { recursive: true }) as string[]) {
    if (!file.endsWith('.tsx')) continue;
    assert.doesNotMatch(read(`src/admin/${file.replaceAll('\\', '/')}`), /FloatingDecor/, `admin ${file} stays without floating icons`);
  }
});

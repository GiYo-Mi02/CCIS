import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = readFileSync(new URL('../src/pages/TermsOfServicePage.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const footer = readFileSync(new URL('../src/components/Footer.tsx', import.meta.url), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
  rewrites: Array<{ source: string; destination: string }>;
};

test('terms of service is public, linkable, and informational only', () => {
  assert.match(app, /pathname === '\/terms'/);
  assert.match(app, /activeTab === 'terms'/);
  assert.match(app, /activeTab !== 'terms'/, 'visitors with an unfinished profile can still read the terms');
  assert.match(footer, /onNavClick\('terms'\)/);
  assert.match(page, /Acceptance of these terms/);
  assert.match(page, /Acceptable use/);
  assert.match(page, /Suspension and enforcement/);
  assert.match(page, /umakccissc@umak\.edu\.ph/);
  assert.doesNotMatch(page, /<(input|select|textarea)\b/);
});

test('/terms and /privacy open the app when loaded directly', () => {
  for (const source of ['/terms', '/privacy']) {
    assert.ok(
      vercel.rewrites.some(item => item.source === source && item.destination === '/'),
      `${source} needs a rewrite to the app`,
    );
  }
});

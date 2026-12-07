import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

const API_DIR = join(import.meta.dirname, '..', 'api');

function typeScriptFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return typeScriptFiles(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

// Vercel compiles each api/ file to .js on its own and keeps import paths as written, so a
// relative import must name the .js file (TypeScript and tsx map it back to the .ts source).
// A ".ts" or extension-less path makes every function fail at start (FUNCTION_INVOCATION_FAILED).
test('api/ relative imports name .js files so Vercel functions can load', () => {
  const relativeImport = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;
  const problems: string[] = [];
  for (const file of typeScriptFiles(API_DIR)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(relativeImport)) {
      if (!match[1].endsWith('.js')) problems.push(`${relative(API_DIR, file)}: ${match[1]}`);
    }
  }
  assert.deepEqual(problems, []);
});

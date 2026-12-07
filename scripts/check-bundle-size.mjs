import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from 'vite';

const assetsDirectory = path.resolve('dist', 'assets');
const files = await readdir(assetsDirectory);
const failures = [];

for (const file of files.filter((name) => name.endsWith('.js'))) {
  const { size } = await stat(path.join(assetsDirectory, file));
  const limit = file.startsWith('pdf.worker')
    ? 1_200 * 1024
    : file.startsWith('vendor-pdf')
      ? 900 * 1024
      : 700 * 1024;

  if (size > limit) {
    failures.push(`${file}: ${(size / 1024).toFixed(1)} KiB exceeds ${(limit / 1024).toFixed(0)} KiB`);
  }
}

if (failures.length > 0) {
  throw new Error(`Production bundle budget exceeded:\n${failures.join('\n')}`);
}

console.log('Production JavaScript bundle budget passed.');

// Students Showcase is development only. A production build without VITE_ENABLE_SHOWCASE=true
// (read the way Vite reads it for `vite build`) must contain none of its code.
const productionEnv = loadEnv('production', process.cwd(), 'VITE_');
if (productionEnv.VITE_ENABLE_SHOWCASE !== 'true') {
  const markers = ['Students Showcase', 'get_showcase_feed', 'submit_showcase_post', '/api/showcase/', 'Showcase Review', 'toggle_showcase_like', 'get_showcase_notification'];
  const leaks = [];
  const builtFiles = [
    ...files.filter((name) => name.endsWith('.js')).map((name) => path.join(assetsDirectory, name)),
    path.resolve('dist', 'index.html'),
  ];
  for (const file of builtFiles) {
    const text = await readFile(file, 'utf8');
    for (const marker of markers) {
      if (text.includes(marker)) leaks.push(`${path.basename(file)} contains "${marker}"`);
    }
  }
  if (leaks.length > 0) {
    throw new Error(`Students Showcase code reached a build without VITE_ENABLE_SHOWCASE:\n${leaks.join('\n')}`);
  }
  console.log('Students Showcase is left out of this build.');
}

// No new dependencies. Ensure Windows checkouts, Astro builds and Pages all keep the approved bytes.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';
const name = 'readers/csverse-reader-v4d.html';
const sha = 'd616ef16d5dcd1d7ff04002e49caecfbea695704c36f7a631b995960c7479b81';
for (const prefix of ['public', 'dist']) {
  const path = `${prefix}/${name}`;
  assert.equal((await stat(path)).size, 60126840, path);
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  assert.equal(hash.digest('hex'), sha, path);
}
const home = await readFile('dist/index.html', 'utf8');
const manifest = home.match(/<link\b[^>]*rel="manifest"[^>]*href="([^"]+)"/)?.[1];
assert.ok(manifest, 'Site manifest link is missing');
const base = new URL('.', new URL(manifest, 'https://test.invalid/')).pathname;
for (const page of ['index.html','csverse/index.html','csverse/csverse-reader/index.html','coding/csverse-reader/index.html']) {
  assert.ok((await readFile(`dist/${page}`,'utf8')).includes(`href="${base}${name}"`), `Missing direct Reader link: ${page}`);
}
const coding = await readFile('dist/coding/index.html', 'utf8');
assert.ok(!coding.includes(`href="${base}${name}"`), 'CSverse must not remain a Coding card');
assert.equal((home.match(/class="subject-link reader-link"/g) ?? []).length, 1, 'Reader needs exactly one main link');
console.log('CSverse: immutable Reader verified in source and distribution; direct catalogue routes verified.');

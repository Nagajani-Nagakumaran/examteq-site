import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

test('literal local HTML links and assets resolve to existing files', () => {
  const missing = [];
  for (const name of readdirSync(root).filter(name => name.endsWith('.html'))) {
    const source = readFileSync(resolve(root, name), 'utf8').replace(/<!--[^]*?-->/g, '');
    for (const [, target] of source.matchAll(/\b(?:href|src|action)\s*=\s*["']([^"']+)["']/gi)) {
      if (!target || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(target) || target.includes('${')) continue;
      const path = decodeURIComponent(target.split(/[?#]/)[0]);
      if (path && !existsSync(resolve(root, path.replace(/^\/+/, '')))) missing.push(`${name}: ${target}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('public resources no longer link to placeholder videos or checkout controls', () => {
  const resources = readFileSync(resolve(root, 'resources.html'), 'utf8');
  const topics = readFileSync(resolve(root, 'topic-tests.html'), 'utf8');
  assert.doesNotMatch(resources, /YOUR_VIDEO_ID|\/downloads\/[^"']+\.pdf/);
  assert.doesNotMatch(topics, /Buy Now|onclick="buy\(/);
});

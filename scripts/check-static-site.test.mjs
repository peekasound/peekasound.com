import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { checkSite } from './check-static-site.mjs';

test('the published files pass the static checks', async () => {
  await checkSite();
});

const html = await readFile('index.html', 'utf8');
const address = ['hello', 'peekasound.com'].join('@');

function contactLink() {
  const anchor = html.match(/<a\s[^>]*data-contact-email[^>]*>/)[0];
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const link = new EventTarget();
  link.href = anchor.match(/href="([^"]+)"/)[1];
  link.dataset = Object.fromEntries(
    Array.from(anchor.matchAll(/data-(local|domain)="([^"]+)"/g), ([, key, value]) => [key, value]),
  );
  const document = {
    querySelector: (selector) => (selector === '[data-contact-email]' ? link : null),
  };
  runInNewContext(script, { document, atob }, { timeout: 1000 });
  return link;
}

for (const event of ['focus', 'keydown', 'mousedown', 'pointerenter', 'pointerdown']) {
  test(`Say hello sets its mail target on ${event}`, () => {
    const link = contactLink();
    assert.equal(link.href, '#contact');
    link.dispatchEvent(new Event(event));
    assert.equal(link.href, `mailto:${address}`);
  });
}

test('incomplete contact data keeps the fallback link', () => {
  const link = contactLink();
  delete link.dataset.domain;
  link.dispatchEvent(new Event('focus'));
  assert.equal(link.href, '#contact');
});

test('the checker rejects broken site files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'peekasound-site-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of await readdir('.')) {
    if (/^(CNAME|.*\.(html|css|ico|png|webmanifest))$/.test(file)) {
      await copyFile(file, join(root, file));
    }
  }

  async function rejects(file, replacement, error) {
    const target = join(root, file);
    await writeFile(target, replacement);
    await assert.rejects(checkSite(root), error);
    await copyFile(file, target);
  }

  await rejects('CNAME', 'example.org', /CNAME/);
  await rejects('index.html', html + address, /raw contact/);
  await rejects('index.html', html.replace(/<title>.*?<\/title>/, '<title></title>'), /<title>/);
  await rejects('index.html', html.replace('styles.css?v=', 'styles.css?'), /must match/);
  await rejects('index.html', html.replace('game.png?v=', 'missing.png?v='), /must match/);
  await rejects('index.html', html.replace(/alt="Game detail[^"]*"/, 'alt=""'), /must match/);
  await rejects('index.html', html.replace('data-local', 'missing'), /must include/);
  await rejects('styles.css', '', /site shell/);
  await rejects('game.png', await readFile('icon-1024.png'), /must be 1206x2622/);

  const manifest = JSON.parse(await readFile('site.webmanifest', 'utf8'));
  await rejects('site.webmanifest', '{', /valid JSON/);
  for (const change of [
    { start_url: '/missing' },
    { icons: null },
    { icons: [] },
    { icons: [...manifest.icons, manifest.icons[0]] },
    { icons: [{ ...manifest.icons[0], sizes: '16x16' }, manifest.icons[1]] },
  ]) {
    await rejects(
      'site.webmanifest',
      JSON.stringify({ ...manifest, ...change }),
      /site.webmanifest/,
    );
  }

  const pngFile = 'favicon-16x16.png';
  const png = await readFile(pngFile);
  await rejects(pngFile, Buffer.alloc(0), /invalid PNG header/);
  await rejects(pngFile, await readFile('favicon-32x32.png'), /must be 16x16/);
  const pixelOffset = png.indexOf('IDAT') + 4;
  await rejects(pngFile, png.subarray(0, pixelOffset + 5), /truncated chunk/);
  await rejects(pngFile, png.subarray(0, -12), /end marker/);
  png[pixelOffset] ^= 1;
  await rejects(pngFile, png, /corrupt IDAT/);

  const ico = await readFile('favicon.ico');
  await rejects('favicon.ico', png, /invalid directory/);
  await rejects('favicon.ico', ico.subarray(0, -1), /offset or length/);
  const firstIcon = ico.readUInt32LE(18);
  ico.fill(0, firstIcon, firstIcon + 16);
  ico[firstIcon] = 0x89;
  await rejects('favicon.ico', ico, /invalid PNG header/);
  ico[firstIcon] = 0;
  await rejects('favicon.ico', ico, /invalid bitmap/);
  ico[6] = 17;
  await rejects('favicon.ico', ico, /must contain/);
});

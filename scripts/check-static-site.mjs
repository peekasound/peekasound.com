import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';

const pngSizes = new Map([
  ['android-chrome-192x192.png', 192],
  ['android-chrome-512x512.png', 512],
  ['apple-touch-icon.png', 180],
  ['favicon-16x16.png', 16],
  ['favicon-32x32.png', 32],
  ['favicon-48x48.png', 48],
  ['icon-1024.png', 1024],
  ['icon-source.png', null],
]);

const requiredHtmlSnippets = [
  '<!doctype html>',
  '<html lang="en">',
  '<title>Peek-A-Sound · A listening game for little ears</title>',
  '<main class="site-shell">',
  'data-contact-email',
  'data-local="aGVsbG8="',
  'data-domain="cGVla2Fzb3VuZC5jb20="',
];

const requiredHtmlPatterns = [
  /<meta\s+name="viewport"/,
  /<meta\s+name="description"/,
  /<link\s+rel="canonical"\s+href="https:\/\/peekasound\.com\/"/,
  /<link\s+rel="icon"\s+href="favicon\.ico\?v=\d+"\s+sizes="any"/,
  /<link\s+rel="icon"\s+href="favicon-32x32\.png\?v=\d+"\s+sizes="32x32"\s+type="image\/png"/,
  /<link\s+rel="icon"\s+href="favicon-16x16\.png\?v=\d+"\s+sizes="16x16"\s+type="image\/png"/,
  /<link\s+rel="apple-touch-icon"\s+href="apple-touch-icon\.png\?v=\d+"/,
  /<link\s+rel="manifest"\s+href="site\.webmanifest\?v=\d+"/,
  /<link\s+rel="stylesheet"\s+href="styles\.css\?v=\d+(?:-\d+)?"/,
  /<img\s+class="game"\s+src="game\.png\?v=\d+(?:-\d+)?"\s+width="1206"\s+height="2622"\s+alt="[^"]+"/,
];

function checkPng(file, data, expectedWidth, expectedHeight = expectedWidth) {
  const signature = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  assert(
    data.subarray(0, 16).equals(signature) && data.length >= 33,
    `${file} has an invalid PNG header`,
  );
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  if (expectedWidth === null) {
    assert(width > 0 && width === height, `${file} must be square`);
  } else {
    assert(
      width === expectedWidth && height === expectedHeight,
      `${file} must be ${expectedWidth}x${expectedHeight}`,
    );
  }

  let hasPixels = false;
  for (let start = 8; start + 12 <= data.length;) {
    const length = data.readUInt32BE(start);
    const end = start + 8 + length;
    const type = data.toString('latin1', start + 4, start + 8);
    assert(end + 4 <= data.length, `${file} has a truncated chunk`);
    assert.equal(
      crc32(data.subarray(start + 4, end)),
      data.readUInt32BE(end),
      `${file} has a corrupt ${type} chunk`,
    );
    if (type === 'IDAT' && length > 0) hasPixels = true;
    if (type === 'IEND') {
      assert(hasPixels && length === 0 && end + 4 === data.length, `${file} has invalid PNG data`);
      return;
    }
    start = end + 4;
  }
  throw new Error(`${file} is missing its PNG end marker`);
}

function checkFavicon(data) {
  const sizes = new Set([16, 32, 48]);
  const directoryEnd = 6 + 16 * sizes.size;
  assert(
    data.length >= directoryEnd &&
      data.readUInt32LE(0) === 0x10000 &&
      data.readUInt16LE(4) === sizes.size,
    'favicon.ico has an invalid directory',
  );

  for (let i = 6; i < directoryEnd; i += 16) {
    const size = data[i];
    const length = data.readUInt32LE(i + 8);
    const start = data.readUInt32LE(i + 12);
    assert(
      size === data[i + 1] && sizes.delete(size),
      'favicon.ico must contain 16, 32 and 48 pixel icons',
    );
    assert(
      start >= directoryEnd && length >= 40 && start + length <= data.length,
      'favicon.ico has an invalid image offset or length',
    );
    if (data[start] === 0x89) {
      checkPng('favicon.ico', data.subarray(start, start + length), size);
    } else {
      const depth = data.readUInt16LE(start + 14);
      // ICO bitmap heights include both the image and its mask.
      assert(
        data.readUInt32LE(start) === 40 &&
          data.readUInt32LE(start + 4) === size &&
          data.readUInt32LE(start + 8) === size * 2 &&
          depth > 0 &&
          length >= 40 + (size * size * depth) / 8,
        'favicon.ico has an invalid bitmap',
      );
    }
  }
}

function checkManifest(text) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (cause) {
    throw new Error('site.webmanifest must contain valid JSON', { cause });
  }
  assert(
    manifest?.name === 'Peek-A-Sound' && manifest.start_url === '/',
    'site.webmanifest must launch Peek-A-Sound at /',
  );
  assert(Array.isArray(manifest.icons), 'site.webmanifest must contain an icons array');
  for (const size of [192, 512]) {
    const sizes = `${size}x${size}`;
    const src = `/android-chrome-${sizes}.png`;
    const icons = manifest.icons.filter((icon) => icon?.src === src);
    assert(
      icons.length === 1 && icons[0].sizes === sizes && icons[0].type === 'image/png',
      `site.webmanifest must define ${src} once as ${sizes} image/png`,
    );
  }
}

export async function checkSite(root = '.') {
  const read = (file, encoding) => readFile(join(root, file), encoding);
  const html = await read('index.html', 'utf8');

  for (const snippet of requiredHtmlSnippets) {
    assert(html.includes(snippet), `index.html must include ${snippet}`);
  }
  for (const pattern of requiredHtmlPatterns) {
    assert(pattern.test(html), `index.html must match ${pattern}`);
  }

  const address = ['hello', 'peekasound.com'].join('@');
  assert(
    !html.toLowerCase().includes(address),
    'index.html must not expose the raw contact email address',
  );
  assert.equal(
    (await read('CNAME', 'utf8')).trim(),
    'peekasound.com',
    'CNAME must contain peekasound.com',
  );
  assert(
    (await read('styles.css', 'utf8')).includes('.site-shell'),
    'styles.css must include the site shell styles',
  );
  checkManifest(await read('site.webmanifest', 'utf8'));
  checkFavicon(await read('favicon.ico'));
  checkPng('game.png', await read('game.png'), 1206, 2622);
  for (const [file, size] of pngSizes) {
    checkPng(file, await read(file), size);
  }
}

if (import.meta.main) {
  await checkSite();
  console.info('Static site checks passed.');
}

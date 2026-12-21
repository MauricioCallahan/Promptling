import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { ICONS, iconSvg, type IconName } from './icons.js';

const asset = (name: string) => fileURLToPath(new URL(`../../assets/icons/${name}`, import.meta.url));

function fileNodes(name: string): [string, Record<string, string>][] {
  const svg = readFileSync(asset(`${name}.svg`), 'utf8');
  return [...svg.matchAll(/<(path|circle|line) ([^>]*?)\s*\/>/g)].map((m) => [
    m[1],
    Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
  ]);
}

for (const name of Object.keys(ICONS) as IconName[]) {
  test(`${name}: node data equals assets/icons/${name}.svg`, () => {
    assert.ok(ICONS[name].length > 0);
    assert.deepEqual(ICONS[name], fileNodes(name));
  });

  test(`${name}: built SVG uses currentColor and createElementNS nodes`, () => {
    const doc = new JSDOM('').window.document;
    const svg = iconSvg(name, doc);
    assert.equal(svg.tagName, 'svg');
    assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg');
    assert.equal(svg.getAttribute('stroke'), 'currentColor');
    assert.equal(svg.getAttribute('stroke-width'), '1.5');
    assert.equal(svg.getAttribute('data-icon'), name);
    assert.equal(svg.children.length, ICONS[name].length);
    for (const child of Array.from(svg.children)) assert.equal(child.namespaceURI, 'http://www.w3.org/2000/svg');
  });
}

test('the whole Lucide icon set is in assets/icons with its license', () => {
  for (const n of ['bell', 'bell-ring', 'bell-dot', 'bell-off', 'triangle-alert', 'info', 'circle-alert']) {
    assert.ok(existsSync(asset(`${n}.svg`)), n);
  }
  const lic = readFileSync(asset('LICENSE'), 'utf8');
  assert.match(lic, /ISC License/);
  assert.match(lic, /Cole Bemis/);
  assert.match(lic, /MIT License/);
});

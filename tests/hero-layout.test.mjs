import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const hero = read('src/styles/hero.css');
const components = read('src/styles/components.css');
const variables = read('src/styles/variables.css');

test('hero reserves the same unscrolled navbar height at every breakpoint', () => {
  assert.match(variables, /--navbar-height:\s*calc\(var\(--navbar-logo-height\) \+ 2 \* var\(--space-sm\)\)/);
  assert.match(variables, /@media \(min-width: 1520px\)[\s\S]*?--navbar-logo-height: 130px/);
  assert.match(variables, /@media \(max-width: 768px\)[\s\S]*?--navbar-logo-height: 70px/);
  assert.match(components, /\.navbar__logo-icon\s*\{[^}]*height:\s*var\(--navbar-logo-height\)/);
  assert.match(hero, /padding-block:\s*calc\(var\(--navbar-height\) \+ var\(--space-sm\)\) var\(--space-xl\)/);
  assert.doesNotMatch(hero, /padding-top:\s*(80|100)px/);
});

test('hero expands with its content instead of clipping text, controls or the stacked image', () => {
  const layout = hero.match(/\.hero\s*\{([\s\S]*?)\/\* Gradient/)[1];
  assert.match(layout, /height:\s*auto;/);
  assert.match(layout, /max-height:\s*none;/);
  assert.doesNotMatch(layout, /(?:^|\n)\s*height:\s*100vh|max-height:\s*1000px/);
  assert.match(layout, /grid-template-columns:\s*minmax\(0, 1\.2fr\) minmax\(0, 1fr\)/);
  assert.doesNotMatch(hero, /margin-top:\s*80px/);
  assert.match(hero, /\.hero__visual\s*\{[^}]*height:\s*auto/);
});

test('hero typography and CTA spacing stay scoped to the hero', () => {
  assert.match(hero, /\.hero__title\s*\{[^}]*font-size:\s*clamp\(2\.25rem, 4\.5vw, 4\.5rem\)/);
  assert.match(hero, /\.hero__title\s*\{[^}]*line-height:\s*1\.08/);
  assert.match(hero, /\.hero__title-sub\s*\{[^}]*line-height:\s*1\.45/);
  assert.match(hero, /\.hero__actions \.btn\s*\{[^}]*min-height:\s*48px[^}]*max-width:\s*100%[^}]*white-space:\s*normal/);
  assert.match(hero, /\.hero__actions \.btn svg\s*\{\s*flex-shrink:\s*0/);
  assert.match(hero, /\.hero__content > \.section-desc\s*\{[^}]*margin:\s*0/);
});

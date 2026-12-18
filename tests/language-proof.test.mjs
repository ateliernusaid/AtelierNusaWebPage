import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/components/language.js', import.meta.url), 'utf8');
function translations(path) {
  const assigned = new Map();
  const makeElement = key => ({
    childNodes: [], href: 'https://www.ateliernusa.id' + path,
    set textContent(v) { assigned.set(key, v); },
    set innerHTML(v) { assigned.set(key, v); },
    setAttribute(k, v) { assigned.set(`${key}@${k}`, v); },
    appendChild() {},
  });
  const document = {
    documentElement: { lang: 'en' }, head: { appendChild() {} },
    querySelector: selector => makeElement(selector),
    querySelectorAll: selector => Array.from({ length: 12 }, (_, i) => makeElement(`${selector}:${i}`)),
    createElement: () => makeElement('created'), createTextNode: text => ({ text }),
  };
  const context = vm.createContext({ document, URL, URLSearchParams, Node: { TEXT_NODE: 3 }, window: { location: { pathname: path, search: '?lang=id', href: 'https://www.ateliernusa.id'+path } } });
  vm.runInContext(source.replace(/export function /g, 'function ') + '\napplyLanguage();', context);
  return { assigned, document };
}
test('Indonesian home translates new studio copy and matches the reordered project cards', () => {
  const { assigned, document } = translations('/');
  assert.equal(document.documentElement.lang, 'id');
  assert.equal(assigned.get('#showcase .project-card__title:0'), 'UNRAM Residence');
  assert.equal(assigned.get('#showcase .project-card__badge:0'), 'Tahap 01 selesai');
  assert.equal(assigned.get('#roots .section-label'), 'Studio kami');
  assert.match(assigned.get('.studio-note__summary:2'), /bukan proyek beach club yang sudah selesai/);
});
test('Indonesian projects preserves handover as a distinct status', () => {
  const { assigned } = translations('/projects');
  assert.equal(assigned.get('.projects-filter__btn:1'), 'Serah terima tahap');
  assert.equal(assigned.get('.project-card__badge:0'), 'Tahap 01 selesai');
});
test('Indonesian about translates studio identity without inventing team credentials', () => {
  assert.match(translations('/about').assigned.get('.studio-identity__copy'), /desain disediakan klien/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');

test('homepage shows project evidence before services and leads with the UNRAM handover', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('id="showcase"') < html.indexOf('id="services"'));
  const showcase = html.match(/<section[^>]*id="showcase"[\s\S]*?<\/section>/)[0];
  assert.equal(showcase.match(/<a href="([^"]+)"/)[1], '/projects/unram-residence');
  assert.match(showcase, /Client-supplied design/);
});

test('studio updates link verified sources and use lightweight local images rather than Instagram embeds', () => {
  const html = read('index.html');
  const section = html.match(/<section[^>]*id="testimonials"[\s\S]*?<\/section>/)[0];
  for (const id of ['DhEdb6YkiwZ', 'Df8GnS-hlDI', 'DeBsFE7jwQn']) assert.ok(section.includes(`/p/${id}/`));
  assert.doesNotMatch(section, /<iframe|instagram\.com\/embed|blockquote/);
  assert.match(section, /not a completed beach club project/);
  assert.match(section, /client supplied the architectural design/i);
  for (const match of section.matchAll(/<img\b[^>]+src="([^"]+)"[^>]*>/g)) {
    assert.match(match[0], /loading="lazy"/);
    assert.match(match[0], /width="\d+" height="\d+"/);
    const image = new URL(`public${match[1]}`, root);
    assert.ok(existsSync(image));
    assert.ok(statSync(image).size < 200_000);
  }
});

test('cost and service pages preserve client attribution and do not claim UNRAM original design', () => {
  for (const file of ['biaya-bangun-rumah-lombok.html', 'jasa-arsitek-lombok.html']) {
    const html = read(file);
    assert.match(html, /Desain arsitektur disediakan oleh klien/);
    assert.doesNotMatch(html, /dari konsep hingga dokumentasi lapangan/);
  }
  assert.match(read('jasa-arsitek-lombok.html'), /id="proyek"[\s\S]*?\/projects\/unram-residence/);
});

test('budget guide states arithmetic, scope and exclusions instead of guaranteeing an all-in quote', () => {
  const html = read('biaya-bangun-rumah-lombok.html');
  assert.match(html, /45 m² × Rp3,5–5 juta\/m² = Rp157,5–225 juta/);
  assert.match(html, /bukan paket all-in/);
  assert.match(html, /perizinan, pembongkaran, perkuatan tanah/);
  assert.match(html, /RAB detail, survei, dan gambar desain memiliki lingkup pekerjaan terpisah/);
});

test('studio copy and new evidence cards have Indonesian translations', () => {
  const js = read('src/components/language.js');
  assert.match(js, /#roots \.section-title/);
  assert.match(js, /Keputusan di balik pekerjaan/);
  assert.match(js, /Serah terima tahap/);
  assert.match(js, /\.studio-identity__copy/);
});

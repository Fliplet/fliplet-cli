import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function readSection(path, heading) {
  const content = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const start = content.indexOf(`\n## ${heading}\n`);
  assert.ok(start >= 0, `${path} must retain the ${heading} section`);
  return content.slice(start + 1).split(/\n## (?=\S)/, 1)[0];
}

for (const [path, heading] of [
  ['REST-API/fliplet-media.md', 'Read a public file without credentials'],
  ['API/fliplet-media.md', 'Authentication'],
  ['API/v3/media.md', 'Displaying a stored image']
]) {
  test(`${path} tells readers to use public media URLs without authentication helpers`, () => {
    const section = readSection(path, heading);
    const warning = section.split(/\n\s*\n/).find(paragraph =>
      paragraph.includes('/contents/public')
      && paragraph.includes('Fliplet.Media.authenticate()')
      && paragraph.includes('`auth`')
      && /\b(?:unchanged|as-is|as written)\b/i.test(paragraph)
      && /\bcredentials?\b/i.test(paragraph)
    );
    assert.ok(warning, 'Keep the public URL unchanged and explain that both helpers add media credentials');
  });
}

test('an all-disabled stored ruleset stops media inheritance', () => {
  const section = readSection('File-security.md', 'Security rules');
  const inheritance = section.split('- **Inheritance chain**')[1]?.split('- **Action-based**')[0];
  assert.match(inheritance ?? '', /first non-empty (?:stored )?(?:ruleset|set of rules)/i);
  assert.match(inheritance ?? '', /all (?:of )?(?:its |the )?rules are disabled/i);
  assert.match(inheritance ?? '', /(?:does not|doesn’t|will not) fall back/i);
});

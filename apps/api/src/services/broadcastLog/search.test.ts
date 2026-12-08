import { createClient } from '@libsql/client';
import { expect, it } from 'vitest';
import { FOLD_SQL, foldSearchText, likePattern } from './search.js';

it('folds Romanian letters and case', () => {
  expect(foldSearchText('Ștefan Bănică')).toBe('stefan banica');
  expect(foldSearchText('ÎNTÂI Țară')).toBe('intai tara');
  // The cedilla spellings of ș and ț, common in old tags.
  expect(foldSearchText('Şi Ţine')).toBe('si tine');
});

it('builds a contains pattern that takes % and _ literally', () => {
  expect(likePattern('  Ștefan ')).toBe('%stefan%');
  expect(likePattern('100%_a\\b')).toBe('%100\\%\\_a\\\\b%');
});

it('the database folds a value exactly as the search text is folded', async () => {
  const db = createClient({ url: ':memory:' });
  const samples = ['Ștefan Bănică', 'ÎNTÂI Țară', 'Şi Ţine', 'ĂÂÎȘȚ ăâîșț', 'Plain ASCII 123', "I Won't Be Home"];
  for (const sample of samples) {
    const res = await db.execute({ sql: `SELECT ${FOLD_SQL.before}?${FOLD_SQL.after} AS folded`, args: [sample] });
    expect(res.rows[0].folded).toBe(foldSearchText(sample));
  }
  // And the whole comparison, as the query writes it.
  const hit = await db.execute({
    sql: `SELECT ${FOLD_SQL.before}?${FOLD_SQL.after} LIKE ? ESCAPE '\\' AS hit`,
    args: ['Ștefan Bănică - Colindă', likePattern('banica')],
  });
  expect(hit.rows[0].hit).toBe(1);
});

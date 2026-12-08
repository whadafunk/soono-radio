// Text search over the broadcast log, ignoring case and Romanian diacritics:
// "stefan banica" finds "Ștefan Bănică". SQLite has nothing built in for this
// (its lower() and LIKE fold plain letters only), so the same folding is
// written twice — once for the search text, once as SQL around a column — and
// a test holds the two together.

// Each Romanian letter and the plain letter it folds to. ş and ţ are the
// cedilla spellings of ș and ț, common in old file tags.
const FOLDS: Array<[string, string]> = [
  ['ă', 'a'], ['Ă', 'a'], ['â', 'a'], ['Â', 'a'], ['î', 'i'], ['Î', 'i'],
  ['ș', 's'], ['Ș', 's'], ['ş', 's'], ['Ş', 's'],
  ['ț', 't'], ['Ț', 't'], ['ţ', 't'], ['Ţ', 't'],
];

export function foldSearchText(text: string): string {
  let folded = text;
  for (const [from, to] of FOLDS) folded = folded.split(from).join(to);
  // Plain letters only, to match what SQLite's lower() does.
  return folded.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

// The SQL that folds a value the same way: `${before}<value>${after}`.
export const FOLD_SQL = {
  before: `lower(${'replace('.repeat(FOLDS.length)}`,
  after: `${FOLDS.map(([from, to]) => `, '${from}', '${to}')`).join('')})`,
};

// A "contains" pattern for LIKE … ESCAPE '\', with the text's own % and _
// taken literally.
export function likePattern(text: string): string {
  return `%${foldSearchText(text.trim()).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

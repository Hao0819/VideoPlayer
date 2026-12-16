/**
 * Order file names the way a person reads them: 2 before 10, and case ignored.
 *
 * A plain string compare puts "photo10" before "photo2", and a zip written by
 * a tool that adds files in whatever order the disk listed them has no
 * particular order at all. Neither says anything about the order its author
 * meant, which is nearly always the one in the names.
 *
 * Walked a character at a time rather than split into pieces first, so that
 * punctuation, digits and letters keep their usual places against each other:
 * "a.jpg" comes before "a1.jpg", which comes before "ab.jpg". Where both
 * names are at a run of digits, the whole run is compared as a number, without
 * converting it to one, so a run longer than a number can hold still sorts
 * correctly.
 *
 * Names that are equal under all of this compare equal, and a stable sort then
 * leaves them in the order they arrived in.
 */
export function compareNatural(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  let i = 0;
  let j = 0;

  while (i < left.length && j < right.length) {
    const x = left.charCodeAt(i);
    const y = right.charCodeAt(j);

    if (isDigit(x) && isDigit(y)) {
      const endI = runEnd(left, i);
      const endJ = runEnd(right, j);
      const numberI = left.slice(i, endI);
      const numberJ = right.slice(j, endJ);
      const withoutZerosI = numberI.replace(/^0+(?=\d)/, '');
      const withoutZerosJ = numberJ.replace(/^0+(?=\d)/, '');

      if (withoutZerosI.length !== withoutZerosJ.length) {
        return withoutZerosI.length - withoutZerosJ.length;
      }
      if (withoutZerosI !== withoutZerosJ) {
        return withoutZerosI < withoutZerosJ ? -1 : 1;
      }
      // The same number written with a different number of leading zeros:
      // fewer zeros first, so the order stays total.
      if (numberI.length !== numberJ.length) {
        return numberI.length - numberJ.length;
      }
      i = endI;
      j = endJ;
      continue;
    }

    if (x !== y) return x - y;
    i++;
    j++;
  }

  return left.length - i - (right.length - j);
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/** Index just past the run of digits that starts at `from`. */
function runEnd(text: string, from: number): number {
  let end = from;
  while (end < text.length && isDigit(text.charCodeAt(end))) end++;
  return end;
}

interface Titled {
  id: string;
  title: string;
}

/** Word beginnings, so that different endings of a word still match. */
function stems(title: string): Set<string> {
  const words = title.toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\d]{3,}/gu) ?? [];
  return new Set(words.map((w) => w.slice(0, 6)));
}

/** Pairs with similar titles, the most similar first. Words that many titles share
 *  («международный», «олимпиада») count for less than rare ones, and numbers for little:
 *  they are mostly years. */
export function findSimilarPairs(events: Titled[]): [string, string][] {
  const titles = events.map((e) => ({ id: e.id, plain: e.title.trim().toLowerCase(), words: stems(e.title) }));
  const usedIn = new Map<string, number>();
  for (const t of titles) for (const w of t.words) usedIn.set(w, (usedIn.get(w) ?? 0) + 1);
  const weight = (words: string[]) =>
    words.reduce((sum, w) => sum + (/^\d+$/.test(w) ? 0.2 : Math.log((titles.length + 1) / usedIn.get(w)!)), 0);

  const found: { ids: [string, string]; score: number }[] = [];
  titles.forEach((a, i) => {
    for (const b of titles.slice(i + 1)) {
      if (a.plain === b.plain) {
        found.push({ ids: [a.id, b.id], score: 1 });
        continue;
      }
      const shared = [...a.words].filter((w) => b.words.has(w));
      if (shared.length < 2) continue;
      const [wa, wb, ws] = [weight([...a.words]), weight([...b.words]), weight(shared)];
      const score = (2 * ws) / (wa + wb);
      // The second test catches a short title contained in a long one.
      if (score >= 0.5 || ws / Math.min(wa, wb) >= 0.65) found.push({ ids: [a.id, b.id], score });
    }
  });
  return found.sort((x, y) => y.score - x.score).map((f) => f.ids);
}

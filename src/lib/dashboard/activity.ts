/** Newest first; keeps the original order for equal timestamps. */
export function sortActivity<T extends { at: string }>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index, t: Date.parse(item.at) }))
    .sort((a, b) => b.t - a.t || a.index - b.index)
    .map((x) => x.item);
}

/** Plain-language count, e.g. "1 invoice", "3 invoices". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count.toLocaleString("en-NG")} ${count === 1 ? singular : pluralForm}`;
}

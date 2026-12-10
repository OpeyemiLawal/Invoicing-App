export const PAGE_SIZE = 20;

export function pageRange(page: number) {
  const safe = Number.isInteger(page) && page > 0 ? page : 1;
  const from = (safe - 1) * PAGE_SIZE;
  return { page: safe, from, to: from + PAGE_SIZE - 1 };
}

export function parsePage(value: string | string[] | undefined) {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Removes characters that have meaning in PostgREST filters or LIKE patterns. */
export function sanitizeSearch(value: string | string[] | undefined) {
  const raw = (Array.isArray(value) ? value[0] : value) ?? "";
  return raw.replace(/[,()%*\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function firstParam(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

import type { Bookmark } from "../domain/types";

/** Tags with how many bookmarks have them, the most used first. */
export function allTags(marks: Bookmark[]): [string, number][] {
  const m = new Map<string, [string, number]>();
  for (const t of marks.flatMap((b) => b.tags)) m.set(t.toLowerCase(), [m.get(t.toLowerCase())?.[0] ?? t, (m.get(t.toLowerCase())?.[1] ?? 0) + 1]);
  return [...m.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

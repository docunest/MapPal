import { hasTag, LISTS } from "../domain/logic";
import type { Bookmark } from "../domain/types";

/** Tags with how many bookmarks have them, the most used first. */
export function allTags(marks: Bookmark[]): [string, number][] {
  const m = new Map<string, [string, number]>();
  for (const t of marks.flatMap((b) => b.tags)) m.set(t.toLowerCase(), [m.get(t.toLowerCase())?.[0] ?? t, (m.get(t.toLowerCase())?.[1] ?? 0) + 1]);
  return [...m.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The main lists first (also when still empty), then the other tags. */
export function listsFirst(tags: [string, number][]): [string, number][] {
  const main = LISTS.map((l): [string, number] => [l.tag, tags.find(([t]) => hasTag([l.tag], t))?.[1] ?? 0]);
  return [...main, ...tags.filter(([t]) => !LISTS.some((l) => hasTag([l.tag], t)))];
}

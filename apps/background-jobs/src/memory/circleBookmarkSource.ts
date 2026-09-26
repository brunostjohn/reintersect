import type { MemoryCircleBookmarkSource, MemoryCircleSource } from "@reintersect/agent-memory";
import type { CircleBookmarkLink } from "#services/circleBookmarks";
import { Array } from "effect";

const bookmarkSource = ({
  name,
  href,
  folder,
}: CircleBookmarkLink): MemoryCircleBookmarkSource => ({
  name,
  href,
  folder,
});

export const withCircleBookmarks = (
  circle: MemoryCircleSource,
  links: ReadonlyArray<CircleBookmarkLink>,
): MemoryCircleSource =>
  Array.match(links, {
    onEmpty: () => circle,
    onNonEmpty: (present) => ({ ...circle, bookmarks: Array.map(present, bookmarkSource) }),
  });

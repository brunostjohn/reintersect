import type { TTL } from "@reintersect/database/zero";
import type { PrefetchJob, PrefetchPriority, PreloadHandle, Zero } from "@/lib/prefetch/types";
import { getCircleMembersCountQuery, queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { bookmarkWebRefs } from "./bookmarkFavicons";

export interface CircleAboutTarget {
  readonly slug: string;
  readonly teamId: string;
}

export const bookmarkFaviconsQuery = (externalRefs: ReadonlyArray<string>) =>
  queries.connectorResources.byRefs({ provider: "Web", externalRefs });

interface FaviconPreloadOptions {
  readonly zero: Zero;
  readonly teamId: string;
  readonly options: { readonly ttl: TTL };
}

interface FaviconHold {
  key: string;
  handle: PreloadHandle | null;
}

const preloadBookmarkFavicons = ({ zero, teamId, options }: FaviconPreloadOptions) => {
  const view = zero.materialize(queries.teamBookmarks.forCircle({ teamId }), options);
  const hold: FaviconHold = { key: "", handle: null };
  const unsubscribe = view.addListener((rows) => {
    const externalRefs = bookmarkWebRefs(rows.map((row) => row.href));
    const key = externalRefs.join("\n");
    if (key === hold.key) return;

    hold.handle?.cleanup();
    hold.key = key;
    hold.handle =
      externalRefs.length === 0 ? null : zero.preload(bookmarkFaviconsQuery(externalRefs), options);
  });

  return {
    cleanup: () => {
      unsubscribe();
      view.destroy();
      hold.handle?.cleanup();
    },
  };
};

export const circleAboutPrefetchJob = (
  { slug, teamId }: CircleAboutTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `circle-about:${teamId}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return [
      zero.preload(queries.circles.thisCircle({ circleSlug: slug }), options),
      zero.preload(queries.circles.meMember({ teamSlug: slug }), options),
      zero.preload(getCircleMembersCountQuery({ circleSlug: slug }), options),
      zero.preload(queries.connect.forCircle({ teamId }), options),
      zero.preload(queries.customEmoji.workspace({}), options),
      preloadBookmarkFavicons({ zero, teamId, options }),
    ];
  },
});

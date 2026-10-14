import type { TTL } from "@reintersect/database/zero";
import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { bookmarkWebRefs } from "$lib/components/teams/bookmarks/bookmarkFavicons";

interface CircleAboutPrefetchOptions {
  readonly bookmarks: ReadonlyArray<Pick<BookmarkRow, "href">> | undefined;
  readonly ttl?: TTL;
}

export const useCircleAboutPrefetch = (getOptions: () => CircleAboutPrefetchOptions) => {
  const options = $derived(getOptions());
  const externalRefs = $derived(
    options.bookmarks === undefined
      ? []
      : bookmarkWebRefs(options.bookmarks.map(({ href }) => href)),
  );

  usePrefetch(() => ({
    queries:
      externalRefs.length === 0
        ? undefined
        : queries.connectorResources.byRefs({ provider: "Web", externalRefs }),
    ttl: options.ttl,
  }));
};

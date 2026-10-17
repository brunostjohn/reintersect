import type { KlipyGif } from "@/lib/gifs/types";
import { FetchHttpClient } from "@effect/platform";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Duration, Effect } from "effect";
import { useMemo, useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { captureMobileEvent } from "@/lib/analytics";
import { eq } from "@/lib/effect/client";
import { KLIPY_API_KEY, registerGifShare, searchGifs } from "@/lib/gifs/klipy";

const SEARCH_DEBOUNCE_MS = 250;
const RESULTS_STALE_MS = Duration.toMillis(Duration.minutes(5));

const NO_GIFS: ReadonlyArray<KlipyGif> = [];

export const useGifSearch = (onPick: (gif: KlipyGif) => void) => {
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const gifs = useInfiniteQuery(
    eq.infiniteQueryOptions({
      queryKey: ["klipyGifs", query],
      enabled: KLIPY_API_KEY !== "",
      initialPageParam: 1,
      queryFn: ({ pageParam }) =>
        searchGifs({ apiKey: KLIPY_API_KEY, query, page: pageParam }).pipe(
          Effect.provide(FetchHttpClient.layer),
        ),
      getNextPageParam: (page) =>
        page.has_next && page.data.length > 0 ? page.current_page + 1 : undefined,
      retry: false,
      placeholderData: keepPreviousData,
      staleTime: RESULTS_STALE_MS,
      refetchOnWindowFocus: false,
    }),
  );

  const waiting = search.trim() !== query;
  const stale = waiting || gifs.isPlaceholderData;
  const pages = gifs.data?.pages;
  const items = useMemo(
    (): ReadonlyArray<KlipyGif> => pages?.flatMap((page) => page.data) ?? NO_GIFS,
    [pages],
  );

  const loadMore = () => {
    if (!stale && gifs.hasNextPage && !gifs.isFetching && !gifs.isError) {
      void gifs.fetchNextPage();
    }
  };

  const retry = () => void (gifs.isFetchNextPageError ? gifs.fetchNextPage() : gifs.refetch());

  const pick = (gif: KlipyGif) => {
    onPick(gif);
    captureMobileEvent("gif_inserted", { provider: "klipy" });
    Effect.runFork(
      registerGifShare({ apiKey: KLIPY_API_KEY, slug: gif.slug, query }).pipe(
        Effect.provide(FetchHttpClient.layer),
      ),
    );
  };

  return {
    failed: gifs.isError,
    loading: items.length === 0 && (stale || gifs.isPending),
    stale,
    loadingMore: gifs.isFetchingNextPage,
    complete: !gifs.hasNextPage,
    loadMore,
    pick,
    retry,
    items,
    search,
    setSearch,
    unavailable: KLIPY_API_KEY === "",
  };
};

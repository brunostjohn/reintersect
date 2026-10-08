import type { KlipyGif } from "@/lib/gifs/types";
import { FetchHttpClient } from "@effect/platform";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Array, Effect } from "effect";
import { useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { captureMobileEvent } from "@/lib/analytics";
import { eq } from "@/lib/effect/client";
import { KLIPY_API_KEY, registerGifShare, searchGifs } from "@/lib/gifs/klipy";

const SEARCH_DEBOUNCE_MS = 250;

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
      gcTime: 0,
      refetchOnWindowFocus: false,
    }),
  );

  const waiting = search.trim() !== query;
  const items = gifs.data?.pages.flatMap((page) => page.data) ?? [];

  const loadMore = () => {
    if (!waiting && gifs.hasNextPage && !gifs.isFetching && !gifs.isError) {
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
    loading: waiting || gifs.isPending,
    loadingMore: gifs.isFetchingNextPage,
    loadMore,
    pick,
    retry,
    rows: Array.chunksOf(items, 2),
    search,
    setSearch,
    unavailable: KLIPY_API_KEY === "",
  };
};

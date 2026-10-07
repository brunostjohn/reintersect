<script lang="ts">
  import type { KlipyGif } from "$lib/gifs/types";
  import { FetchHttpClient } from "@effect/platform";
  import { createInfiniteQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { Debounced } from "runed";
  import { KLIPY_API_KEY } from "$lib/gifs/config";
  import { registerGifShare, searchGifs } from "$lib/gifs/klipy";
  import GifPickerView from "./GifPickerView.svelte";

  interface Props {
    onPick: (gif: KlipyGif) => boolean;
  }

  const { onPick }: Props = $props();

  let search = $state("");
  const debounced = new Debounced(() => search.trim(), 250);
  const query = createInfiniteQuery(() => ({
    queryKey: ["klipy-gifs", debounced.current],
    enabled: Boolean(KLIPY_API_KEY),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal, queryKey }) =>
      searchGifs({
        apiKey: KLIPY_API_KEY,
        query: queryKey[1],
        page: pageParam,
      }).pipe(Effect.provide(FetchHttpClient.layer), (effect) =>
        Effect.runPromise(effect, { signal }),
      ),
    getNextPageParam: (page) =>
      page.has_next && page.data.length > 0 ? page.current_page + 1 : undefined,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  }));

  const waiting = $derived(search.trim() !== debounced.current);
  const items = $derived(query.data?.pages.flatMap((page) => page.data) ?? []);

  const handlePick = (gif: KlipyGif) => {
    const sharedQuery = debounced.current;
    if (waiting || !onPick(gif)) return;

    Effect.runFork(
      registerGifShare({ apiKey: KLIPY_API_KEY, slug: gif.slug, query: sharedQuery }).pipe(
        Effect.provide(FetchHttpClient.layer),
      ),
    );
  };
</script>

<GifPickerView
  bind:search
  {items}
  loading={waiting || query.isPending}
  failed={query.isError}
  unavailable={!KLIPY_API_KEY}
  hasMore={query.hasNextPage}
  loadingMore={query.isFetchingNextPage}
  onRetry={() => { void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()); }}
  onMore={() => {
    if (!waiting && query.hasNextPage && !query.isFetching && !query.isError) {
      void query.fetchNextPage();
    }
  }}
  onPick={handlePick}
/>

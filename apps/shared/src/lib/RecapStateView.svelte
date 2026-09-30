<script lang="ts">
  import type { SharedErrorState } from "$lib/errorCopy";
  import type { RecapProcessingStatus } from "$lib/recapEvents";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Fiber } from "effect";
  import { MetaTags } from "svelte-meta-tags";
  import { sharedErrorView } from "$lib/errorCopy";
  import { sharedErrorMeta } from "$lib/errorMeta";
  import RecapStateScreen from "$lib/RecapStateScreen.svelte";
  import { afterFirstPaint, followRecapQueries } from "$lib/recapEvents";
  import { browserBackendUrl } from "$lib/serviceOrigins";

  interface Props {
    kind: SharedErrorState;
    status: number;
    token: string | undefined;
    origin: string;
    path: string;
    search: string;
  }

  const { kind, status, token, origin, path, search }: Props = $props();

  const queryClient = useQueryClient();

  let processing = $state<RecapProcessingStatus | null>(null);
  let lost = $state(false);

  const view = $derived(sharedErrorView(kind, processing));
  const meta = $derived(sharedErrorMeta({ view, origin, path }));

  $effect(() => {
    if (kind !== "notReady" || !token) return;

    const fiber = Effect.runFork(
      Effect.zipRight(
        afterFirstPaint,
        followRecapQueries({
          queryClient,
          backendUrl: browserBackendUrl(),
          token,
          onStatus: (next) => {
            processing = next;
          },
          onLost: () => {
            lost = true;
          },
        }),
      ),
    );

    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  });
</script>

<MetaTags {...meta} />

<RecapStateScreen {view} {processing} {lost} {status} retryHref={`${path}${search}`} />

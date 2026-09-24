import { setImageLinkAdapter } from "@reintersect/tiptap-svelte";
import { Effect } from "effect";
import { analytics } from "$lib/analytics";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";

export const useImageLinkPaste = () =>
  setImageLinkAdapter({
    resolveGif: (url, signal) =>
      ReintersectClientRuntime.runPromise(
        Effect.gen(function* () {
          const client = yield* APIClient;

          const result = yield* client.Assets.resolveGif({ urlParams: { url } });
          return result.src;
        }),
        { signal },
      ),
    onOutcome: (outcome) => analytics.capture("image_link_paste_completed", outcome),
  });

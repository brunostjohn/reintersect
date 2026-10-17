<script lang="ts">
  import type { IntegrationBlockPreview } from "@reintersect/backend/client";
  import type { Snippet } from "svelte";
  import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
  import { settledQuery } from "@reintersect/tiptap-svelte";
  import { setIntegrationAppAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Either, Predicate } from "effect";
  import { untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { STORY_DEV_APP } from "./devStoryFixtures";
  import { parsePlaygroundProps, playgroundFixtureOf } from "./playgroundProps";
  import { playgroundPreviewKey } from "./playgroundQueries";

  type StoryFailure = "offline" | "failed" | "invalid" | "rejected";

  type StoryPreview = "loading" | StoryFailure | IntegrationBlockPreview;

  interface Props {
    children: Snippet;
    installId: string;
    manifest: IntegrationManifest;
    preview: StoryPreview;
  }

  const { children, installId, manifest, preview }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });

  const NEVER = () => new Promise<never>(() => undefined);

  const FAILURES: Record<StoryFailure, unknown> = {
    offline: { _tag: "IntegrationBlockInsertFailedError", reason: "unavailable" },
    failed: { _tag: "IntegrationBlockInsertFailedError", reason: "failed" },
    invalid: {
      _tag: "IntegrationBlockRenderInvalidError",
      reason: "unknownAction",
      path: ["content", 2, "content", 0, "attrs", "action"],
      message: "Action ref a4 has no entry in the action table",
    },
    rejected: {
      _tag: "IntegrationBlockPropsInvalidError",
      issues: [{ path: ["question"], message: "Expected a string with at most 120 characters" }],
    },
  };

  const seed = (key: ReadonlyArray<unknown>, state: StoryPreview) => {
    if (state === "loading") {
      void queryClient.prefetchQuery({ queryKey: key, queryFn: NEVER });
      return;
    }
    if (Predicate.isString(state)) {
      void queryClient.prefetchQuery({
        queryKey: key,
        queryFn: () => Promise.reject({ _tag: "EffectQueryFailure", failure: FAILURES[state] }),
      });
      return;
    }

    queryClient.setQueryData(key, state);
  };

  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
  setIntegrationAppAdapter({
    useApp: () => settledQuery({ name: STORY_DEV_APP.name }),
  });

  untrack(() => {
    Array.forEach(manifest.blocks, (block) =>
      Either.map(parsePlaygroundProps(playgroundFixtureOf(block.props).draft), ({ json }) =>
        seed(playgroundPreviewKey(installId, block.type, json), preview),
      ),
    );
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    <div class="mx-auto flex w-full max-w-5xl flex-col px-4 pb-16 pt-8 sm:px-6">
      {@render children()}
    </div>
  </main>
</QueryClientProvider>

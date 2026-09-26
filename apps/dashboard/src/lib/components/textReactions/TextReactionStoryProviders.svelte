<script module lang="ts">
  import type { TeamReactionRow } from "./types.ts";

  export interface StoryMutationRequest {
    mutator: { mutatorName: string };
    args: { id: string; emoji?: string; anchor?: TeamReactionRow["anchor"] };
  }
</script>

<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { Snippet } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_VIEWER } from "./textReactionStoryFixtures.ts";

  interface Props {
    failMutations?: boolean;
    onMutate?: (request: StoryMutationRequest) => void;
    children: Snippet;
  }

  const { failMutations = false, onMutate, children }: Props = $props();

  const queryClient = new QueryClient();
  const MUTATION_FAILURE = {
    type: "error",
    error: { type: "app", message: "The reaction could not be saved" },
  } as const;

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    ...STORY_VIEWER,
    activeSubscription: undefined,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    subscriptions: [],
    usesPublicEmailDomain: false,
  });
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_VIEWER,
    current: {},
    mutateRaw: (request: StoryMutationRequest) => {
      if (failMutations) {
        return {
          client: Promise.resolve(MUTATION_FAILURE),
          server: Promise.resolve(MUTATION_FAILURE),
        };
      }

      onMutate?.(request);
      return {
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      };
    },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      _queryName: string,
    ) => ({
      current: undefined,
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}> {@render children()} </Tooltip.Provider>
</QueryClientProvider>

<Toaster />

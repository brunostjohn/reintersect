<script module lang="ts">
  import type { ConversationType, ModelProvider } from "@reintersect/database/browser";
  import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";

  export type StoryQueryState<T> = "loading" | "error" | T;

  export interface StoryConversation {
    readonly conversationType: ConversationType;
    readonly modelId: string;
    readonly modelProvider: ModelProvider;
    readonly reasoningEffort: ReasoningEffort | null;
  }

  const claude = (id: string, displayName: string): ModelDetails => ({
    provider: "AnthropicClaudeCode",
    id,
    displayName,
    reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
  });
  const codex = (id: string, displayName: string): ModelDetails => ({
    provider: "OpenAICodex",
    id,
    displayName,
    reasoningEfforts: ["low", "medium", "high"],
  });

  export const STORY_MODELS = [
    claude("claude-opus-5-5", "Claude Opus 5.5"),
    claude("claude-sonnet-5", "Claude Sonnet 5"),
    codex("gpt-5.6-sol", "GPT-5.6-Sol"),
    codex("gpt-5.4", "GPT-5.4"),
  ];
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount, setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { availableModelsQueryOptions } from "./modelQueries";

  interface Props {
    children: Snippet;
    providers?: StoryQueryState<readonly ModelProvider[]>;
    staleProviders?: readonly ModelProvider[];
    models?: readonly ModelDetails[] | "error";
    conversation?: StoryConversation;
  }

  const {
    children,
    providers = ["AnthropicClaudeCode", "OpenAICodex"],
    staleProviders = [],
    models = STORY_MODELS,
    conversation,
  }: Props = $props();

  const SETTLED = { type: "success" as const };
  const CONNECTED_AT = Date.now() - 86_400_000;

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: "static", refetchOnWindowFocus: false } },
  });
  const modelsQueryKey = availableModelsQueryOptions(STORY_ZERO_SESSION.userId).queryKey;
  const storyModels = $derived(models === "error" ? STORY_MODELS : models);

  const setModels = () =>
    queryClient.setQueryData(modelsQueryKey, {
      models: storyModels,
      availableVendors: {
        AnthropicClaudeCode: storyModels.some((model) => model.provider === "AnthropicClaudeCode"),
        OpenAICodex: storyModels.some((model) => model.provider === "OpenAICodex"),
      },
    });

  const providersView = () => {
    if (providers === "loading") return { current: undefined, details: UNKNOWN };
    if (providers === "error") return { current: undefined, details: ERRORED };

    return {
      current: providers.map((provider) => ({
        provider,
        accountEmail: "story@reintersect.com",
        createdAt: CONNECTED_AT,
        refreshFailedAt: staleProviders.includes(provider) ? CONNECTED_AT : null,
      })),
      details: COMPLETE,
    };
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "ai.modelProviders") return providersView();
    if (queryName === "ai.conversation") {
      return {
        current:
          conversation === undefined ? undefined : { id: "conversation-story", ...conversation },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  };

  const mutate = () => ({ client: Promise.resolve(SETTLED), server: Promise.resolve(SETTLED) });

  untrack(setModels);

  onMount(() => {
    if (models !== "error") {
      setModels();
      return;
    }

    queryClient
      .getQueryCache()
      .find({ queryKey: modelsQueryKey })
      ?.setState({
        status: "error",
        error: new Error("Story models failed"),
        errorUpdateCount: 1,
        fetchStatus: "idle",
      });
  });

  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    mutate,
    mutateRaw: mutate,
    // biome-ignore lint/complexity/useMaxParams: matches Zero's materialize signature
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        return viewFor(queryName).current;
      },
      get details() {
        return viewFor(queryName).details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="flex min-h-72 w-full items-end justify-center bg-background p-6 text-foreground">
      {@render children()}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>

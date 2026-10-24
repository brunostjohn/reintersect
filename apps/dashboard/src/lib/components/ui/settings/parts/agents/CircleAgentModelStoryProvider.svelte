<script module lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { CircleAgentModelChoice } from "./circleAgentModels";

  export type StoryQueryState<T> = "loading" | "error" | T;

  export interface StoryWorkspaceModels {
    readonly models: readonly CircleAgentModelChoice[];
    readonly provider: ModelProvider | null;
  }
</script>

<script lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import { availableModelsQueryOptions } from "$lib/components/agents/composer/modelQueries";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = { type: "success" as const };
  const NEVER_SETTLES = new Promise<typeof SETTLED>(() => undefined);

  const decodeChoice = Schema.decodeUnknownSync(
    Schema.Struct({
      provider: ModelProviderSchema,
      modelId: Schema.String,
      reasoningEffort: Schema.NullOr(ReasoningEffort),
    }),
  );
  const decodeProvider = Schema.decodeUnknownSync(
    Schema.Struct({ provider: Schema.NullOr(ModelProviderSchema) }),
  );

  interface StoryMutateRequest {
    readonly mutator: { readonly mutatorName: string };
    readonly args: unknown;
  }

  interface Props {
    children: Snippet;
    models?: readonly ModelDetails[];
    memberModel?: StoryQueryState<CircleAgentModelChoice | undefined>;
    workspace?: StoryQueryState<StoryWorkspaceModels>;
    pool?: { readonly claudeUsable: boolean; readonly codexUsable: boolean };
    saving?: boolean;
  }

  const {
    children,
    models = [],
    memberModel = undefined,
    workspace = { models: [], provider: null },
    pool = undefined,
    saving = false,
  }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });

  let memberRow = $state(untrack(() => memberModel));
  let workspaceRow = $state(untrack(() => workspace));

  function viewOf<T>(state: StoryQueryState<T>) {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };

    return { current: state, details: COMPLETE };
  }

  const workspaceView = () => {
    if (workspaceRow === "loading" || workspaceRow === "error") return viewOf(workspaceRow);

    return viewOf({
      id: STORY_ZERO_SESSION.orgId,
      circleAgentProvider: workspaceRow.provider,
      circleAgentModels: workspaceRow.models,
    });
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "people.myCircleAgentModel") return viewOf(memberRow);
    if (queryName === "orgs.circleAgentModels") return workspaceView();
    if (queryName === "modelPool.status") return viewOf(pool);

    return viewOf(undefined);
  };

  const withoutProvider = (
    rows: readonly CircleAgentModelChoice[],
    provider: ModelProvider | null,
  ) => Array.filter(rows, (row) => row.provider !== provider);

  const applyWrite = ({ mutator, args }: StoryMutateRequest) => {
    const name = mutator.mutatorName;

    if (name === "member.setCircleAgentModel") memberRow = decodeChoice(args);
    if (name === "member.clearCircleAgentModel") memberRow = undefined;
    if (workspaceRow === "loading" || workspaceRow === "error") return;

    const rows = workspaceRow.models;

    if (name === "org.setCircleAgentModel") {
      const choice = decodeChoice(args);

      workspaceRow = {
        ...workspaceRow,
        models: [...withoutProvider(rows, choice.provider), choice],
      };
    }
    if (name === "org.clearCircleAgentModel") {
      workspaceRow = {
        ...workspaceRow,
        models: withoutProvider(rows, decodeProvider(args).provider),
      };
    }
    if (name === "org.setCircleAgentProvider") {
      workspaceRow = { ...workspaceRow, provider: decodeProvider(args).provider };
    }
  };

  const mutateRaw = (request: StoryMutateRequest) => {
    applyWrite(request);

    return {
      client: Promise.resolve(SETTLED),
      server: saving ? NEVER_SETTLES : Promise.resolve(SETTLED),
    };
  };

  untrack(() => {
    queryClient.setQueryData(availableModelsQueryOptions(STORY_ZERO_SESSION.userId).queryKey, {
      models,
      availableVendors: {
        AnthropicClaudeCode: models.some((model) => model.provider === "AnthropicClaudeCode"),
        OpenAICodex: models.some((model) => model.provider === "OpenAICodex"),
      },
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
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    mutate: mutateRaw,
    mutateRaw,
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
  <main class="min-h-screen bg-background p-6 text-foreground sm:p-10">
    <div class="mx-auto w-full max-w-[704px]">
      {@render children()}
    </div>
  </main>
</QueryClientProvider>

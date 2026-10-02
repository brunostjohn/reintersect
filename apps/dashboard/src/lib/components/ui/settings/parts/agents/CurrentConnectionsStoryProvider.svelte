<script module lang="ts">
  import type { LimitScheduleRecord } from "./limitSchedule";
  import type { ConnectedProviderRecord } from "./providerRow";

  export type StoryAccounts = "loading" | "error" | readonly ConnectedProviderRecord[];

  export type StorySchedule = "loading" | "error" | LimitScheduleRecord;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { ModelRPC } from "@reintersect/backend/client";
  import { Tooltip } from "@reintersect/ui";
  import { LimitScheduleArgsSchema } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Effect, Schema } from "effect";
  import { onDestroy, setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = { type: "success" as const };

  const decodeDisconnect = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }));
  const decodeSchedule = Schema.decodeUnknownSync(LimitScheduleArgsSchema);

  interface StoryMutateRequest {
    readonly mutator: { readonly mutatorName: string };
    readonly args: unknown;
  }

  interface Props {
    children: Snippet;
    accounts: StoryAccounts;
    schedule?: StorySchedule;
  }

  const { children, accounts, schedule }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const pace = new Pace("instant");

  let rows = $state(untrack(() => accounts));
  let scheduleRow = $state(untrack(() => schedule));

  const view = () => {
    if (rows === "loading") return { current: undefined, details: UNKNOWN };
    if (rows === "error") return { current: undefined, details: ERRORED };

    return { current: rows, details: COMPLETE };
  };

  const scheduleView = () => {
    if (scheduleRow === "loading") return { current: undefined, details: UNKNOWN };
    if (scheduleRow === "error") return { current: undefined, details: ERRORED };

    return { current: scheduleRow, details: COMPLETE };
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "ai.modelProviders") return view();
    if (queryName === "ai.limitSchedule") return scheduleView();

    return { current: undefined, details: COMPLETE };
  };

  const mutateRaw = ({ mutator, args }: StoryMutateRequest) => {
    const disconnects = mutator.mutatorName === "ai.disconnectProvider";
    const schedules = mutator.mutatorName === "ai.setLimitSchedule";

    if (disconnects && rows !== "loading" && rows !== "error") {
      const { id } = decodeDisconnect(args);

      rows = Array.filter(rows, (row) => row.id !== id);
    }

    if (schedules && scheduleRow !== "loading" && scheduleRow !== "error") {
      scheduleRow = { ...decodeSchedule(args), nextRunAt: null };
    }

    return { client: Promise.resolve(SETTLED), server: Promise.resolve(SETTLED) };
  };

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/model": rpcRoute(ModelRPC)({
        RefreshAccountUsage: () => Effect.succeed({ refreshed: 0 }),
      }),
    },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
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

  onDestroy(() => {
    uninstall();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main class="min-h-screen bg-background py-6 text-foreground sm:py-10">
      <div class="mx-auto w-full max-w-[704px] px-4 sm:px-10">
        {@render children()}
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>

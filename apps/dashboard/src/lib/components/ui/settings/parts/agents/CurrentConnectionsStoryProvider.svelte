<script module lang="ts">
  import type { LimitScheduleRecord } from "./limitSchedule";
  import type { ConnectedProviderRecord } from "./providerRow";
  import type { StoryShare } from "./storyPool";

  export type StoryAccounts = "loading" | "error" | readonly ConnectedProviderRecord[];

  export type StorySchedule = "loading" | "error" | LimitScheduleRecord;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { ModelRPC } from "@reintersect/backend/client";
  import { Tooltip } from "@reintersect/ui";
  import {
    LimitScheduleArgsSchema,
    ModelPoolAccountArgsSchema,
    ModelShareArgsSchema,
  } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Effect, Option, Schema } from "effect";
  import { onDestroy, setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import { STORY_POOL_WORKSPACE, storyShare } from "./storyPool";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = { type: "success" as const };

  const decodeDisconnect = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }));
  const decodeSchedule = Schema.decodeUnknownSync(LimitScheduleArgsSchema);
  const decodeShare = Schema.decodeUnknownSync(ModelShareArgsSchema);
  const decodeUnshare = Schema.decodeUnknownSync(ModelPoolAccountArgsSchema);

  interface StoryMutateRequest {
    readonly mutator: { readonly mutatorName: string };
    readonly args: unknown;
  }

  interface Props {
    children: Snippet;
    accounts: StoryAccounts;
    schedule?: StorySchedule;
    shares?: readonly StoryShare[];
    theme?: StoryTheme;
  }

  const { children, accounts, schedule, shares = [], theme }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const pace = new Pace("instant");

  let rows = $state(untrack(() => accounts));
  let scheduleRow = $state(untrack(() => schedule));
  let shareRows = $state(untrack(() => shares));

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
    if (queryName === "modelPool.shares") return { current: shareRows, details: COMPLETE };
    if (queryName === "orgs.current") {
      return {
        current: { id: STORY_ZERO_SESSION.orgId, name: STORY_POOL_WORKSPACE },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  };

  const mutateRaw = ({ mutator, args }: StoryMutateRequest) => {
    const disconnects = mutator.mutatorName === "ai.disconnectProvider";
    const schedules = mutator.mutatorName === "ai.setLimitSchedule";

    if (disconnects && rows !== "loading" && rows !== "error") {
      const { id } = decodeDisconnect(args);

      rows = Array.filter(rows, (row) => row.id !== id);
    }

    if (mutator.mutatorName === "modelPool.share" && rows !== "loading" && rows !== "error") {
      const { authId, reservePercent } = decodeShare(args);
      const auth = Array.findFirst(rows, ({ id }) => id === authId);

      if (Option.isSome(auth)) {
        shareRows = [
          ...shareRows,
          storyShare({
            auth: auth.value,
            memberId: STORY_ZERO_SESSION.memberId,
            name: "Bruno",
            reservePercent,
          }),
        ];
      }
    }

    if (mutator.mutatorName === "modelPool.setReserve") {
      const { authId, reservePercent } = decodeShare(args);

      shareRows = Array.map(shareRows, (share) =>
        share.authId === authId ? { ...share, reservePercent } : share,
      );
    }

    if (mutator.mutatorName === "modelPool.unshare") {
      const { authId } = decodeUnshare(args);

      shareRows = Array.filter(shareRows, (share) => share.authId !== authId);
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
  <PrimitiveStoryFrame {theme} class="mx-auto max-w-[704px] px-4 sm:px-10">
    <Tooltip.Provider delayDuration={700}> {@render children()} </Tooltip.Provider>
  </PrimitiveStoryFrame>
</QueryClientProvider>

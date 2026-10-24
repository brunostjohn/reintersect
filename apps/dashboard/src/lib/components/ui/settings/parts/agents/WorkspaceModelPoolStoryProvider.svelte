<script module lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ConnectedProviderRecord } from "./providerRow";
  import type { StoryShare } from "./storyPool";

  export type StoryPoolLoad<T> = "loading" | "error" | T;

  export interface StoryPoolStatus {
    readonly claudeUsable: boolean;
    readonly codexUsable: boolean;
  }

  export type StoryPoolRole = "loading" | "admin" | "member";

  export type StoryPoolConnect = "paste" | "connectedPersonally" | "limitReached";

  export interface StoryPoolProps {
    readonly role?: StoryPoolRole;
    readonly accounts?: StoryPoolLoad<readonly ConnectedProviderRecord[]>;
    readonly shares?: StoryPoolLoad<readonly StoryShare[]>;
    readonly status?: StoryPoolStatus;
    readonly personal?: StoryPoolLoad<readonly ConnectedProviderRecord[]>;
    readonly connect?: StoryPoolConnect;
    readonly theme?: StoryTheme;
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import { ModelRPC } from "@reintersect/backend/client";
  import {
    ModelAccountConnectedPersonallyError,
    WorkspaceModelAccountLimitError,
  } from "@reintersect/effect/errors";
  import { WORKSPACE_MODEL_ACCOUNT_LIMIT } from "@reintersect/effect/schema";
  import { Tooltip } from "@reintersect/ui";
  import { ModelPoolAccountArgsSchema, ModelShareArgsSchema } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Effect, Option, Schema } from "effect";
  import { onDestroy, setContext, untrack } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import { STORY_POOL_WORKSPACE, storyShare } from "./storyPool";

  interface Props extends StoryPoolProps {
    children: Snippet;
  }

  const {
    children,
    role = "admin",
    accounts = [],
    shares = [],
    status,
    personal = [],
    connect = "paste",
    theme,
  }: Props = $props();

  const PASTE_FLOW = {
    _tag: "Paste" as const,
    authoriseUrl: "https://claude.ai/oauth/authorize",
    callback: "ProviderPage" as const,
  };

  const decodeAccount = Schema.decodeUnknownSync(ModelPoolAccountArgsSchema);
  const decodeShare = Schema.decodeUnknownSync(ModelShareArgsSchema);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const pace = new Pace("instant");

  let accountRows = $state(untrack(() => accounts));
  let shareRows = $state(untrack(() => shares));

  const viewOf = (load: StoryPoolLoad<unknown>) => {
    if (load === "loading") return { current: [], details: UNKNOWN };
    if (load === "error") return { current: [], details: ERRORED };

    return { current: load, details: COMPLETE };
  };

  const visibleShares = () => {
    if (shareRows === "loading" || shareRows === "error" || role === "admin") return shareRows;

    return Array.filter(
      shareRows,
      (share) => share.sharedByMemberId === STORY_ZERO_SESSION.memberId,
    );
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "people.meMember") {
      return role === "loading"
        ? { current: undefined, details: UNKNOWN }
        : { current: { id: STORY_ZERO_SESSION.memberId, role }, details: COMPLETE };
    }
    if (queryName === "modelPool.workspaceAccounts") return viewOf(accountRows);
    if (queryName === "modelPool.shares") return viewOf(visibleShares());
    if (queryName === "modelPool.status") return { current: status, details: COMPLETE };
    if (queryName === "orgs.current") {
      return {
        current: { id: "organization-story", name: STORY_POOL_WORKSPACE },
        details: COMPLETE,
      };
    }
    if (queryName === "ai.modelProviders") return viewOf(personal);

    return { current: undefined, details: COMPLETE };
  };

  const personalRows = $derived(personal === "loading" || personal === "error" ? [] : personal);

  const applyShare = (args: unknown) => {
    if (shareRows === "loading" || shareRows === "error") return;

    const current = shareRows;
    const { authId, reservePercent } = decodeShare(args);
    const existing = Array.findFirst(current, (share) => share.authId === authId);

    if (Option.isSome(existing)) {
      shareRows = Array.map(current, (share) =>
        share.authId === authId ? { ...share, reservePercent } : share,
      );

      return;
    }

    shareRows = Option.match(
      Array.findFirst(personalRows, (account) => account.id === authId),
      {
        onNone: () => current,
        onSome: (auth) => [
          ...current,
          storyShare({
            auth,
            memberId: STORY_ZERO_SESSION.memberId,
            name: "Bruno",
            reservePercent,
          }),
        ],
      },
    );
  };

  const removeShare = (args: unknown) => {
    if (shareRows === "loading" || shareRows === "error") return;

    const { authId } = decodeAccount(args);

    shareRows = Array.filter(shareRows, (share) => share.authId !== authId);
  };

  const removeAccount = (args: unknown) => {
    if (accountRows === "loading" || accountRows === "error") return;

    const { authId } = decodeAccount(args);

    accountRows = Array.filter(accountRows, (account) => account.id !== authId);
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "modelPool.share" || mutatorName === "modelPool.setReserve") {
      applyShare(args);
    }
    if (mutatorName === "modelPool.unshare") removeShare(args);
    if (mutatorName === "modelPool.removeWorkspaceAccount") removeAccount(args);

    return Promise.resolve();
  };

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/model": rpcRoute(ModelRPC)({
        BeginOauth: () => {
          if (connect === "connectedPersonally") {
            return Effect.fail(
              new ModelAccountConnectedPersonallyError({ memberName: "Mia Chen" }),
            );
          }
          if (connect === "limitReached") {
            return Effect.fail(
              new WorkspaceModelAccountLimitError({ limit: WORKSPACE_MODEL_ACCOUNT_LIMIT }),
            );
          }

          return Effect.succeed({ flow: PASTE_FLOW });
        },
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
  setStoryZero(viewFor, mutate);

  onDestroy(() => {
    uninstall();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} class="mx-auto max-w-[704px] px-4 sm:px-10">
    <Tooltip.Provider delayDuration={700}> {@render children()} </Tooltip.Provider>
  </PrimitiveStoryFrame>
  <Toaster position="bottom-center" />
</QueryClientProvider>

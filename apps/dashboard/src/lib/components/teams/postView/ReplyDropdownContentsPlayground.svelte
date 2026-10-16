<script module lang="ts">
  const STORY_POST_ID = "post-reply-menu-story";
  const STORY_TEAM_ID = "team-reply-menu-story";
  const STORY_REPLY_ID = "reply-menu-story";
  const STORY_ROOT_REPLY_ID = "reply-menu-story-root";
  const STORY_OTHER_MEMBER_ID = "member-morgan";
  const STORY_AGENT_ACTOR_ID = "reintersect";
</script>

<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
  import type { PostDecisionModel } from "./postDecisionState.svelte";
  import type { FiledReply } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Option } from "effect";
  import { setContext, untrack } from "svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_DISCONNECTED_CIRCLE } from "$lib/components/connect/connectStoryFixtures";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { provideIntegrationMessageActionRunner } from "$lib/components/editor/adapters/integrationMessageActionContext";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { providePostExecuteState } from "./postExecuteState.svelte";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";

  interface Props {
    authored?: boolean;
    agentTriggeredBy?: "viewer" | "other";
    isSubReply?: boolean;
    menu?: "dropdown" | "contextMenu";
    circleRole?: "owner" | "admin" | "member";
    readOnlyCopy?: boolean;
    state?: "populated" | "loading" | "error" | "empty";
    appActions?: boolean;
  }

  const {
    authored = true,
    agentTriggeredBy,
    isSubReply = false,
    menu = "dropdown",
    circleRole = "member",
    readOnlyCopy = false,
    state: fixtureState = "populated",
    appActions = false,
  }: Props = $props();

  const STORY_APPS: ReadonlyArray<InstalledIntegrationApp> = [
    {
      installId: "install_tracker",
      appId: "app_tracker",
      name: "Acme Tracker",
      slug: "tracker",
      iconAssetId: null,
      dev: false,
      versionId: "app_tracker-v1",
      manifest: Option.some({
        blocks: [],
        references: [],
        messageActions: [
          { id: "file-ticket", label: "File a ticket" },
          { id: "link-ticket", label: "Link to an existing ticket" },
        ],
        commands: [],
        events: [],
      }),
    },
  ];

  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false } },
  });
  const membership = $derived({ teamId: STORY_TEAM_ID, role: circleRole });
  const details = $derived.by(() => {
    if (fixtureState === "error") return STORY_ERRORED;
    if (fixtureState === "loading") return STORY_UNKNOWN;
    return STORY_COMPLETE;
  });
  const decisions = {
    decision: null,
    loading: false,
    latestRun: null,
    enabled: true,
    pending: false,
    failed: false,
    decided: false,
    removing: false,
    resolve: () => Promise.resolve(true),
    remove: () => Promise.resolve(true),
  } satisfies PostDecisionModel;

  queryClient.setQueryData(availableModelsQueryKey(STORY_ZERO_SESSION.userId), { models: [] });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    memberId: STORY_ZERO_SESSION.memberId,
    orgId: STORY_ZERO_SESSION.orgId,
    userId: STORY_ZERO_SESSION.userId,
  });
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName: string,
    ) => ({
      get current() {
        if (fixtureState !== "populated") return undefined;
        if (queryName === "circles.meMember") return membership;
        if (queryName === "circles.findBySlug") return { id: STORY_TEAM_ID, external: false };
        if (queryName === "connect.forCircle" && readOnlyCopy) {
          return STORY_DISCONNECTED_CIRCLE.connectPeer;
        }
        return undefined;
      },
      get details() {
        return details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
  setContext("postDecisionState", decisions);
  const installedApps = untrack(() => (appActions ? STORY_APPS : []));

  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: installedApps, connectors: [] })),
  );
  provideIntegrationMessageActionRunner(() => new Promise(() => undefined));
  providePostExecuteState(() => ({
    postId: STORY_POST_ID,
    teamId: STORY_TEAM_ID,
    open: () => undefined,
  }));

  const memberAuthorId = $derived(authored ? STORY_ZERO_SESSION.memberId : STORY_OTHER_MEMBER_ID);
  const reply = $derived.by(() => {
    const base = {
      id: STORY_REPLY_ID,
      postId: STORY_POST_ID,
      repliesToId: isSubReply ? STORY_ROOT_REPLY_ID : null,
    };

    if (agentTriggeredBy === undefined) {
      return {
        ...base,
        authorId: memberAuthorId,
        author: { id: memberAuthorId, kind: "member" },
        triggeredByMemberId: null,
      } as unknown as FiledReply;
    }

    return {
      ...base,
      authorId: STORY_AGENT_ACTOR_ID,
      author: { id: STORY_AGENT_ACTOR_ID, kind: "agent" },
      triggeredByMemberId:
        agentTriggeredBy === "viewer" ? STORY_ZERO_SESSION.memberId : STORY_OTHER_MEMBER_ID,
    } as unknown as FiledReply;
  });
  const authorName = $derived.by(() => {
    if (agentTriggeredBy !== undefined) return m.common_labels_reintersect();
    if (authored) return "You";
    return "Morgan Lee";
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
    <div class="mx-auto w-full max-w-[704px] rounded-lg border bg-muted/50">
      <DropdownContextMenu.Root
        dropdownOpen={menu === "dropdown"}
        contextMenuOpen={menu === "contextMenu"}
      >
        <DropdownContextMenu.Area class="flex flex-col gap-2 px-3 py-4 sm:px-4">
          <div class="flex items-center gap-1.5">
            <span class="size-6 shrink-0 rounded-full bg-muted"></span>
            <p class="text-sm font-medium leading-none">{authorName}</p>
            <span class="text-[11px] text-muted-foreground">2h</span>
            <span class="ml-auto">
              <DropdownContextMenu.Button />
            </span>
          </div>

          <p class="text-base">
            Pricing goes live on Thursday, so the launch note should go out that morning.
          </p>
        </DropdownContextMenu.Area>

        <ReplyDropdownContents
          {reply}
          {isSubReply}
          onDelete={() => undefined}
          onEdit={() => undefined}
          onReplySelect={() => undefined}
          teamSlug="product"
        />
      </DropdownContextMenu.Root>
    </div>
  </main>
</QueryClientProvider>

<script lang="ts">
  import type {
    CallContextTabArgs,
    CallEcho,
    CallListenerState,
    CallLiveItem,
    CallPanelTab,
    CallParticipantView,
    CallViewerKind,
    DoItStart,
  } from "$lib/components/calls/types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import CallContextTab from "$lib/components/calls/panel/context/CallContextTab.svelte";
  import {
    EMPTY_CONTEXT,
    STORY_CONTEXT,
    STORY_CONTEXT_WITHOUT_LAST_CALL,
    STORY_REASSIGN_TARGETS,
    STORY_VIEWER_MEMBER_ID,
  } from "$lib/components/calls/panel/context/contextFixtures";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import { STORY_CHAT } from "$lib/components/calls/stories/fixtures";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import CallPanel from "./CallPanel.svelte";

  const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");

  type ContextMode = "populated" | "withoutLastCall" | "empty" | "loading" | "error" | "off";

  interface PanelLive {
    readonly listener: CallListenerState | null;
    readonly echoes: readonly CallEcho[];
  }

  interface Props {
    tab: CallPanelTab;
    viewer?: CallViewerKind;
    participants: readonly CallParticipantView[];
    pinnedIdentity?: string | null;
    context?: ContextMode;
    live?: PanelLive;
    items?: readonly CallLiveItem[];
    topicsRevision?: number | null;
    memoryExtras?: boolean;
    unseenEchoes?: number;
    width?: number;
    drawer?: boolean;
  }

  const {
    tab,
    viewer = "member",
    participants,
    pinnedIdentity = null,
    context = "off",
    live = { listener: "listening", echoes: [] },
    items = [],
    topicsRevision = null,
    memoryExtras = true,
    unseenEchoes = 0,
    width = 380,
    drawer = false,
  }: Props = $props();

  const STORY_SESSION = { memberId: "member-ada", orgId: "organization-story", userId: "user-ada" };

  const noOp = () => undefined;
  const settled = () => ({
    client: Promise.resolve({ type: "success" as const }),
    server: Promise.resolve({ type: "success" as const }),
  });

  const STORY_PEOPLE: Record<string, string> = {
    self: "Ada Lovelace",
    "story-1": "Grace Hopper",
    "story-2": "Alan Turing",
  };

  const contextSource = () => {
    switch (context) {
      case "loading":
        return new Promise<never>(() => undefined);
      case "error":
        return Promise.reject(new Error("The context request failed"));
      case "empty":
        return Promise.resolve(EMPTY_CONTEXT);
      case "withoutLastCall":
        return Promise.resolve(STORY_CONTEXT_WITHOUT_LAST_CALL);
      default:
        return Promise.resolve(STORY_CONTEXT);
    }
  };

  const personFor = (memberId: string) => {
    const [firstName = "Member", lastName = ""] = (STORY_PEOPLE[memberId] ?? "Member").split(" ");

    return {
      id: memberId,
      timeZone: null,
      user: { firstName, lastName, name: `${firstName} ${lastName}`, image: null },
    };
  };

  const viewFor = (queryName: string | undefined, args: unknown) =>
    queryName === "people.person" ? personFor((args as { memberId: string }).memberId) : [];

  const queryClient = new QueryClient();

  const room = untrack(
    () =>
      new FakeCallRoom({
        participants,
        chat: STORY_CHAT,
        pinnedIdentity,
        echoes: live.echoes,
        listener: live.listener,
      }),
  );

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setSendKeyPreferencesContext(STORY_SESSION.userId);
  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "call-panel-storybook",
    context: STORY_SESSION,
    current: { preload: () => ({ cleanup: noOp, complete: Promise.resolve() }) },
    destroyView: noOp,
    mutate: settled,
    mutateRaw: settled,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      args: unknown,
      queryName: string | undefined,
    ) => ({
      current: viewFor(queryName, args),
      details: COMPLETE,
      destroy: noOp,
      updateTTL: noOp,
    }),
  });
</script>

{#snippet contextTab(args: CallContextTabArgs)}
  <CallContextTab
    callId="call-story"
    args={{
      ...args,
      items,
      topicsRevision,
      viewerMemberId: STORY_VIEWER_MEMBER_ID,
      reassignTargets: STORY_REASSIGN_TARGETS,
      dismissItem: () => Promise.resolve(),
      reassignItem: () => Promise.resolve(),
      doItItem: () => Promise.resolve<DoItStart>("started"),
    }}
    enabled={memoryExtras}
    source={contextSource}
  />
{/snippet}

<QueryClientProvider client={queryClient}>
  <div style:width="{width}px">
    <CallStoryFrame class="flex h-[min(640px,100dvh)] w-full flex-col border-r border-border/70">
      <CallPanel
        {tab}
        {viewer}
        {room}
        onClose={drawer ? undefined : noOp}
        contextTab={context === "off" ? undefined : contextTab}
        {unseenEchoes}
      />
    </CallStoryFrame>
  </div>
</QueryClientProvider>

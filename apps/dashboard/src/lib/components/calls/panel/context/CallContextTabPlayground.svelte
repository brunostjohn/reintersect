<script lang="ts">
  import type { StoryDoItAnswer } from "$lib/components/calls/stories/liveFixtures";
  import type {
    CallAgenda,
    CallContextTabArgs,
    CallDoIt,
    CallEcho,
    CallLiveItem,
    CallNudgeOutcome,
    DoItStart,
  } from "$lib/components/calls/types";
  import type { CallContext } from "./types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { storyDoIt } from "$lib/components/calls/stories/liveFixtures";
  import CallContextTab from "./CallContextTab.svelte";
  import {
    EMPTY_CONTEXT,
    STORY_CONTEXT,
    STORY_CONTEXT_BACKGROUND_ONLY,
    STORY_CONTEXT_RELATED_ONLY,
    STORY_REASSIGN_TARGETS,
    STORY_VIEWER_MEMBER_ID,
  } from "./contextFixtures";

  type ContextMode = "populated" | "relatedOnly" | "backgroundOnly" | "empty" | "loading" | "error";

  interface Props {
    context?: ContextMode;
    enabled?: boolean;
    echoes?: readonly CallEcho[];
    doIts?: readonly CallDoIt[];
    agenda?: CallAgenda | null;
    steps?: readonly CallAgenda[];
    items?: readonly CallLiveItem[];
    itemSteps?: readonly (readonly CallLiveItem[])[];
    topicsRevision?: number | null;
    doIt?: StoryDoItAnswer;
    width?: number;
  }

  const {
    context = "populated",
    enabled = true,
    echoes = [],
    doIts = [],
    agenda: initial = null,
    steps = [],
    items: initialItems = [],
    itemSteps = [],
    topicsRevision = null,
    doIt = "started",
    width = 380,
  }: Props = $props();

  const MEMBER_IDS = ["member-grace", "member-alan"];
  const FIRST_STEP_MS = 300;
  const STEP_MS = 2400;
  const CONTEXTS: Readonly<Record<Exclude<ContextMode, "loading" | "error">, CallContext>> = {
    populated: STORY_CONTEXT,
    relatedOnly: STORY_CONTEXT_RELATED_ONLY,
    backgroundOnly: STORY_CONTEXT_BACKGROUND_ONLY,
    empty: EMPTY_CONTEXT,
  };

  let agenda = $state.raw<CallAgenda | null>(null);
  let items = $state.raw<readonly CallLiveItem[]>([]);

  const source = (): Promise<CallContext> => {
    if (context === "loading") return new Promise<CallContext>(() => undefined);
    if (context === "error") return Promise.reject(new Error("The context request failed"));

    return Promise.resolve(CONTEXTS[context]);
  };

  const dismissItem = (itemId: string) => {
    items = items.filter((item) => item.id !== itemId);

    return Promise.resolve();
  };

  const reassignItem = (itemId: string, identity: string) => {
    const owner = STORY_REASSIGN_TARGETS.find((target) => target.identity === identity);

    items = items.map((item) =>
      item.id === itemId && owner
        ? {
            ...item,
            ownerParticipantId: `participant-${owner.identity}`,
            ownerIdentity: owner.identity,
            ownerName: owner.name,
            ownerMemberId: owner.identity.replace("member:", ""),
          }
        : item,
    );

    return Promise.resolve();
  };

  const doItItem = () =>
    doIt === "hang" ? new Promise<DoItStart>(() => undefined) : Promise.resolve(doIt);

  const args = $derived<CallContextTabArgs>({
    memberIds: MEMBER_IDS,
    echoes,
    agenda,
    doIts,
    nudge: () => Promise.resolve<CallNudgeOutcome>("sent"),
    doIt: storyDoIt(doIt),
    items,
    topicsRevision,
    viewerMemberId: STORY_VIEWER_MEMBER_ID,
    reassignTargets: STORY_REASSIGN_TARGETS,
    dismissItem,
    reassignItem,
    doItItem,
  });

  const queryClient = new QueryClient();

  onMount(() => {
    agenda = initial;
    items = initialItems;

    const timers = [
      ...steps.map((step, index) =>
        setTimeout(() => (agenda = step), FIRST_STEP_MS + index * STEP_MS),
      ),
      ...itemSteps.map((step, index) =>
        setTimeout(() => (items = step), FIRST_STEP_MS + index * STEP_MS),
      ),
    ];

    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  });

  setIsPhoneContext();
  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <div style:width="{width}px" class="max-w-full">
      <CallStoryFrame class="h-[640px] overflow-y-auto border-r border-border/70">
        <CallContextTab callId="call-story" {args} {enabled} {source} />
      </CallStoryFrame>
    </div>
    <Toaster />
  </Tooltip.Provider>
</QueryClientProvider>

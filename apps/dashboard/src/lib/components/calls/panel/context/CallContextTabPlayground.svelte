<script lang="ts">
  import type {
    CallAgenda,
    CallContextTabArgs,
    CallDoIt,
    CallEcho,
    CallNudgeOutcome,
  } from "$lib/components/calls/types";
  import type { CallContext } from "./types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { storyDoIt } from "$lib/components/calls/stories/liveFixtures";
  import CallContextTab from "./CallContextTab.svelte";
  import { EMPTY_CONTEXT, STORY_CONTEXT } from "./contextFixtures";

  type ContextMode = "populated" | "empty" | "error";

  interface Props {
    context?: ContextMode;
    echoes?: readonly CallEcho[];
    doIts?: readonly CallDoIt[];
    agenda?: CallAgenda | null;
    steps?: readonly CallAgenda[];
    width?: number;
  }

  const {
    context = "populated",
    echoes = [],
    doIts = [],
    agenda: initial = null,
    steps = [],
    width = 380,
  }: Props = $props();

  const MEMBER_IDS = ["member-grace", "member-alan"];
  const FIRST_STEP_MS = 300;
  const STEP_MS = 2400;

  let agenda = $state.raw<CallAgenda | null>(null);

  const source = (): Promise<CallContext> => {
    if (context === "error") return Promise.reject(new Error("The context request failed"));

    return Promise.resolve(context === "empty" ? EMPTY_CONTEXT : STORY_CONTEXT);
  };

  const args = $derived<CallContextTabArgs>({
    memberIds: MEMBER_IDS,
    echoes,
    agenda,
    doIts,
    nudge: () => Promise.resolve<CallNudgeOutcome>("sent"),
    doIt: storyDoIt("started"),
  });

  const queryClient = new QueryClient();

  onMount(() => {
    agenda = initial;

    const timers = steps.map((step, index) =>
      setTimeout(() => (agenda = step), FIRST_STEP_MS + index * STEP_MS),
    );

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
        <CallContextTab callId="call-story" {args} {source} />
      </CallStoryFrame>
    </div>
  </Tooltip.Provider>
</QueryClientProvider>

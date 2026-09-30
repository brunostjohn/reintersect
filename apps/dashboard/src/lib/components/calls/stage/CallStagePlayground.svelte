<script lang="ts">
  import type { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import type { CallEcho, CallPanelTab, CallViewerKind } from "$lib/components/calls/types";
  import type { RecordTarget } from "./live";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { Button, cn, setIsPhoneContext } from "@reintersect/ui";
  import { onMount, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_META } from "$lib/components/calls/stories/fixtures";
  import { storyDoIt } from "$lib/components/calls/stories/liveFixtures";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import CallStage from "./CallStage.svelte";
  import { captionsPreference } from "./live";

  interface Props {
    room: FakeCallRoom;
    initialOpen?: boolean;
    panelTab?: CallPanelTab;
    viewer?: CallViewerKind;
    liveEnabled?: boolean;
    canEnd?: boolean;
    endOutcome?: "ended" | "pending";
    toggle?: boolean;
    echo?: CallEcho;
    captions?: boolean;
    keepHearing?: boolean;
    class?: string;
  }

  const {
    room,
    initialOpen = false,
    panelTab = "chat",
    viewer = "member",
    liveEnabled = false,
    canEnd = true,
    endOutcome = "ended",
    toggle = false,
    echo,
    captions = false,
    keepHearing = false,
    class: className,
  }: Props = $props();

  const noop = () => undefined;

  const member = $derived(viewer === "member");
  const record = $derived<RecordTarget>({
    callId: "call-story",
    postId: "post-story",
    timelineOriginMs: room.timelineOriginMs,
    actions: { postToConversation: () => Promise.resolve(true) },
  });

  const END_DELAY_MS = 1200;

  const HEARING_REFRESH_MS = 4000;

  const end = () =>
    new Promise<void>((resolve) => {
      if (endOutcome === "pending") return;

      setTimeout(() => {
        room.finishEnded();
        resolve();
      }, END_DELAY_MS);
    });

  let panelOpen = $state(untrack(() => initialOpen));

  captionsPreference.on = untrack(() => captions);

  setIsPhoneContext();
  setStoryZero(() => ({ current: [], details: COMPLETE }));
  setSendKeyPreferencesContext("user-story");
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });

  onMount(() => {
    if (!echo) return;

    const arrival = setTimeout(() => room.pushEcho(echo));

    return () => clearTimeout(arrival);
  });

  onMount(() => {
    if (!keepHearing) return;

    const refresh = setInterval(() => {
      const newest = room.transcript.at(-1);

      if (!newest) return;

      const text = newest.text.endsWith(" ") ? newest.text.trimEnd() : `${newest.text} `;

      room.pushSegment({ ...newest, text });
    }, HEARING_REFRESH_MS);

    return () => clearInterval(refresh);
  });
</script>

<div class="flex h-dvh flex-col bg-background">
  {#if toggle}
    <div class="flex h-11 shrink-0 items-center gap-2 border-b border-border/70 px-3">
      <Button size="sm" variant="outline" onclick={() => (panelOpen = !panelOpen)}>
        {panelOpen ? "Close the panel" : "Open the panel"}
      </Button>
    </div>
  {/if}

  <CallStoryFrame class={cn("min-h-0 w-full flex-1", className)}>
    <CallStage
      {room}
      meta={STORY_META}
      {viewer}
      {liveEnabled}
      {canEnd}
      bind:panelOpen
      {panelTab}
      onLeave={noop}
      onEnd={end}
      onRejoin={noop}
      record={member ? record : undefined}
      doIt={member ? storyDoIt("started") : undefined}
    />
  </CallStoryFrame>
</div>

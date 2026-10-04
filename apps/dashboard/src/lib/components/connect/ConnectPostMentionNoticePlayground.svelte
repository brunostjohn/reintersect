<script lang="ts">
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ConnectPostMentionNotice from "./ConnectPostMentionNotice.svelte";
  import {
    STORY_DISCONNECTED_CIRCLE,
    STORY_REINTERSECT_CIRCLE,
    STORY_SLACK_CIRCLE,
  } from "./connectStoryFixtures";

  type NoticeState = "slack" | "reintersect" | "disconnected" | "loading" | "error" | "empty";

  interface Props {
    state?: NoticeState;
    mentioned?: boolean;
    width?: string;
  }

  const { state = "slack", mentioned = true, width = "w-[560px]" }: Props = $props();

  const circle = $derived.by(() => {
    if (state === "reintersect") return STORY_REINTERSECT_CIRCLE;
    if (state === "disconnected") return STORY_DISCONNECTED_CIRCLE;

    return STORY_SLACK_CIRCLE;
  });

  const connectionView = () => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: undefined, details: COMPLETE };

    return { current: circle.connectPeer, details: COMPLETE };
  };

  setStoryZero((queryName) =>
    queryName === "connect.forCircle"
      ? connectionView()
      : { current: undefined, details: COMPLETE },
  );
</script>

<div class="min-h-screen bg-background p-4 text-foreground">
  <section class={["mx-auto flex max-w-full flex-col rounded-2xl border bg-card p-4", width]}>
    <p class="text-lg font-semibold">Pricing for the Rocicorp pilot</p>
    <p class="mt-2 text-sm">
      <span class="rounded bg-muted px-1 font-medium">@Reintersect</span>
      what did we agree on pricing last week?
    </p>
    <ConnectPostMentionNotice teamId={circle.id} {mentioned} />
  </section>
</div>

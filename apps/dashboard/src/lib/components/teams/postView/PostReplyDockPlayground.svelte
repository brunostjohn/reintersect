<script lang="ts">
  import type { DecisionPost } from "./types";
  import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import {
    STORY_DISCONNECTED_CIRCLE,
    STORY_HOST_GONE_CIRCLE,
  } from "$lib/components/connect/connectStoryFixtures";
  import { floatingReplyPane } from "./floatingReplyPane.svelte";
  import PostReplyDock from "./PostReplyDock.svelte";
  import { provideThreadComposerState } from "./threadComposerState.svelte";

  interface Props {
    state?: "loading" | "disconnected" | "host-gone" | "no-counterpart";
  }

  const { state = "disconnected" }: Props = $props();

  const circle = $derived(
    state === "host-gone" ? STORY_HOST_GONE_CIRCLE : STORY_DISCONNECTED_CIRCLE,
  );
  const connection = $derived.by(() => {
    if (state === "loading") return undefined;

    const identity = connectIdentity(circle.connectPeer);

    return state === "no-counterpart" ? { ...identity, counterpart: undefined } : identity;
  });
  const post = $derived({ id: "post-story", teamId: circle.id } as unknown as DecisionPost);

  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
  provideCircleWritable(() => false);
  provideThreadComposerState();

  const pane = floatingReplyPane(() => null);
</script>

<div class="flex min-h-64 flex-col justify-end bg-background text-foreground">
  <PostReplyDock {post} {pane} controller={undefined} {connection} />
</div>

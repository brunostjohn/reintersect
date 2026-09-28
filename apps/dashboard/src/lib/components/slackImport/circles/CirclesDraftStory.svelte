<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleDraftChannel, CircleDraftGroupSource } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { CirclesDraft } from "./circlesDraft.svelte";
  import { STORY_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";

  interface Props {
    children: Snippet<[CirclesDraft]>;
    groups?: readonly CircleDraftGroupSource[];
    channels?: readonly CircleDraftChannel[];
    prepare?: (draft: CirclesDraft) => void;
  }

  const { children, groups = STORY_GROUPS, channels = STORY_CHANNELS, prepare }: Props = $props();

  setIsPhoneContext();

  const draft = new CirclesDraft(() => ({ groups, channels }));

  $effect.pre(() => {
    untrack(() => prepare?.(draft));
  });
</script>

<div class="w-full max-w-[560px] bg-background text-foreground">{@render children(draft)}</div>

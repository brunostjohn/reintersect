<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import Lock from "@lucide/svelte/icons/lock";
  import {
    hasQueryData,
    type StoryGateLabel,
    settledQuery,
    useStoryEditorAdapter,
  } from "@reintersect/tiptap-svelte";
  import { storyTypingText } from "./typingContextLabel";

  interface Props {
    gate: StoryGate;
  }

  const { gate }: Props = $props();

  const adapter = useStoryEditorAdapter();
  const query = adapter?.useGateLabel(() => gate) ?? settledQuery<StoryGateLabel>();

  const gateLabel = $derived(hasQueryData(query) ? query.current : undefined);
  const text = $derived(storyTypingText({ gated: true, gateLabel, workspaceName: "" }));
</script>

<p
  class="m-0 inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-muted/60 px-2.5 text-xs leading-4 text-foreground/80"
>
  <Lock class="size-3 shrink-0" aria-hidden="true" />
  <span class="min-w-0 truncate">{text}</span>
</p>

<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { BoardInvocationTarget } from "./types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import BoardAppInvocations from "./BoardAppInvocations.svelte";
  import { provideBoardAppInvocations } from "./boardInvocationsContext.svelte";

  interface Props {
    view: StoryZeroView;
    target: BoardInvocationTarget;
    body: string;
  }

  const { view, target, body }: Props = $props();

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setStoryZero(
    () => view,
    () => Promise.resolve(),
  );
  provideBoardAppInvocations(() => "circle-story");
</script>

<PrimitiveStoryFrame>
  <div class="flex flex-col gap-2 py-2">
    <p class="px-4 text-base">{body}</p>
    <BoardAppInvocations {target} class="px-4" />
  </div>
</PrimitiveStoryFrame>

<script module lang="ts">
  export type DndCallsRingStoryState = "on" | "off" | "loading" | "error";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import DndCallsRingSetting from "./DndCallsRingSetting.svelte";

  interface Props {
    setting: DndCallsRingStoryState;
    theme?: StoryTheme;
  }

  const { setting, theme }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  let dndCallsRing = $state(untrack(() => setting === "on"));

  setStoryZero(
    (queryName) => {
      if (queryName !== "people.meMember") return { current: undefined, details: COMPLETE };
      if (setting === "loading") return { current: undefined, details: UNKNOWN };
      if (setting === "error") return { current: undefined, details: ERRORED };

      return { current: { id: "member-story", dndCallsRing }, details: COMPLETE };
    },
    ({ args }) => {
      dndCallsRing = (args as { enabled: boolean }).enabled;

      return Promise.resolve();
    },
  );
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme}>
    <div class="@container mx-auto w-full max-w-[704px] px-4 sm:px-10">
      <DndCallsRingSetting />
    </div>
  </PrimitiveStoryFrame>
</QueryClientProvider>

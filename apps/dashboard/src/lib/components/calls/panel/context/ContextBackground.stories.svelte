<script module lang="ts">
  import type { CallContext } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ContextBackground from "./ContextBackground.svelte";
  import {
    EMPTY_CONTEXT,
    STORY_CONTEXT,
    STORY_CONTEXT_RELATED_ONLY,
    STORY_CONTEXT_WITHOUT_LAST_CALL,
  } from "./contextFixtures";

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const open = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Background" }));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context background",
    component: ContextBackground,
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";

  setIsPhoneContext();
  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
</script>

{#snippet background(context: CallContext, expanded = false, width = 360)}
  <CallStoryFrame class="min-h-[520px] p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <ContextBackground {context} {expanded} onopen={() => undefined} />
    </div>
  </CallStoryFrame>
{/snippet}

<Story asChild name="Collapsed">{@render background(STORY_CONTEXT)}</Story>

<Story asChild name="Opening" play={open}>{@render background(STORY_CONTEXT)}</Story>

<Story asChild name="Expanded">{@render background(STORY_CONTEXT, true)}</Story>

<Story asChild name="Expanded without a last call">
  {@render background(STORY_CONTEXT_WITHOUT_LAST_CALL, true)}
</Story>

<Story asChild name="Nothing in the background renders nothing">
  {@render background(STORY_CONTEXT_RELATED_ONLY)}
</Story>

<Story asChild name="Empty renders nothing">{@render background(EMPTY_CONTEXT)}</Story>

<Story asChild name="Expanded at the panel floor">
  {@render background(STORY_CONTEXT, true, PANEL_FLOOR_PX)}
</Story>

<Story asChild name="Expanded on a phone" globals={phone}>
  {@render background(STORY_CONTEXT, true, 320)}
</Story>

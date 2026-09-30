<script module lang="ts">
  import type { CallDoIt, CallLiveItem, DoItStart } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Toaster } from "svelte-sonner";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ContextThisCall from "./ContextThisCall.svelte";
  import {
    STORY_ITEM_DO_ITS,
    STORY_ITEM_LIST,
    STORY_ITEMS,
    STORY_REASSIGN_TARGETS,
    STORY_VIEWER_MEMBER_ID,
  } from "./contextFixtures";

  interface ListStory {
    readonly items: readonly CallLiveItem[];
    readonly doIts?: readonly CallDoIt[];
    readonly blocked?: boolean;
    readonly width?: number;
  }

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const settled = () => Promise.resolve();

  const started = () => Promise.resolve<DoItStart>("started");

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context this call",
    component: ContextThisCall,
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  setIsPhoneContext();
</script>

{#snippet list({ items, doIts = [], blocked = false, width = 360 }: ListStory)}
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <ContextThisCall
        {items}
        viewerMemberId={STORY_VIEWER_MEMBER_ID}
        reassignTargets={STORY_REASSIGN_TARGETS}
        {doIts}
        doItBlocked={blocked}
        ondismiss={settled}
        onreassign={settled}
        ondoit={started}
      />
    </div>
  </CallStoryFrame>
  <Toaster />
{/snippet}

<Story asChild name="Populated">{@render list({ items: STORY_ITEM_LIST })}</Story>

<Story asChild name="One agreement">{@render list({ items: [STORY_ITEMS.agreement] })}</Story>

<Story asChild name="Empty renders nothing">{@render list({ items: [] })}</Story>

<Story asChild name="Only dismissed renders nothing">
  {@render list({ items: [STORY_ITEMS.dismissed] })}
</Story>

<Story asChild name="An ask running">
  {@render list({ items: STORY_ITEM_LIST, doIts: [STORY_ITEM_DO_ITS.running] })}
</Story>

<Story asChild name="An ask done">
  {@render list({ items: STORY_ITEM_LIST, doIts: [STORY_ITEM_DO_ITS.done] })}
</Story>

<Story asChild name="An ask failed">
  {@render list({ items: STORY_ITEM_LIST, doIts: [STORY_ITEM_DO_ITS.failed] })}
</Story>

<Story asChild name="No model">{@render list({ items: STORY_ITEM_LIST, blocked: true })}</Story>

<Story asChild name="At the panel floor">
  {@render list({ items: [STORY_ITEMS.long, ...STORY_ITEM_LIST], width: PANEL_FLOOR_PX })}
</Story>

<Story asChild name="On a phone" globals={phone}>
  {@render list({ items: STORY_ITEM_LIST, width: 320 })}
</Story>

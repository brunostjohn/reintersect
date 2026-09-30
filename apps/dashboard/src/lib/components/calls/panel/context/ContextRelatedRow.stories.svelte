<script module lang="ts">
  import type { CallRelated } from "@reintersect/backend/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ContextRelatedRow from "./ContextRelatedRow.svelte";
  import { STORY_RELATED } from "./contextFixtures";

  const [decision, commitment, conversation, reply, call] = STORY_RELATED;

  const long = decision && {
    ...decision,
    id: "related-long",
    title:
      "Every R&D claim goes through the accountant first, with the payroll split, the contractor invoices and both directors' sign-off attached before anything is filed",
  };

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context related row",
    component: ContextRelatedRow,
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  setIsPhoneContext();
</script>

{#snippet row(related: CallRelated | undefined, width = 360)}
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <div class="-mx-2">
        {#if related}
          <ContextRelatedRow {related} onopen={() => undefined} />
        {/if}
      </div>
    </div>
  </CallStoryFrame>
{/snippet}

<Story asChild name="Settled">{@render row(decision)}</Story>

<Story asChild name="Still open">{@render row(commitment)}</Story>

<Story asChild name="Conversation">{@render row(conversation)}</Story>

<Story asChild name="Reply">{@render row(reply)}</Story>

<Story asChild name="Earlier call without a quote or circle">{@render row(call)}</Story>

<Story asChild name="Without a date">
  {@render row(conversation && { ...conversation, at: null })}
</Story>

<Story asChild name="Long title wraps at the panel floor">
  {@render row(long, PANEL_FLOOR_PX)}
</Story>

<Story asChild name="On a phone" globals={phone}>{@render row(commitment, 320)}</Story>

<script module lang="ts">
  import type { CallAgenda } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import { STORY_AGENDA } from "$lib/components/calls/stories/liveFixtures";
  import ContextStillOpen from "./ContextStillOpen.svelte";
  import ContextStillOpenPlayground from "./ContextStillOpenPlayground.svelte";

  const coverUpTo = (count: number): CallAgenda => ({
    ...STORY_AGENDA.allCovered,
    items: STORY_AGENDA.allCovered.items.map((item, index) =>
      index < count ? item : { ...item, coveredAt: null, coveredQuote: null, coveredSeq: null },
    ),
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context still open",
    component: ContextStillOpen,
  });
</script>

<Story asChild name="Absent renders nothing">
  <ContextStillOpenPlayground agenda={null} />
</Story>

<Story asChild name="Populated">
  <ContextStillOpenPlayground agenda={STORY_AGENDA.open} />
</Story>

<Story asChild name="One ticking">
  <ContextStillOpenPlayground agenda={STORY_AGENDA.open} steps={[STORY_AGENDA.oneCovered]} />
</Story>

<Story asChild name="Ticking one after another">
  <ContextStillOpenPlayground
    agenda={STORY_AGENDA.open}
    steps={[coverUpTo(1), coverUpTo(2), coverUpTo(3)]}
  />
</Story>

<Story asChild name="One covered">
  <ContextStillOpenPlayground agenda={STORY_AGENDA.oneCovered} />
</Story>

<Story asChild name="Last one ticking">
  <ContextStillOpenPlayground agenda={coverUpTo(2)} steps={[STORY_AGENDA.allCovered]} />
</Story>

<Story asChild name="All covered">
  <ContextStillOpenPlayground agenda={STORY_AGENDA.allCovered} />
</Story>

<Story asChild name="At the panel floor">
  <ContextStillOpenPlayground agenda={STORY_AGENDA.oneCovered} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="One ticking on a phone" globals={phone}>
  <ContextStillOpenPlayground
    agenda={STORY_AGENDA.open}
    steps={[STORY_AGENDA.oneCovered]}
    width={320}
  />
</Story>

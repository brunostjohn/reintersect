<script module lang="ts">
  import type { CallRelated } from "@reintersect/backend/schema";
  import type {
    CallDoIt,
    CallEcho,
    CallNudgeOutcome,
    DoItStart,
  } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { ECHO_FIXTURES, ECHO_MIXED_LIST } from "$lib/components/calls/echo/echoFixtures";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ContextRelated from "./ContextRelated.svelte";
  import { STORY_MIXED_DO_ITS, STORY_RELATED, STORY_TOPICS } from "./contextFixtures";

  interface RelatedStory {
    readonly topics?: readonly string[];
    readonly echoes?: readonly CallEcho[];
    readonly related?: readonly CallRelated[];
    readonly loading?: boolean;
    readonly doIts?: readonly CallDoIt[];
    readonly width?: number;
  }

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context related",
    component: ContextRelated,
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  setIsPhoneContext();
</script>

{#snippet section({
  topics = STORY_TOPICS,
  echoes = [],
  related = [],
  loading = false,
  doIts = [],
  width = 360,
}: RelatedStory)}
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <ContextRelated
        {topics}
        {echoes}
        {related}
        {loading}
        onecho={noop}
        onrelated={noop}
        onnudge={() => Promise.resolve<CallNudgeOutcome>("sent")}
        {doIts}
        ondoit={() => Promise.resolve<DoItStart>("started")}
      />
    </div>
  </CallStoryFrame>
{/snippet}

<Story asChild name="Echoes, then related">
  {@render section({
    echoes: [ECHO_FIXTURES.request, ECHO_FIXTURES.commitment],
    related: STORY_RELATED,
  })}
</Story>

<Story asChild name="Related only">{@render section({ related: STORY_RELATED })}</Story>

<Story asChild name="Echoes only, no topic yet">
  {@render section({ topics: [], echoes: ECHO_MIXED_LIST, doIts: STORY_MIXED_DO_ITS })}
</Story>

<Story asChild name="Loading">{@render section({ topics: [], loading: true })}</Story>

<Story asChild name="Loading under echoes">
  {@render section({ topics: [], echoes: [ECHO_FIXTURES.decision], loading: true })}
</Story>

<Story asChild name="Empty renders nothing">{@render section({})}</Story>

<Story asChild name="At the panel floor">
  {@render section({
    echoes: [ECHO_FIXTURES.request],
    related: STORY_RELATED,
    width: PANEL_FLOOR_PX,
  })}
</Story>

<Story asChild name="On a phone" globals={phone}>
  {@render section({ echoes: [ECHO_FIXTURES.kept], related: STORY_RELATED, width: 320 })}
</Story>

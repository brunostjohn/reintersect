<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { ECHO_MIXED_LIST } from "$lib/components/calls/echo/echoFixtures";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import { STORY_AGENDA } from "$lib/components/calls/stories/liveFixtures";
  import CallContextTab from "./CallContextTab.svelte";
  import CallContextTabPlayground from "./CallContextTabPlayground.svelte";
  import { STORY_ITEM_LIST, STORY_ITEMS, STORY_MIXED_DO_ITS } from "./contextFixtures";

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const arriving = [
    [STORY_ITEMS.agreement, STORY_ITEMS.mine],
    [STORY_ITEMS.ask, STORY_ITEMS.agreement, STORY_ITEMS.mine],
    [STORY_ITEMS.note, STORY_ITEMS.ask, STORY_ITEMS.agreement, STORY_ITEMS.mine],
  ];

  const openBackground = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Background" }));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context tab",
    component: CallContextTab,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Everything">
  <CallContextTabPlayground
    items={STORY_ITEM_LIST}
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
    topicsRevision={2}
  />
</Story>

<Story asChild name="Everything, background open" play={openBackground}>
  <CallContextTabPlayground
    items={STORY_ITEM_LIST}
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
    topicsRevision={2}
  />
</Story>

<Story asChild name="Items arriving">
  <CallContextTabPlayground itemSteps={arriving} context="relatedOnly" topicsRevision={1} />
</Story>

<Story asChild name="Ticking into Covered">
  <CallContextTabPlayground
    agenda={STORY_AGENDA.open}
    steps={[STORY_AGENDA.oneCovered]}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
  />
</Story>

<Story asChild name="Everything at the panel floor">
  <CallContextTabPlayground
    items={[...STORY_ITEM_LIST, STORY_ITEMS.long]}
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
    width={PANEL_FLOOR_PX}
  />
</Story>

<Story asChild name="Everything on a phone" globals={phone}>
  <CallContextTabPlayground
    items={STORY_ITEM_LIST}
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
    width={320}
  />
</Story>

<Story asChild name="This call before memory">
  <CallContextTabPlayground items={STORY_ITEM_LIST} context="empty" />
</Story>

<Story asChild name="Related loading">
  <CallContextTabPlayground
    items={[STORY_ITEMS.agreement]}
    echoes={ECHO_MIXED_LIST.slice(0, 2)}
    context="loading"
    topicsRevision={1}
  />
</Story>

<Story asChild name="Loading without topics">
  <CallContextTabPlayground items={[STORY_ITEMS.agreement]} context="loading" />
</Story>

<Story asChild name="Related only">
  <CallContextTabPlayground context="relatedOnly" topicsRevision={1} />
</Story>

<Story asChild name="Background only">
  <CallContextTabPlayground context="backgroundOnly" />
</Story>

<Story asChild name="Background only, open" play={openBackground}>
  <CallContextTabPlayground context="backgroundOnly" />
</Story>

<Story asChild name="Now and still open before memory">
  <CallContextTabPlayground
    context="empty"
    agenda={STORY_AGENDA.allCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
  />
</Story>

<Story asChild name="Memory extras off">
  <CallContextTabPlayground
    enabled={false}
    items={STORY_ITEM_LIST}
    echoes={ECHO_MIXED_LIST.slice(0, 3)}
    topicsRevision={1}
  />
</Story>

<Story asChild name="Memory extras off, nothing yet">
  <CallContextTabPlayground enabled={false} />
</Story>

<Story asChild name="Empty">
  <CallContextTabPlayground context="empty" />
</Story>

<Story asChild name="Couldn't load">
  <CallContextTabPlayground context="error" />
</Story>

<Story asChild name="Couldn't load, with items">
  <CallContextTabPlayground context="error" items={STORY_ITEM_LIST} />
</Story>

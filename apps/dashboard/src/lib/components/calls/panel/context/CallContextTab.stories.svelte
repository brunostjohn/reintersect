<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { ECHO_MIXED_LIST } from "$lib/components/calls/echo/echoFixtures";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import { STORY_AGENDA } from "$lib/components/calls/stories/liveFixtures";
  import CallContextTab from "./CallContextTab.svelte";
  import CallContextTabPlayground from "./CallContextTabPlayground.svelte";
  import { STORY_MIXED_DO_ITS } from "./contextFixtures";

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context tab",
    component: CallContextTab,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Everything">
  <CallContextTabPlayground
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
  />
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
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
    width={PANEL_FLOOR_PX}
  />
</Story>

<Story asChild name="Everything on a phone" globals={phone}>
  <CallContextTabPlayground
    agenda={STORY_AGENDA.oneCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
    width={320}
  />
</Story>

<Story asChild name="Memory only">
  <CallContextTabPlayground />
</Story>

<Story asChild name="Now and still open before memory">
  <CallContextTabPlayground
    context="empty"
    agenda={STORY_AGENDA.allCovered}
    echoes={ECHO_MIXED_LIST}
    doIts={STORY_MIXED_DO_ITS}
  />
</Story>

<Story asChild name="Empty">
  <CallContextTabPlayground context="empty" />
</Story>

<Story asChild name="Couldn't load">
  <CallContextTabPlayground context="error" />
</Story>

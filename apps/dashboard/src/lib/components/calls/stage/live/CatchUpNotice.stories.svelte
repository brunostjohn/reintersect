<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CatchUpNotice from "./CatchUpNotice.svelte";
  import CatchUpNoticePlayground from "./CatchUpNoticePlayground.svelte";
  import { CATCH_UP_FIXTURES } from "./catchUpFixtures";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Catch-up notice",
    component: CatchUpNotice,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Headline only">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.headlineOnly} />
</Story>

<Story asChild name="One line">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.oneLine} />
</Story>

<Story asChild name="Three lines">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.threeLines} />
</Story>

<Story asChild name="Five lines">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.fiveLines} />
</Story>

<Story asChild name="Note for you">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.noteForYou} />
</Story>

<Story asChild name="Nothing missed">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.nothingMissed} />
</Story>

<Story asChild name="Not listening">
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.notListened} />
</Story>

<Story asChild name="Phone" globals={PHONE}>
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.fiveLines} />
</Story>

<Story asChild name="Phone nothing missed" globals={PHONE}>
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.nothingMissed} />
</Story>

<Story asChild name="Phone headline only" globals={PHONE}>
  <CatchUpNoticePlayground catchUp={CATCH_UP_FIXTURES.headlineOnly} />
</Story>

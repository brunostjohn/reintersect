<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    WEB_DETAILS_FAILED,
    WEB_DETAILS_HERO,
    WEB_DETAILS_NO_IMAGE,
    WEB_DETAILS_THUMB,
  } from "./connectorRecordFixtures";
  import WebReferenceStoryHarness from "./WebReferenceStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Web/Link Preview",
    component: WebReferenceStoryHarness,
  });

  const WEB_DETAILS_PENDING = { ...WEB_DETAILS_HERO, crawlStatus: "pending" as const };
</script>

<Story name="Loading" args={{ mode: "loading", details: WEB_DETAILS_HERO }} />
<Story name="Fetching" args={{ mode: "fetching", details: WEB_DETAILS_HERO }} />
<Story name="Ready hero" args={{ mode: "ready", details: WEB_DETAILS_HERO }} />
<Story name="Ready thumbnail" args={{ mode: "ready", details: WEB_DETAILS_THUMB }} />
<Story name="Ready without image" args={{ mode: "ready", details: WEB_DETAILS_NO_IMAGE }} />
<Story name="Crawling" args={{ mode: "ready", details: WEB_DETAILS_PENDING }} />
<Story name="Placeholder" args={{ mode: "placeholder", details: WEB_DETAILS_HERO }} />
<Story name="Failed crawl" args={{ mode: "ready", details: WEB_DETAILS_FAILED }} />
<Story name="Removed" args={{ mode: "removed", details: WEB_DETAILS_HERO }} />

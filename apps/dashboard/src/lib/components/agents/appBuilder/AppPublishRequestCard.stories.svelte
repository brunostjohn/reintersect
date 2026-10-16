<script module lang="ts">
  import type { PublishRequestView } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppPublishRequestCard from "./AppPublishRequestCard.svelte";
  import { accessChangesLine } from "./appBuilderParts";
  import { STORY_APP_ID, STORY_PROPOSAL, storyRequest } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/App publish request card",
    component: AppPublishRequestCard,
  });

  const APP = { appId: STORY_APP_ID, name: "Standup Poll", iconAssetId: null };

  const REVIEW = "/apps/install?publish=request-standup-poll";

  const FIRST_PUBLISH = accessChangesLine(STORY_PROPOSAL);

  const NOTHING_NEW = accessChangesLine({ firstPublish: false, accessChanges: [] });

  const MORE_ACCESS = accessChangesLine({
    firstPublish: false,
    accessChanges: ["scopes", "egress_hosts", "domains", "events", "mcp", "actions"],
  });

  const ready = (fields: Parameters<typeof storyRequest>[0] = {}): PublishRequestView => ({
    _tag: "ready",
    request: storyRequest(fields),
  });
</script>

{#snippet card(view: PublishRequestView, accessLine = FIRST_PUBLISH)}
  <div class="bg-background mx-auto max-w-xl p-4">
    <AppPublishRequestCard
      app={APP}
      versionNumber={3}
      {accessLine}
      {view}
      reviewHref={REVIEW}
      onRetry={() => undefined}
    />
  </div>
{/snippet}

<Story name="Status loading" asChild>{@render card({ _tag: "loading" })}</Story>

<Story name="Status failed to load" asChild>{@render card({ _tag: "failed" })}</Story>

<Story name="Status hidden from this viewer" asChild>{@render card({ _tag: "hidden" })}</Story>

<Story name="Waiting for a workspace admin" asChild>{@render card(ready())}</Story>

<Story name="You review this" asChild>{@render card(ready({ canDecide: true }))}</Story>

<Story name="Update asking for more access" asChild>
  {@render card(ready({ canDecide: true }), MORE_ACCESS)}
</Story>

<Story name="Update asking for nothing new" asChild>{@render card(ready(), NOTHING_NEW)}</Story>

<Story name="Published" asChild>
  {@render card(ready({ status: "approved", decidedBy: "Maya Chen" }))}
</Story>

<Story name="Declined" asChild>
  {@render card(ready({ status: "declined", decidedBy: "Maya Chen" }))}
</Story>

<Story name="Replaced by a newer request" asChild>
  {@render card(ready({ status: "superseded" }))}
</Story>

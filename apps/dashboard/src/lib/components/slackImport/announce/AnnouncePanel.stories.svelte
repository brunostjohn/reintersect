<script module lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { partnersRow } from "$lib/components/slackImport/partners/partnersStoryFixtures";
  import SlackPanelStoryProvider from "$lib/components/slackImport/story/SlackPanelStoryProvider.svelte";
  import { storyImportRow } from "$lib/components/slackImport/story/slackStoryFixtures";
  import AnnouncePanel from "./AnnouncePanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Announce panel",
    component: AnnouncePanel,
  });

  const ROW = storyImportRow();
  const PRIVATE_ONLY_ROW = storyImportRow({
    groups: ROW.groups.map((group) => ({
      ...group,
      channels: group.channels.map((channel) => ({ ...channel, isPrivate: true })),
    })),
  });

  const EXPORT_ONLY_ROW = storyImportRow({ source: "export", connectedAt: null });

  const NO_INVITES_ROW = storyImportRow({ invitedCount: 0 });

  const CLAIMED_DOMAIN_ROW = { ...ROW, emailDomain: "acme.com" };

  const SENT_ROW = storyImportRow({ wizardStep: "extras", announcedAt: Date.UTC(2026, 8, 24) });

  const NOT_SENT_ROW = storyImportRow({ wizardStep: "extras" });

  const PARTNERS_ROW = partnersRow({ wizardStep: "announce" });

  const PARTNER_POSTED_ROW = partnersRow({
    wizardStep: "announce",
    posted: ["ext-globex-launch"],
  });

  const PARTNERS_REVIEW_ROW = {
    ...partnersRow({ wizardStep: "extras", posted: ["ext-globex-launch", "ext-initech-pilot"] }),
    announcedAt: Date.UTC(2026, 9, 2),
  };

  const seedNotInChannel = (client: QueryClient) => {
    client.getMutationCache().build(
      client,
      { mutationKey: ["slackImport", "announce"] },
      {
        context: undefined,
        data: { results: [{ channelId: "general", outcome: "not_in_channel" }] },
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: false,
        status: "success",
        variables: { importId: ROW.id, channelIds: ["general"], text: "Hello" },
        submittedAt: 1,
      },
    );
  };

  const noop = () => undefined;
</script>

<Story asChild name="Loading">
  <SlackPanelStoryProvider zero="loading">
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Error">
  <SlackPanelStoryProvider zero="error">
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="No public channel">
  <SlackPanelStoryProvider row={PRIVATE_ONLY_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Export only">
  <SlackPanelStoryProvider row={EXPORT_ONLY_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Populated">
  <SlackPanelStoryProvider row={ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Nobody invited">
  <SlackPanelStoryProvider row={NO_INVITES_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Not in channel">
  <SlackPanelStoryProvider row={ROW} seed={seedNotInChannel}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Claimed domain">
  <SlackPanelStoryProvider row={CLAIMED_DOMAIN_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Reviewing, sent">
  <SlackPanelStoryProvider row={SENT_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Reviewing, not sent">
  <SlackPanelStoryProvider row={NOT_SENT_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Partner invites">
  <SlackPanelStoryProvider row={PARTNERS_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Partner invites, one already posted">
  <SlackPanelStoryProvider row={PARTNER_POSTED_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story
  asChild
  name="Partner invites at phone width"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  <SlackPanelStoryProvider row={PARTNERS_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Reviewing, partner invites">
  <SlackPanelStoryProvider row={PARTNERS_REVIEW_ROW}>
    {#snippet children(importState, actions)}
      <AnnouncePanel {importState} {actions} reviewing onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<script module lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { SlackBotMissingError } from "@reintersect/effect/errors";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { partnersRow } from "$lib/components/chatImport/partners/partnersStoryFixtures";
  import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
  import AnnouncePanel from "./AnnouncePanel.svelte";
  import SlackAnnounceStoryHarness from "./SlackAnnounceStoryHarness.svelte";

  type StoryOutcome = "not_in_channel" | "is_archived" | "restricted" | "failed";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Announce panel",
    component: AnnouncePanel,
  });

  const withApp = (row: ChatImportRow) => ({ ...row, slackBotConnected: true });

  const ROW = withApp(storyImportRow());

  const NEEDS_RECONNECT_ROW = storyImportRow({ slackBotConnected: false });

  const NEEDS_RECONNECT_PARTNERS_ROW = {
    ...partnersRow({ wizardStep: "announce" }),
    slackBotConnected: false,
  };

  const PRIVATE_ONLY_ROW = storyImportRow({
    groups: ROW.groups.map((group) => ({
      ...group,
      channels: group.channels.map((channel) => ({ ...channel, isPrivate: true })),
    })),
  });

  const EXPORT_ONLY_ROW = storyImportRow({ source: "export", connectedAt: null });

  const NO_INVITES_ROW = withApp(storyImportRow({ invitedCount: 0 }));

  const SENT_ROW = withApp(
    storyImportRow({ wizardStep: "extras", announcedAt: Date.UTC(2026, 8, 24) }),
  );

  const NOT_SENT_ROW = withApp(storyImportRow({ wizardStep: "extras" }));

  const PARTNERS_ROW = withApp(partnersRow({ wizardStep: "announce" }));

  const PARTNER_POSTED_ROW = withApp(
    partnersRow({
      wizardStep: "announce",
      posted: ["ext-globex-launch"],
    }),
  );

  const PARTNERS_REVIEW_ROW = {
    ...withApp(
      partnersRow({ wizardStep: "extras", posted: ["ext-globex-launch", "ext-initech-pilot"] }),
    ),
    announcedAt: Date.UTC(2026, 9, 2),
  };

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const ANNOUNCED_GENERAL = {
    importId: ROW.id,
    channelIds: ["general"],
    partnerChannelIds: [],
    text: "Hello",
  };

  const seedOutcome = (outcome: StoryOutcome) => (client: QueryClient) => {
    client.getMutationCache().build(
      client,
      { mutationKey: ["chatImport", "announce"] },
      {
        context: undefined,
        data: { results: [{ channelId: "general", outcome }] },
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: false,
        status: "success",
        variables: ANNOUNCED_GENERAL,
        submittedAt: 1,
      },
    );
  };

  const seedBotMissing = (client: QueryClient) => {
    const error = Object.assign(new Error("Story announcement failure"), {
      _tag: "EffectQueryFailure",
      failure: new SlackBotMissingError(),
    });

    client.getMutationCache().build(
      client,
      { mutationKey: ["chatImport", "announce"] },
      {
        context: undefined,
        data: undefined,
        error,
        failureCount: 1,
        failureReason: error,
        isPaused: false,
        status: "error",
        variables: ANNOUNCED_GENERAL,
        submittedAt: 1,
      },
    );
  };
</script>

<Story asChild name="Loading">
  <SlackAnnounceStoryHarness zero="loading" />
</Story>

<Story asChild name="No public channel">
  <SlackAnnounceStoryHarness row={PRIVATE_ONLY_ROW} />
</Story>

<Story asChild name="Export only">
  <SlackAnnounceStoryHarness row={EXPORT_ONLY_ROW} />
</Story>

<Story asChild name="Populated">
  <SlackAnnounceStoryHarness row={ROW} />
</Story>

<Story asChild name="Nobody invited">
  <SlackAnnounceStoryHarness row={NO_INVITES_ROW} />
</Story>

<Story asChild name="Claimed domain">
  <SlackAnnounceStoryHarness row={ROW} emailDomain="acme.com" />
</Story>

<Story asChild name="Not in channel">
  <SlackAnnounceStoryHarness row={ROW} seed={seedOutcome("not_in_channel")} />
</Story>

<Story asChild name="Archived channel">
  <SlackAnnounceStoryHarness row={ROW} seed={seedOutcome("is_archived")} />
</Story>

<Story asChild name="Restricted channel">
  <SlackAnnounceStoryHarness row={ROW} seed={seedOutcome("restricted")} />
</Story>

<Story asChild name="Send failed">
  <SlackAnnounceStoryHarness row={ROW} seed={seedOutcome("failed")} />
</Story>

<Story asChild name="Reviewing, sent">
  <SlackAnnounceStoryHarness row={SENT_ROW} reviewing />
</Story>

<Story asChild name="Reviewing, not sent">
  <SlackAnnounceStoryHarness row={NOT_SENT_ROW} reviewing />
</Story>

<Story asChild name="Phone" globals={PHONE}>
  <SlackAnnounceStoryHarness row={ROW} />
</Story>

<Story asChild name="Phone, not in channel" globals={PHONE}>
  <SlackAnnounceStoryHarness row={ROW} seed={seedOutcome("not_in_channel")} />
</Story>

<Story asChild name="Needs reconnect">
  <SlackAnnounceStoryHarness row={NEEDS_RECONNECT_ROW} />
</Story>

<Story asChild name="Phone, needs reconnect" globals={PHONE}>
  <SlackAnnounceStoryHarness row={NEEDS_RECONNECT_ROW} />
</Story>

<Story asChild name="Needs reconnect, partner invites">
  <SlackAnnounceStoryHarness row={NEEDS_RECONNECT_PARTNERS_ROW} />
</Story>

<Story asChild name="Needs reconnect after Slack refused the app">
  <SlackAnnounceStoryHarness row={ROW} seed={seedBotMissing} />
</Story>

<Story asChild name="Partner invites">
  <SlackAnnounceStoryHarness row={PARTNERS_ROW} />
</Story>

<Story asChild name="Partner invites, one already posted">
  <SlackAnnounceStoryHarness row={PARTNER_POSTED_ROW} />
</Story>

<Story asChild name="Partner invites at phone width" globals={PHONE}>
  <SlackAnnounceStoryHarness row={PARTNERS_ROW} />
</Story>

<Story asChild name="Reviewing, partner invites">
  <SlackAnnounceStoryHarness row={PARTNERS_REVIEW_ROW} reviewing />
</Story>

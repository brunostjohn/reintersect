<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import {
    storyExportPart,
    storyImportRow,
  } from "$lib/components/chatImport/story/slackStoryFixtures";
  import NoPermission from "$lib/components/notifications/NoPermission.svelte";
  import HomeSetupPlayground from "./HomeSetupPlayground.svelte";
  import HomeSetupStory from "./HomeSetupStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Home/Above the inbox",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto flex w-full max-w-[704px] flex-col gap-6 px-4 py-10 sm:px-10";
  const noop = () => undefined;
  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const sayHiStep = () => document.body.querySelector('[data-setup-item="first-post"]');

  const offersSayHi = async () => {
    const step = await waitFor(() => {
      const found = sayHiStep();

      if (!found) throw new Error("The Say hi step has not rendered");

      return found;
    });

    await expect(step.textContent).toContain("Say hi in");
    await expect(step.getAttribute("href")).toBe("/circles/general");
  };

  const ticksSayHi = async () => {
    await waitFor(() =>
      expect(document.body.querySelector('[data-setup-item="decision"]')).not.toBeNull(),
    );
    await expect(sayHiStep()).toBeNull();
  };

  const expandChatImport = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "Your Slack history is here" }));
  };

  const SLACK_BASE = storyImportRow({ wizardStep: "done", optionsConfirmedAt: 1, announcedAt: 1 });
  const SLACK_DONE = storyImportRow({
    ...SLACK_BASE,
    status: "completed",
    messagesStatus: "completed",
    filesStatus: "completed",
    messagesImported: 1204,
    threadsImported: 88,
    conversationsPromoted: 88,
    filesDownloaded: 412,
    filesTotal: 412,
    groups: SLACK_BASE.groups.map((group) => ({
      ...group,
      promotionCompletedAt: 1,
      channels: group.channels.map((channel) => ({ ...channel, messagesImported: 400 })),
    })),
  });
  const SLACK_DONE_WITH_MEMORIES = storyImportRow({
    ...SLACK_DONE,
    memoryStatus: "completed",
    memoryUnitsDone: 180,
    memoryUnitsPlanned: 180,
    memoriesImported: 214,
  });
  const SLACK_HIDDEN = storyImportRow({ ...SLACK_DONE, dismissedAt: 1 });
  const SLACK_AWAITING = storyImportRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    announcedAt: 1,
  });
  const SLACK_IMPORTING = storyImportRow({
    ...SLACK_AWAITING,
    messagesStatus: "running",
    messagesImported: 640,
    threadsImported: 41,
    exportParts: [storyExportPart("part-1", "importing")],
  });
  const SLACK_FILES = storyImportRow({
    ...SLACK_AWAITING,
    messagesStatus: "completed",
    filesStatus: "running",
    messagesImported: 1204,
    threadsImported: 88,
    filesDownloaded: 412,
    filesTotal: 1830,
    filesEstimatedEndAt: Date.now() + 3 * 60 * 60 * 1000,
    groups: SLACK_DONE.groups,
    exportParts: [storyExportPart("part-1", "imported")],
  });
  const SLACK_CIRCLES = SLACK_BASE.groups.flatMap((group) =>
    group.teamId === null
      ? []
      : [
          {
            id: group.teamId,
            slug: group.name.toLowerCase(),
            name: group.name,
            emoji: group.emoji,
          },
        ],
  );
</script>

{#snippet inboxStart()}
  <div class="flex items-center gap-3 text-xs text-muted-foreground">
    <span class="h-px flex-1 bg-border/70"></span>
    Inbox starts here
    <span class="h-px flex-1 bg-border/70"></span>
  </div>
{/snippet}

<Story name="Checklist, incomplete" play={offersSayHi}>
  <HomeSetupPlayground scenario="incomplete">
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist after saying hi in General" play={ticksSayHi}>
  <HomeSetupPlayground scenario="saidHi">
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, incomplete on a phone" globals={phoneViewport} play={offersSayHi}>
  <HomeSetupPlayground scenario="incomplete">
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, still loading">
  <HomeSetupPlayground scenario="loading">
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, everything done">
  <HomeSetupPlayground scenario="complete">
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, dismissed">
  <HomeSetupPlayground scenario="dismissed">
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist and notification prompt">
  <HomeSetupPlayground scenario="incomplete">
    <div class={FRAME}>
      <HomeSetupStory />
      <NoPermission dismiss={noop} enable={noop} isPending={false} />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist with the Slack import done">
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_DONE} slackCircles={SLACK_CIRCLES}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist with the Slack import and memories">
  <HomeSetupPlayground
    scenario="incomplete"
    chatImport={SLACK_DONE_WITH_MEMORIES}
    slackCircles={SLACK_CIRCLES}
  >
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist waiting for the Slack export">
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_AWAITING}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist while the Slack history imports">
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_IMPORTING}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist while the Slack files come over">
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_FILES}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Slack import running on a phone" globals={phoneViewport}>
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_IMPORTING}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist after hiding the Slack import">
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_HIDDEN} slackCircles={SLACK_CIRCLES}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Slack import done, checklist dismissed">
  <HomeSetupPlayground scenario="dismissed" chatImport={SLACK_DONE} slackCircles={SLACK_CIRCLES}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Slack import collapsed on a phone" globals={phoneViewport}>
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_DONE} slackCircles={SLACK_CIRCLES}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Slack import expanded on a phone" globals={phoneViewport} play={expandChatImport}>
  <HomeSetupPlayground scenario="incomplete" chatImport={SLACK_DONE} slackCircles={SLACK_CIRCLES}>
    <div class={FRAME}>
      <HomeSetupStory />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

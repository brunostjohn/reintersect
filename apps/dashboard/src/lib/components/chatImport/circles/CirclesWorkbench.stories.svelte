<script module lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fireEvent, userEvent, within } from "storybook/test";
  import CirclesWorkbenchStory from "./CirclesWorkbenchStory.svelte";
  import { STORY_LARGE_WORKSPACE } from "./circlesLargeFixture";
  import {
    STORY_EXEC_CHANNEL_ID,
    STORY_FOLDED_CHANNELS,
    STORY_GROUPS,
    STORY_PEOPLE_CHANNELS,
    STORY_PRIVATE_CHANNELS,
    STORY_PROBED_CHANNELS,
    STORY_SHARED_CHANNELS,
    STORY_SHARED_GROUPS,
    STORY_WINDOW_DAYS,
  } from "./circlesStoryFixtures";
  import {
    DISCORD_DESIGN,
    DISCORD_ENGINEERING,
    DISCORD_EXPORT_SOURCE,
    DISCORD_MANY_PRIVATE_SOURCE,
    DISCORD_STORY_SOURCE,
    DISCORD_THREADS_SOURCE,
  } from "./discordCirclesFixtures";

  const ENGINEERING = { kind: "circle", key: "cgroupengineering00000001" } as const;

  const CUSTOMERS = { kind: "circle", key: "cgroupcustomers000000001" } as const;

  const ACME_LAUNCH = { kind: "circle", key: "cgroupacmelaunch00000001" } as const;

  const SHARED_SOURCE = {
    groups: STORY_SHARED_GROUPS,
    channels: STORY_SHARED_CHANNELS,
    windowDays: STORY_WINDOW_DAYS,
  };

  const PRIVATE_SOURCE = {
    groups: STORY_GROUPS,
    channels: STORY_PRIVATE_CHANNELS,
    windowDays: STORY_WINDOW_DAYS,
  };

  const foldAcmeLaunch = (draft: CirclesDraft) => {
    draft.moveChannels(["cchsales00000000000000001"], ACME_LAUNCH.key);
    draft.foldChannel("cchextacme000000000000001", ACME_LAUNCH.key);
  };

  const PLATFORM = { kind: "circle", key: STORY_LARGE_WORKSPACE.groups[1]?.id ?? "" } as const;

  const FOLDED_SOURCE = {
    groups: STORY_GROUPS,
    channels: STORY_FOLDED_CHANNELS,
    windowDays: STORY_WINDOW_DAYS,
  };

  const PROBED_SOURCE = {
    groups: STORY_GROUPS,
    channels: STORY_PROBED_CHANNELS,
    windowDays: STORY_WINDOW_DAYS,
  };

  const PEOPLE_SOURCE = {
    groups: STORY_GROUPS,
    channels: STORY_PEOPLE_CHANNELS,
    windowDays: STORY_WINDOW_DAYS,
  };

  const PLACED_IDS = STORY_LARGE_WORKSPACE.channels
    .filter(
      ({ groupId, isGeneral, decision }) => groupId !== null && !isGeneral && decision !== "fold",
    )
    .map(({ id }) => id);

  const PLATFORM_IDS = STORY_LARGE_WORKSPACE.channels
    .filter(({ groupId, decision }) => groupId === PLATFORM.key && decision !== "fold")
    .map(({ id }) => id);

  const selectTwelve = (draft: CirclesDraft) =>
    draft.selection.selectMany(PLATFORM_IDS.slice(0, 12));

  const mergeIntoGeneral = (draft: CirclesDraft) => {
    for (const { key, isGeneral } of draft.overview.circles) {
      if (!isGeneral) draft.mergeCircle(key, STORY_GROUPS[0]?.id ?? "");
    }
  };

  const splitIntoCircles = (draft: CirclesDraft) => {
    for (const [index, id] of PLACED_IDS.slice(0, 160).entries()) {
      draft.createCircle([id], `Project ${index + 1}`);
    }
  };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

  const GENERAL = { kind: "circle", key: STORY_GROUPS[0]?.id ?? "" } as const;

  const LEGAL = "cchlegalprivate0000000001";

  const PRIVATE_THREADS = { kind: "threads" } as const;

  const widenCustomers = (draft: CirclesDraft) => {
    draft.widen(CUSTOMERS.key);
  };

  const widenThenRegroup = (draft: CirclesDraft) => {
    draft.widen(CUSTOMERS.key);
    draft.moveChannels([STORY_EXEC_CHANNEL_ID], CUSTOMERS.key);
  };

  const legalIntoGeneral = (draft: CirclesDraft) => {
    draft.moveChannels([LEGAL], GENERAL.key);
  };

  const bringHiringOver = (draft: CirclesDraft) => {
    draft.bringThreadOver("cdthhiringplan00000000001");
  };

  const openMakePublic = async (canvasElement: HTMLElement) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Make public" }),
    );
  };

  const pressCreate = async (canvasElement: HTMLElement) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /^Create \d+ circles$/ }),
    );
  };

  const overlays = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const rightClick = async (canvasElement: HTMLElement, channel: string) => {
    const label = await within(canvasElement).findByText(channel);
    const { left, top } = label.getBoundingClientRect();

    await fireEvent.contextMenu(label, { clientX: left + 24, clientY: top + 8 });
  };

  const openNewCircle = async (canvasElement: HTMLElement) => {
    await userEvent.click(
      await within(canvasElement).findByRole("option", { name: /^New circle/ }),
    );

    return overlays(canvasElement).findByRole("textbox", { name: "Name the new circle" });
  };

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Circles workbench",
    component: CirclesWorkbenchStory,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
        },
      },
    },
  });
</script>

<Story name="Circle open" args={{ source: FOLDED_SOURCE, initial: { view: ENGINEERING } }} />

<Story
  name="Channel menu from right-click"
  args={{ source: FOLDED_SOURCE, initial: { view: ENGINEERING } }}
  play={({ canvasElement }) => rightClick(canvasElement, "#deploys")}
/>

<Story
  name="Move to submenu"
  args={{ source: FOLDED_SOURCE, initial: { view: ENGINEERING } }}
  play={async ({ canvasElement }) => {
    await rightClick(canvasElement, "#deploys");
    await userEvent.click(
      await overlays(canvasElement).findByRole("menuitem", { name: "Move to…" }),
    );
  }}
/>

<Story
  name="Row menu drawer at phone width"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { view: PLATFORM, detailOpen: true } }}
  globals={PHONE}
  play={async ({ canvasElement }) => {
    const [first] = await within(canvasElement).findAllByRole("button", { name: /^Options for/ });

    if (first) await userEvent.click(first);
  }}
/>

<Story
  name="Picker drawer at phone width"
  args={{
    source: STORY_LARGE_WORKSPACE,
    initial: { view: { kind: "review" }, detailOpen: true },
  }}
  globals={PHONE}
  play={async ({ canvasElement }) => {
    const [first] = await within(canvasElement).findAllByRole("button", { name: "Move to…" });

    if (first) await userEvent.click(first);
  }}
/>

<Story
  name="New circle dialog"
  args={{ source: FOLDED_SOURCE }}
  play={async ({ canvasElement }) => {
    await openNewCircle(canvasElement);
  }}
/>

<Story
  name="New circle drawer at phone width"
  args={{ source: FOLDED_SOURCE }}
  globals={PHONE}
  play={async ({ canvasElement }) => {
    await openNewCircle(canvasElement);
  }}
/>

<Story
  name="New circle, empty"
  args={{ source: FOLDED_SOURCE }}
  play={async ({ canvasElement }) => {
    await userEvent.type(await openNewCircle(canvasElement), "Launch");
    await userEvent.click(overlays(canvasElement).getByRole("button", { name: "Create circle" }));
  }}
/>

<Story
  name="Private circle made by hand"
  args={{ source: FOLDED_SOURCE }}
  play={async ({ canvasElement }) => {
    await userEvent.type(await openNewCircle(canvasElement), "Board");
    await userEvent.click(overlays(canvasElement).getByRole("radio", { name: "Private" }));
    await userEvent.click(overlays(canvasElement).getByRole("button", { name: "Create circle" }));
  }}
/>

<Story
  name="Circle open at phone width"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { view: PLATFORM, detailOpen: true } }}
  globals={PHONE}
/>

<Story name="Left pane at phone width" args={{ source: STORY_LARGE_WORKSPACE }} globals={PHONE} />

<Story
  name="Conversations open"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { view: { kind: "conversations" } } }}
/>

<Story
  name="Discord, circle open"
  args={{ source: DISCORD_STORY_SOURCE, provider: "discord", initial: { view: DISCORD_ENGINEERING } }}
/>

<Story
  name="Discord, forum and media channels"
  args={{ source: DISCORD_STORY_SOURCE, provider: "discord", initial: { view: DISCORD_DESIGN } }}
/>

<Story
  name="Discord, stays in Discord open"
  args={{
    source: DISCORD_STORY_SOURCE,
    provider: "discord",
    initial: { view: { kind: "staying" } },
  }}
/>

<Story
  name="Discord, leave in Discord from the menu"
  args={{ source: DISCORD_STORY_SOURCE, provider: "discord", initial: { view: DISCORD_ENGINEERING } }}
  play={({ canvasElement }) => rightClick(canvasElement, "deploys")}
/>

<Story
  name="Discord, search with results"
  args={{ source: DISCORD_STORY_SOURCE, provider: "discord", initial: { query: "design" } }}
/>

<Story
  name="Discord, circle open at phone width"
  args={{
    source: DISCORD_STORY_SOURCE,
    provider: "discord",
    initial: { view: DISCORD_DESIGN, detailOpen: true },
  }}
  globals={PHONE}
/>

<Story
  name="Discord, left pane at phone width"
  args={{ source: DISCORD_STORY_SOURCE, provider: "discord" }}
  globals={PHONE}
/>

<Story
  name="Discord, read only"
  args={{
    source: DISCORD_STORY_SOURCE,
    provider: "discord",
    editable: false,
    initial: { view: DISCORD_ENGINEERING },
  }}
/>

<Story
  name="Stays in Slack open"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { view: { kind: "staying" } } }}
/>

<Story
  name="Worth a look open"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { view: { kind: "review" } } }}
/>

<Story
  name="Worth a look at phone width"
  args={{
    source: STORY_LARGE_WORKSPACE,
    initial: { view: { kind: "review" }, detailOpen: true },
  }}
  globals={PHONE}
/>

<Story
  name="Search with results"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { query: "launch" } }}
/>

<Story
  name="Search with no results"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { query: "zeppelin" } }}
/>

<Story
  name="Bulk selection"
  args={{ source: STORY_LARGE_WORKSPACE, initial: { view: PLATFORM }, prepare: selectTwelve }}
/>

<Story
  name="Bulk selection at phone width"
  args={{
    source: STORY_LARGE_WORKSPACE,
    initial: { view: PLATFORM, detailOpen: true },
    prepare: selectTwelve,
  }}
  globals={PHONE}
/>

<Story name="Live suggestions" args={{ source: PROBED_SOURCE }} />

<Story
  name="People channel left out"
  args={{ source: PEOPLE_SOURCE, initial: { view: { kind: "staying" } } }}
/>

<Story
  name="Everything merged into General"
  args={{ source: FOLDED_SOURCE, prepare: mergeIntoGeneral }}
/>

<Story
  name="Over the cap after edits"
  args={{ source: STORY_LARGE_WORKSPACE, prepare: splitIntoCircles }}
/>

<Story
  name="Read only"
  args={{ source: FOLDED_SOURCE, editable: false, initial: { view: ENGINEERING } }}
/>

<Story
  name="Shared channel in its own circle"
  args={{ source: SHARED_SOURCE, initial: { view: ACME_LAUNCH } }}
/>

<Story
  name="Shared channel sharing a circle"
  args={{ source: SHARED_SOURCE, initial: { view: CUSTOMERS } }}
/>

<Story
  name="Shared channel folded"
  args={{
    source: SHARED_SOURCE,
    initial: { view: { kind: "conversations" } },
    prepare: foldAcmeLaunch,
  }}
/>

<Story
  name="Shared channel left in Slack"
  args={{ source: SHARED_SOURCE, initial: { view: { kind: "staying" } } }}
/>

<Story
  name="Shared channel note at phone width"
  args={{ source: SHARED_SOURCE, initial: { view: CUSTOMERS, detailOpen: true } }}
  globals={PHONE}
/>

<Story
  name="Private because of a private channel"
  args={{ source: FOLDED_SOURCE, initial: { view: CUSTOMERS } }}
/>

<Story
  name="Make public asks first"
  args={{ source: FOLDED_SOURCE, initial: { view: CUSTOMERS } }}
  play={({ canvasElement }) => openMakePublic(canvasElement)}
/>

<Story
  name="Made public after the confirm"
  args={{ source: FOLDED_SOURCE, initial: { view: CUSTOMERS }, prepare: widenCustomers }}
/>

<Story
  name="Private again after a regroup"
  args={{ source: PRIVATE_SOURCE, initial: { view: CUSTOMERS }, prepare: widenThenRegroup }}
/>

<Story
  name="Private channel in General"
  args={{ source: FOLDED_SOURCE, initial: { view: GENERAL }, prepare: legalIntoGeneral }}
/>

<Story
  name="Create asks about General"
  args={{ source: FOLDED_SOURCE, prepare: legalIntoGeneral }}
  play={({ canvasElement }) => pressCreate(canvasElement)}
/>

<Story
  name="Private circle header at phone width"
  args={{ source: FOLDED_SOURCE, initial: { view: CUSTOMERS, detailOpen: true } }}
  globals={PHONE}
/>

<Story
  name="Discord, many private channels"
  args={{
    source: DISCORD_MANY_PRIVATE_SOURCE,
    provider: "discord",
    initial: { view: DISCORD_ENGINEERING },
  }}
  play={({ canvasElement }) => openMakePublic(canvasElement)}
/>

<Story
  name="Discord export, visibility unknown"
  args={{
    source: DISCORD_EXPORT_SOURCE,
    provider: "discord",
    method: "export",
    initial: { view: DISCORD_ENGINEERING },
  }}
/>

<Story
  name="Discord export, make public asks first"
  args={{
    source: DISCORD_EXPORT_SOURCE,
    provider: "discord",
    method: "export",
    initial: { view: DISCORD_DESIGN },
  }}
  play={({ canvasElement }) => openMakePublic(canvasElement)}
/>

<Story
  name="Discord, private threads left out"
  args={{ source: DISCORD_THREADS_SOURCE, provider: "discord", initial: { view: PRIVATE_THREADS } }}
/>

<Story
  name="Discord, private thread brought over"
  args={{
    source: DISCORD_THREADS_SOURCE,
    provider: "discord",
    initial: { view: PRIVATE_THREADS },
    prepare: bringHiringOver,
  }}
/>

<Story
  name="Discord, private threads at phone width"
  args={{
    source: DISCORD_THREADS_SOURCE,
    provider: "discord",
    initial: { view: PRIVATE_THREADS, detailOpen: true },
    prepare: bringHiringOver,
  }}
  globals={PHONE}
/>

<Story
  name="Discord, private threads read only"
  args={{
    source: DISCORD_THREADS_SOURCE,
    provider: "discord",
    editable: false,
    initial: { view: PRIVATE_THREADS },
    prepare: bringHiringOver,
  }}
/>

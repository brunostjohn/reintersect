<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { CUSTOM_EMOJI_PAGE_SIZE } from "@reintersect/zero";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleSettingsEmoji from "./CircleSettingsEmoji.svelte";
  import CustomEmojiStoryProvider from "./CustomEmojiStoryProvider.svelte";
  import WorkspaceEmojiSettings from "./WorkspaceEmojiSettings.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Emoji",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const BLOB_WAVE = {
    id: "emoji-blob-wave",
    name: "blob-wave",
    daysAgo: 7,
    meaning: "Saying hello",
    aliases: ["hi", "hello", "hey", "yo", "greetings", "sup", "howdy", "hiya"],
  };

  const WORKSPACE_EMOJI = [
    {
      id: "emoji-shipit",
      name: "shipit",
      daysAgo: 42,
      meaning: "Shipped and celebrating",
      aliases: ["ship", "shipped"],
    },
    {
      id: "emoji-parrot",
      name: "party-parrot",
      addedByMemberId: "member-alex",
      animated: true,
      caption: "A parrot bobbing its head through rainbow colours",
    },
    { id: "emoji-lgtm", name: "lgtm", addedByMemberId: "member-priya", daysAgo: 1 },
    { id: "emoji-legacy", name: "legacy-logo", addedByMemberId: null, daysAgo: 400 },
    { id: "emoji-old", name: "old-logo", deleted: true },
  ];

  const CIRCLE_EMOJI = [
    { id: "emoji-pixel", name: "pixel-perfect", teamId: "team-story" },
    {
      id: "emoji-kerning",
      name: "bad-kerning",
      teamId: "team-story",
      addedByMemberId: "member-alex",
    },
    { id: "emoji-workspace", name: "shipit" },
  ];

  const OTHERS_EMOJI = [
    {
      id: "emoji-parrot",
      name: "party-parrot",
      addedByMemberId: "member-alex",
      animated: true,
      aliases: ["parrot", "party"],
    },
    { id: "emoji-mine", name: "my-goose" },
    { ...BLOB_WAVE, addedByMemberId: "member-priya" },
  ];

  const MANY_ALIASES_EMOJI = [BLOB_WAVE, ...WORKSPACE_EMOJI];

  const CROWD = 2000;
  const CROWD_ADDERS = ["member-story", "member-alex", "member-priya", null] as const;

  const CROWD_EMOJI = Array.from({ length: CROWD }, (_, index) => ({
    id: `emoji-crowd-${index}`,
    name: `crowd-${index}`,
    daysAgo: (CROWD - index) / 6,
    addedByMemberId: CROWD_ADDERS[index % CROWD_ADDERS.length],
    animated: index % 13 === 0,
    ...(index % 7 === 0 ? { meaning: "Imported from the old workspace" } : {}),
    ...(index % 11 === 0 ? { aliases: [`alias-${index}`, `other-${index}`] } : {}),
  }));

  const mountedEmojiRows = () => document.querySelectorAll("main [data-vrow-key]");

  const deepestMountedCrowdIndex = () =>
    Math.max(
      -1,
      ...Array.from(mountedEmojiRows(), (row) =>
        Number(row.getAttribute("data-vrow-key")?.replace("emoji-crowd-", "") ?? -1),
      ),
    );

  const crowdPagesAsItScrolls = async () => {
    const main = document.querySelector("main");

    await waitFor(() => expect(mountedEmojiRows().length).toBeGreaterThan(0));
    await expect(mountedEmojiRows().length).toBeLessThan(CUSTOM_EMOJI_PAGE_SIZE * 2);
    await expect(deepestMountedCrowdIndex()).toBeLessThan(CUSTOM_EMOJI_PAGE_SIZE);
    await waitFor(
      () => {
        main?.scrollTo({ top: main.scrollHeight });
        expect(deepestMountedCrowdIndex()).toBeGreaterThan(CUSTOM_EMOJI_PAGE_SIZE * 2);
      },
      { timeout: 10_000 },
    );
    await expect(mountedEmojiRows().length).toBeLessThan(CROWD / 4);
  };

  const renameStaysWhileScrolling = async () => {
    const body = within(document.body);

    await openRowMenuItem(":crowd-2:", "Rename")();

    const input = await body.findByRole("textbox", {
      name: m.settings_workspace_emoji_rename_input_label({ shortcode: ":crowd-2:" }),
    });
    const main = document.querySelector("main");

    await waitFor(
      () => {
        main?.scrollTo({ top: main.scrollHeight });
        expect(deepestMountedCrowdIndex()).toBeGreaterThan(CUSTOM_EMOJI_PAGE_SIZE);
      },
      { timeout: 10_000 },
    );
    await expect(input.isConnected).toBe(true);
  };

  const renameToTakenName = async () => {
    const body = within(document.body);

    await openRowMenuItem(":lgtm:", "Rename")();

    const input = await body.findByRole("textbox", {
      name: m.settings_workspace_emoji_rename_input_label({ shortcode: ":lgtm:" }),
    });

    await userEvent.clear(input);
    await userEvent.type(input, "ship");
    await body.findByText(m.settings_workspace_emoji_name_issue_taken());
  };

  const storyEmojiFile = async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;

    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#773aed";
      context.beginPath();
      context.arc(64, 64, 56, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#ffffff";
      context.fillRect(44, 44, 40, 40);
    }

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

    return new File([blob ?? new Blob()], "Party Goose.png", { type: "image/png" });
  };

  const openAddDialogWithImage = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "Add emoji" }));
    await body.findByRole("dialog");

    const input = document.body.querySelector<HTMLInputElement>('input[type="file"]');
    if (input) await userEvent.upload(input, await storyEmojiFile());
  };

  const showAllAliases = async () => {
    const body = within(document.body);

    await userEvent.click(
      await body.findByRole("button", { name: "Show all 8 aliases for :blob-wave:" }),
    );
    await body.findByText("Aliases for :blob-wave:");
  };

  const openRowMenuItem = (shortcode: string, item: string) => async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: `Options for ${shortcode}` }));
    await userEvent.click(await body.findByRole("menuitem", { name: item }));
  };
</script>

<Story name="Loading">
  <CustomEmojiStoryProvider emoji="loading"><WorkspaceEmojiSettings /></CustomEmojiStoryProvider>
</Story>

<Story name="Failed to load">
  <CustomEmojiStoryProvider emoji="error"><WorkspaceEmojiSettings /></CustomEmojiStoryProvider>
</Story>

<Story name="Nothing yet">
  <CustomEmojiStoryProvider emoji={[]}><WorkspaceEmojiSettings /></CustomEmojiStoryProvider>
</Story>

<Story name="Nothing yet, cannot add">
  <CustomEmojiStoryProvider emoji={[]} manager={false} circleMember={false}>
    <CircleSettingsEmoji slug="design-systems" />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Workspace emoji">
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Circle emoji">
  <CustomEmojiStoryProvider emoji={CIRCLE_EMOJI}>
    <CircleSettingsEmoji slug="design-systems" />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Member without manage rights">
  <CustomEmojiStoryProvider emoji={OTHERS_EMOJI} manager={false}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Adding an emoji" play={openAddDialogWithImage}>
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Renaming an emoji" play={openRowMenuItem(":shipit:", "Rename")}>
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Renaming to a taken name" play={renameToTakenName}>
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Editing a meaning" play={openRowMenuItem(":shipit:", "Edit meaning")}>
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Writing a first meaning" play={openRowMenuItem(":party-parrot:", "Edit meaning")}>
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Adding an alias" play={openRowMenuItem(":shipit:", "Add alias")}>
  <CustomEmojiStoryProvider emoji={WORKSPACE_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="2,000 emoji" exportName="CrowdCustomEmoji" play={crowdPagesAsItScrolls}>
  <CustomEmojiStoryProvider emoji={CROWD_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Renaming while scrolling 2,000 emoji" play={renameStaysWhileScrolling}>
  <CustomEmojiStoryProvider emoji={CROWD_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Many aliases">
  <CustomEmojiStoryProvider emoji={MANY_ALIASES_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Many aliases expanded" play={showAllAliases}>
  <CustomEmojiStoryProvider emoji={MANY_ALIASES_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Adding an alias to many" play={openRowMenuItem(":blob-wave:", "Add alias")}>
  <CustomEmojiStoryProvider emoji={MANY_ALIASES_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Many aliases expanded, cannot manage" play={showAllAliases}>
  <CustomEmojiStoryProvider emoji={OTHERS_EMOJI} manager={false}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story name="Many aliases on a phone" globals={phoneViewport} play={showAllAliases}>
  <CustomEmojiStoryProvider emoji={MANY_ALIASES_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<Story
  name="Adding an alias to many on a phone"
  globals={phoneViewport}
  play={openRowMenuItem(":blob-wave:", "Add alias")}
>
  <CustomEmojiStoryProvider emoji={MANY_ALIASES_EMOJI}>
    <WorkspaceEmojiSettings />
  </CustomEmojiStoryProvider>
</Story>

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import CommandPalette from "./CommandPalette.svelte";
  import PaletteStoryFrame from "./PaletteStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Command Palette",
    component: CommandPalette,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
  const palette = () => within(document.body);
</script>

<Story
  asChild
  name="Empty query"
  play={async () => {
    await expect(await palette().findByText("New conversation")).toBeVisible();
  }}
>
  <PaletteStoryFrame><CommandPalette /></PaletteStoryFrame>
</Story>

<Story asChild name="Empty query without recents">
  <PaletteStoryFrame recents={false}><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Instant"
  parameters={{ docs: { description: { story: "Meilisearch is still pending; Zero rows are already ranked." } } }}
  play={async () => {
    await expect(await palette().findByText("Launch plan for the search palette")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="launch" meili="pending"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Stale loading"
  play={async () => {
    await expect(await palette().findByText("Use Zero for dashboard reads")).toBeVisible();
    await userEvent.type(palette().getByRole("combobox", { name: "Search" }), " plan");
  }}
>
  <PaletteStoryFrame query="launch" meili="stale"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Search unavailable"
  play={async () => {
    await expect(await palette().findByText("Search is unavailable right now")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="launch" meili="error"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="No results"
  play={async () => {
    await expect(await palette().findByText(/No matches for/)).toBeVisible();
  }}
>
  <PaletteStoryFrame query="quarterly okrs" meili="empty" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Populated"
  play={async () => {
    await expect(await palette().findByText("palette-mock.png")).toBeVisible();
    await userEvent.keyboard("{Tab}");
    await expect(palette().getByRole("radio", { name: "Conversations" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect(palette().getByRole("radio", { name: "Everything" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(palette().getByRole("combobox", { name: "Search" })).toHaveFocus();
  }}
>
  <PaletteStoryFrame query="palette"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Typo"
  parameters={{ docs: { description: { story: "Pages still match with a typo in the query." } } }}
  play={async () => {
    await expect(await palette().findByText("Notifications")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="notifcations" meili="empty" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Question promoted">
  <PaletteStoryFrame query="why did we pick zero for dashboard reads?">
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="No model">
  <PaletteStoryFrame query="why did we pick zero for dashboard reads?" hasModel={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <PaletteStoryFrame query="palette"><CommandPalette /></PaletteStoryFrame>
</Story>

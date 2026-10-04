<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AddPeopleDialog from "./AddPeopleDialog.svelte";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import { STORY_DISCORD_ALLOWED_PEOPLE, STORY_DISCORD_PEOPLE } from "./importsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Settings add people",
    component: AddPeopleDialog,
  });

  const SERVER = "Northwind Builders";

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;
</script>

<Story asChild name="Picker">
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE}>
    {#snippet children(actions)}
      <AddPeopleDialog open importId="import-discord" serverName={SERVER} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Loading">
  <ImportsStoryProvider peopleZero="loading">
    {#snippet children(actions)}
      <AddPeopleDialog open importId="import-discord" serverName={SERVER} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Error">
  <ImportsStoryProvider peopleZero="error">
    {#snippet children(actions)}
      <AddPeopleDialog open importId="import-discord" serverName={SERVER} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Everyone can already join">
  <ImportsStoryProvider people={STORY_DISCORD_ALLOWED_PEOPLE}>
    {#snippet children(actions)}
      <AddPeopleDialog open importId="import-discord" serverName={SERVER} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story
  asChild
  name="Nobody matches the search"
  play={async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.type(await body.findByRole("searchbox"), "zelda");
  }}
>
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE}>
    {#snippet children(actions)}
      <AddPeopleDialog open importId="import-discord" serverName={SERVER} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Picker on a phone" globals={PHONE}>
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE} width="phone">
    {#snippet children(actions)}
      <AddPeopleDialog open importId="import-discord" serverName={SERVER} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import { STORY_DISCORD_PEOPLE, STORY_JOIN_TOKEN, STORY_STARTED_AT } from "./importsStoryFixtures";
  import JoinLinkPanel from "./JoinLinkPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Settings join link",
    component: JoinLinkPanel,
  });

  const JOIN_URL = `https://app.reintersect.com/auth/join/${STORY_JOIN_TOKEN}`;

  const link = (joinedCount: number, disabledAt: number | null = null) => ({
    importId: "import-discord",
    serverName: "Northwind Builders",
    url: JOIN_URL,
    displayUrl: JOIN_URL.replace("https://", ""),
    joinedCount,
    disabledAt,
  });
</script>

<Story asChild name="On with many joined">
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE}>
    {#snippet children(actions)}
      <JoinLinkPanel link={link(1248)} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="On with nobody joined">
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE}>
    {#snippet children(actions)}
      <JoinLinkPanel link={link(0)} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Turned off">
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE}>
    {#snippet children(actions)}
      <JoinLinkPanel link={link(23, STORY_STARTED_AT + 4 * 86_400_000)} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="On a phone">
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE} width="phone">
    {#snippet children(actions)}
      <JoinLinkPanel link={link(23)} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Turned off on a phone">
  <ImportsStoryProvider people={STORY_DISCORD_PEOPLE} width="phone">
    {#snippet children(actions)}
      <JoinLinkPanel link={link(0, STORY_STARTED_AT)} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

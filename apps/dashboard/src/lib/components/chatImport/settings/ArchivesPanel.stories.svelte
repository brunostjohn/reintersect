<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchivesPanel from "./ArchivesPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings archives",
    component: ArchivesPanel,
  });

  const SLACK_CIRCLES = [
    { key: "slack:team-general", provider: "slack", slug: "general", name: "General", emoji: "👋" },
    {
      key: "slack:team-eng",
      provider: "slack",
      slug: "engineering",
      name: "Engineering",
      emoji: "🛠️",
    },
    {
      key: "slack:team-long",
      provider: "slack",
      slug: "customer-success",
      name: "Customer success and support escalations across every region",
      emoji: "🌍",
    },
  ] as const;

  const DISCORD_CIRCLES = [
    {
      key: "discord:team-eng",
      provider: "discord",
      slug: "engineering",
      name: "Engineering",
      emoji: "🛠️",
    },
    {
      key: "discord:team-community",
      provider: "discord",
      slug: "community",
      name: "Community",
      emoji: "🎮",
    },
  ] as const;
</script>

<Story asChild name="Circles">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <ArchivesPanel circles={SLACK_CIRCLES} />
  </div>
</Story>

<Story asChild name="Discord circles">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <ArchivesPanel circles={DISCORD_CIRCLES} />
  </div>
</Story>

<Story asChild name="Circles from both providers">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <ArchivesPanel circles={[...DISCORD_CIRCLES, ...SLACK_CIRCLES]} />
  </div>
</Story>

<Story asChild name="One circle on a phone">
  <div class="w-full max-w-[375px] bg-background text-foreground">
    <ArchivesPanel circles={SLACK_CIRCLES.slice(0, 1)} />
  </div>
</Story>

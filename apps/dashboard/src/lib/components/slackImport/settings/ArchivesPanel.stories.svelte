<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchivesPanel from "./ArchivesPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings archives",
    component: ArchivesPanel,
  });

  const CIRCLES = [
    { id: "team-general", slug: "general", name: "General", emoji: "👋" },
    { id: "team-eng", slug: "engineering", name: "Engineering", emoji: "🛠️" },
    {
      id: "team-long",
      slug: "customer-success",
      name: "Customer success and support escalations across every region",
      emoji: "🌍",
    },
  ];
</script>

<Story asChild name="Circles">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <ArchivesPanel circles={CIRCLES} />
  </div>
</Story>

<Story asChild name="One circle on a phone">
  <div class="w-[375px] bg-background p-4 text-foreground">
    <ArchivesPanel circles={CIRCLES.slice(0, 1)} />
  </div>
</Story>

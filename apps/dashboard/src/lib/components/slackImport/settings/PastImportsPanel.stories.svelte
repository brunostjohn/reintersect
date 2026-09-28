<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { storyPastRow } from "./importsStoryFixtures";
  import { pastImports } from "./importsView";
  import PastImportsPanel from "./PastImportsPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings past imports",
    component: PastImportsPanel,
  });

  const IMPORTS = pastImports(
    [
      storyPastRow("import-done", { status: "completed", messagesImported: 18_240 }),
      storyPastRow("import-cancelled", { status: "cancelled", source: "export" }),
      storyPastRow("import-failed", { status: "failed", slackTeamName: null }),
    ],
    undefined,
  );
</script>

<Story asChild name="Earlier imports">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <PastImportsPanel imports={IMPORTS} />
  </div>
</Story>

<Story asChild name="One import on a phone">
  <div class="w-[375px] bg-background p-4 text-foreground">
    <PastImportsPanel imports={IMPORTS.slice(0, 1)} />
  </div>
</Story>

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { storyPastRow } from "./importsStoryFixtures";
  import { pastImports } from "./importsView";
  import PastImportsPanel from "./PastImportsPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings past imports",
    component: PastImportsPanel,
  });

  const IMPORTS = pastImports(
    [
      storyPastRow("import-done", { status: "completed", messagesImported: 18_240 }),
      storyPastRow("import-cancelled", { status: "cancelled", source: "export" }),
      storyPastRow("import-failed", { status: "failed", sourceWorkspaceName: null }),
      storyPastRow("import-discord", {
        provider: "discord",
        status: "completed",
        sourceWorkspaceName: "Northwind Builders",
        messagesImported: 41_380,
      }),
      storyPastRow("import-discord-export", {
        provider: "discord",
        source: "export",
        status: "cancelled",
        sourceWorkspaceName: null,
      }),
    ],
    undefined,
  );
</script>

<Story asChild name="Earlier imports from both providers">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <PastImportsPanel imports={IMPORTS} />
  </div>
</Story>

<Story asChild name="One import on a phone">
  <div class="w-full max-w-[375px] bg-background text-foreground">
    <PastImportsPanel imports={IMPORTS.slice(0, 1)} />
  </div>
</Story>

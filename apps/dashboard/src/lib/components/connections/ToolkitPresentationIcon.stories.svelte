<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ToolkitPresentationIcon from "./ToolkitPresentationIcon.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Toolkit mark",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto flex w-full max-w-[704px] flex-col";
  const ROW = "flex items-center gap-3.5 px-4 py-4 sm:px-5";

  const WORKSPACE_INTEGRATIONS = [
    { slug: "granola", name: "Granola" },
    { slug: "github", name: "GitHub" },
    { slug: "linear", name: "Linear" },
  ];

  const CONNECTED_APPS = [
    { slug: "slack", name: "Slack" },
    { slug: "composio_search", name: "Web search" },
  ];
</script>

{#snippet list(toolkits: ReadonlyArray<{ slug: string; name: string }>)}
  <div class={FRAME}>
    <div class={COLUMN}>
      {#each toolkits as toolkit (toolkit.slug)}
        <div class={ROW}>
          <ToolkitPresentationIcon slug={toolkit.slug} name={toolkit.name} />
          <span class="min-w-0 flex-1">
            <span class="truncate text-sm font-medium">{toolkit.name}</span>
            <span class="mt-px block truncate text-[13px] text-muted-foreground">
              Connected since 10 Sept 2026
            </span>
          </span>
        </div>
      {/each}
    </div>
  </div>
{/snippet}

<Story name="Workspace integrations"> {@render list(WORKSPACE_INTEGRATIONS)} </Story>

<Story name="Connected apps"> {@render list(CONNECTED_APPS)} </Story>

<Story name="Every mark together">
  {@render list([...WORKSPACE_INTEGRATIONS, ...CONNECTED_APPS])}
</Story>

<script module lang="ts">
  import type { IntegrationSlashAdapter } from "./types.ts";
  import { IntegrationBlock } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onMount } from "svelte";
  import SlashMenu from "#svelte/editor/suggestions/slashMenu/SlashMenu.svelte";
  import IntegrationSearchStoryHarness from "./IntegrationSearchStoryHarness.svelte";
  import { integrationSlashItems } from "./items.ts";

  const { Story } = defineMeta({ title: "Tiptap/Integrations/Slash menu" });

  const STORY_ADAPTER: IntegrationSlashAdapter = {
    apps: [
      {
        appId: "app_story",
        installId: "install_story",
        slug: "acme",
        name: "Acme Deploys",
        dev: false,
        blocks: [
          { type: "go-no-go", title: "Go or no go", needsInput: true },
          { type: "deploy-checklist", title: "Deploy checklist", needsInput: false },
        ],
        kinds: [{ kind: "deployment", title: "Deployments", hasBlock: true }],
      },
      {
        appId: "app_dev",
        installId: "install_dev",
        slug: "standup",
        name: "Standup Bot",
        dev: true,
        blocks: [{ type: "standup", title: "Daily standup", needsInput: false }],
        kinds: [],
      },
    ],
    insertBlock: () => Promise.resolve(undefined),
    searchQueryOptions: () => ({ queryKey: ["storybook-integration-items"] }),
    resolveReference: () => Promise.resolve(undefined),
  };
</script>

<script lang="ts">
  let editor = $state<Editor>();

  onMount(() => {
    const instance = new Editor({ extensions: [StarterKit, IntegrationBlock().baseNodeCreate()] });
    editor = instance;

    return () => instance.destroy();
  });
</script>

<Story name="Search results">
  <IntegrationSearchStoryHarness mode="results" />
</Story>

<Story name="Searching">
  <IntegrationSearchStoryHarness mode="loading" />
</Story>

<Story name="Search failed">
  <IntegrationSearchStoryHarness mode="error" />
</Story>

<Story name="No matches">
  <IntegrationSearchStoryHarness mode="empty" typed="nothing" />
</Story>

<Story name="Block items">
  {#if editor}
    <div class="p-4">
      <SlashMenu
        {editor}
        items={integrationSlashItems({
          adapter: STORY_ADAPTER,
          editor,
          target: { kind: "circle", circleId: "circle_story" },
        })}
        range={{ from: 1, to: 2 }}
        menuLabel="Insert"
        onNoResultsSelect={() => undefined}
      />
    </div>
  {/if}
</Story>

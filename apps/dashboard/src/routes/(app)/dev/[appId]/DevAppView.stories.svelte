<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
  import type { PlaygroundTab } from "./playgroundTabs";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import DevAppView from "./DevAppView.svelte";
  import DevStoryProvider from "./DevStoryProvider.svelte";
  import {
    STORY_DEV_APP,
    STORY_DEV_CURRENT_VERSION,
    STORY_DEV_EMPTY_MANIFEST,
    STORY_DEV_INSTALL_ID,
    STORY_DEV_JSON_ONLY_MANIFEST,
    STORY_DEV_MANIFEST,
    STORY_DEV_NEEDS_PROPS_MANIFEST,
    STORY_DEV_NO_PROPS_MANIFEST,
    STORY_DEV_ONLY_REFERENCES_MANIFEST,
    STORY_DEV_PREVIEW,
    STORY_DEV_PULL_REQUEST_VERSION_ID,
    STORY_DEV_SINGLE_BLOCK_MANIFEST,
    STORY_DEV_VERSIONS,
  } from "./devStoryFixtures";

  interface PlaygroundStory {
    preview: ComponentProps<typeof DevStoryProvider>["preview"];
    manifest?: IntegrationManifest;
    linkedVersionId?: string;
    linkedTab?: PlaygroundTab;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Developer apps/Playground",
    component: DevAppView,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const CODE_ICON_MANIFEST: IntegrationManifest = {
    ...STORY_DEV_MANIFEST,
    icon: `appIcons/${STORY_DEV_APP.id}/code/${"b".repeat(64)}.png`,
  };

  const openTab =
    (name: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(await within(canvasElement).findByRole("tab", { name }));
    };
</script>

{#snippet playground({
  preview,
  manifest = STORY_DEV_MANIFEST,
  linkedVersionId,
  linkedTab,
}: PlaygroundStory)}
  <DevStoryProvider installId={STORY_DEV_INSTALL_ID} {manifest} {preview}>
    <DevAppView
      app={STORY_DEV_APP}
      installId={STORY_DEV_INSTALL_ID}
      version={STORY_DEV_CURRENT_VERSION}
      versions={STORY_DEV_VERSIONS}
      {linkedVersionId}
      {linkedTab}
      {manifest}
    />
  </DevStoryProvider>
{/snippet}

<Story name="Populated" asChild> {@render playground({ preview: STORY_DEV_PREVIEW })} </Story>

<Story name="Preview with an icon set in code" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, manifest: CODE_ICON_MANIFEST })}
</Story>

<Story name="Props as JSON" asChild play={openTab("JSON")}>
  {@render playground({ preview: STORY_DEV_PREVIEW })}
</Story>

<Story name="Props only work as JSON" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, manifest: STORY_DEV_JSON_ONLY_MANIFEST })}
</Story>

<Story name="Block without props" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, manifest: STORY_DEV_NO_PROPS_MANIFEST })}
</Story>

<Story name="References tab from the link" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, linkedTab: "references" })}
</Story>

<Story name="Only references" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, manifest: STORY_DEV_ONLY_REFERENCES_MANIFEST })}
</Story>

<Story name="Read-only mode" asChild play={openTab("Read-only")}>
  {@render playground({ preview: STORY_DEV_PREVIEW })}
</Story>

<Story name="Agent text mode" asChild play={openTab("Agent text")}>
  {@render playground({ preview: STORY_DEV_PREVIEW })}
</Story>

<Story name="Rendering" asChild> {@render playground({ preview: "loading" })} </Story>

<Story name="Needs props" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, manifest: STORY_DEV_NEEDS_PROPS_MANIFEST })}
</Story>

<Story name="Props rejected by the schema" asChild>
  {@render playground({ preview: "rejected" })}
</Story>

<Story name="Invalid block" asChild> {@render playground({ preview: "invalid" })} </Story>

<Story name="Dev server offline" asChild> {@render playground({ preview: "offline" })} </Story>

<Story name="Render failed" asChild> {@render playground({ preview: "failed" })} </Story>

<Story name="Only blocks, one block" asChild>
  {@render playground({ preview: STORY_DEV_PREVIEW, manifest: STORY_DEV_SINGLE_BLOCK_MANIFEST })}
</Story>

<Story name="Opened from a pull request preview" asChild>
  {@render playground({
    preview: STORY_DEV_PREVIEW,
    linkedVersionId: STORY_DEV_PULL_REQUEST_VERSION_ID,
  })}
</Story>

<Story name="No blocks" asChild>
  {@render playground({ preview: "loading", manifest: STORY_DEV_EMPTY_MANIFEST })}
</Story>

<Story name="Phone" asChild globals={PHONE}>
  {@render playground({ preview: STORY_DEV_PREVIEW })}
</Story>

<Story name="Phone, props rejected" asChild globals={PHONE}>
  {@render playground({ preview: "rejected" })}
</Story>

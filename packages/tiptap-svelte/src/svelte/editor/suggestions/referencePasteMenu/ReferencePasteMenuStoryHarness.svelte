<script lang="ts">
  import type { ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
  import type { ReferenceStoryMode } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { webReferenceDisplayUrl } from "@reintersect/tiptap/isomorphic";
  import { untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import {
    referenceFixtureData,
    WEB_DETAILS_HERO,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import { setIntegrationAppAdapter } from "#svelte/nodes/externalReference/providers/integration/appAdapter.ts";
  import {
    INTEGRATION_STORY_APP,
    INTEGRATION_STORY_DEPLOYMENT,
    integrationAttrsOf,
    integrationRecordOf,
    integrationStoryApps,
    integrationStoryData,
  } from "#svelte/nodes/externalReference/providers/integration/integrationStoryFixtures.ts";
  import {
    createReferenceStoryAdapter,
    referenceStoryZero,
  } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import ReferencePasteMenu from "./ReferencePasteMenu.svelte";
  import ReferencePasteSheet from "./ReferencePasteSheet.svelte";

  interface Props {
    mode: ReferenceStoryMode | "unresolved";
    sheet?: boolean;
    preferred?: ReferenceDisplay;
    app?: boolean;
  }

  const { mode, sheet = false, preferred, app = false }: Props = $props();

  const webAttrs = {
    provider: "web",
    identifier: WEB_DETAILS_HERO.identifier,
    url: WEB_DETAILS_HERO.url,
    title: null,
  } as const;
  const appAttrs = integrationAttrsOf(
    INTEGRATION_STORY_DEPLOYMENT,
    webReferenceDisplayUrl(INTEGRATION_STORY_DEPLOYMENT.url),
  );
  const storyMode = untrack(() => (mode === "unresolved" ? "fetching" : mode));
  const fromApp = untrack(() => app);
  const attrs = fromApp ? appAttrs : webAttrs;

  let outcome = $state("");

  setRichContentInteractive(() => true);
  if (fromApp) {
    setExternalReferenceAdapter(
      createReferenceStoryAdapter(storyMode, INTEGRATION_STORY_DEPLOYMENT),
    );
    setReferenceDataAdapter(
      integrationStoryData({
        scope: `paste-menu-app-${storyMode}`,
        rows: storyMode === "ready" ? [integrationRecordOf(INTEGRATION_STORY_DEPLOYMENT)] : [],
        settled: storyMode !== "loading",
      }),
    );
    setIntegrationAppAdapter(integrationStoryApps(INTEGRATION_STORY_APP));
  } else {
    setExternalReferenceAdapter(createReferenceStoryAdapter(storyMode, WEB_DETAILS_HERO));
    setReferenceDataAdapter(
      referenceFixtureData(() => referenceStoryZero(storyMode, WEB_DETAILS_HERO)),
    );
  }

  const menuAttrs = $derived(mode === "unresolved" ? undefined : attrs);
  const onChoose = (display: string, method: string) => {
    outcome = `Chose ${display} (${method})`;
  };
  const onDismiss = () => {
    outcome = "Kept the link with Escape";
  };
</script>

<div class="flex max-w-full flex-col gap-3 p-4 text-foreground">
  {#if sheet}
    <ReferencePasteSheet attrs={menuAttrs} {preferred} {onChoose} {onDismiss} />
  {:else}
    <ReferencePasteMenu attrs={menuAttrs} {preferred} {onChoose} {onDismiss} />
  {/if}
  <p role="status" class="text-sm text-muted-foreground">{outcome || "Nothing chosen yet"}</p>
</div>

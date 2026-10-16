<script lang="ts">
  import type {
    ExternalReferenceDetails,
    ExternalReferenceTarget,
  } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { WebSearchSource } from "./webSearchSources";
  import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { setCitationContext } from "$lib/components/agents/mdx/citationContext";
  import { provideZeroEditorData } from "$lib/components/editor/adapters/editorData";
  import { provideStoryZero, STORY_UNKNOWN } from "$lib/components/zero/storyZero";

  interface Props {
    details?: (target: ExternalReferenceTarget) => ExternalReferenceDetails | undefined;
    citations?: readonly WebSearchSource[];
    children: Snippet;
  }

  const { details, citations = [], children }: Props = $props();

  setIsPhoneContext();
  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  provideStoryZero(() => ({ current: undefined, details: STORY_UNKNOWN }));
  provideZeroEditorData();
  setCitationContext(() => new Map(citations.map((source) => [source.url, source])));
  setExternalReferenceAdapter({
    resolve: (target) => {
      const resolved = details?.(target);

      return resolved === undefined
        ? new Promise<ExternalReferenceDetails>(() => undefined)
        : Promise.resolve(resolved);
    },
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    scopeKey: () => "workspace-story",
  });
</script>

<Tooltip.Provider>
  <main class="min-h-screen bg-background p-6 text-foreground">
    <div class="mx-auto max-w-2xl text-sm leading-6">{@render children()}</div>
  </main>
</Tooltip.Provider>

<script lang="ts">
  import type {
    ExternalReferenceDetails,
    ExternalReferenceTarget,
  } from "@reintersect/effect/schema";
  import type { WebSearchSource } from "./webSearchSources";
  import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideZeroEditorData } from "$lib/components/editor/adapters/editorData";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import WebSearchSources from "./WebSearchSources.svelte";

  interface Props {
    sources: readonly WebSearchSource[];
    resolve?: (target: ExternalReferenceTarget) => Promise<ExternalReferenceDetails>;
  }

  const { sources, resolve }: Props = $props();

  setIsPhoneContext();

  untrack(() => {
    if (resolve === undefined) return;

    provideStoryZero(() => ({ current: undefined, details: STORY_COMPLETE }));
    provideZeroEditorData();
    setExternalReferenceAdapter({
      resolve,
      settingsHref: () => undefined,
      accountSettingsHref: () => undefined,
      scopeKey: () => "workspace-test",
    });
  });
</script>

<WebSearchSources {sources} />

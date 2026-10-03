<script lang="ts">
  import type { PreviewOpener } from "$lib/components/agents/panel/browser/types";
  import { untrack } from "svelte";
  import { setPreviewConversationContext } from "$lib/components/agents/mdx/previewContext";
  import { providePreviewNavigator } from "$lib/components/agents/panel/browser/previewNavigation";
  import MdxPreview from "./MdxPreview.svelte";

  interface Props {
    url: string;
    navigator?: PreviewOpener;
  }

  const { url, navigator }: Props = $props();

  const opener = untrack(() => navigator);

  setPreviewConversationContext(() => "conversation-preview-card");

  if (opener !== undefined) providePreviewNavigator(opener);
</script>

<MdxPreview props={{ url, name: "Storefront" }} />

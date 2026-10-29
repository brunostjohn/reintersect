<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "#svelte/editor/presets/readOnlyConfigs.ts";
  import MaybeStaticContent from "#svelte/staticRenderer/MaybeStaticContent.svelte";
  import { storyStageContent } from "./storyStage.ts";

  interface Props {
    content: JSONContent;
    memoKey: string;
  }

  const { content, memoKey }: Props = $props();

  const staged = $derived(storyStageContent(content));
</script>

<MaybeStaticContent
  content={staged}
  type="story"
  config={READ_ONLY_RICH_TEXT_CONFIG}
  memoKey={`${memoKey}:stage`}
/>

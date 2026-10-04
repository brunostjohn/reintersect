<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PresetType } from "#svelte/editor/presets/index.ts";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { CustomEmojiAdapter } from "#svelte/nodes/customEmoji/adapter.ts";
  import type { MentionDataAdapter } from "#svelte/nodes/mention/types.ts";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { untrack } from "svelte";
  import { provideContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { setCitationDataAdapter } from "#svelte/marks/provenance/citationAdapter.ts";
  import { setCustomEmojiAdapter } from "#svelte/nodes/customEmoji/adapter.ts";
  import { setMentionDataAdapter } from "#svelte/nodes/mention/dataAdapter.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import MaybeStaticContent from "./MaybeStaticContent.svelte";

  interface Props {
    content: JSONContent;
    type: PresetType;
    mentions: MentionDataAdapter;
    customEmoji: CustomEmojiAdapter;
    citations: CitationDataAdapter;
  }

  const { content, type, mentions, customEmoji, citations }: Props = $props();

  setIsPhoneContext();
  provideContentHydration();
  setRichContentInteractive(() => true);
  setMentionDataAdapter(untrack(() => mentions));
  setCustomEmojiAdapter(untrack(() => customEmoji));
  setCitationDataAdapter(untrack(() => citations));
</script>

<Tooltip.Provider>
  <MaybeStaticContent {content} {type} config={{}} memoKey="server-content-host" />
</Tooltip.Provider>

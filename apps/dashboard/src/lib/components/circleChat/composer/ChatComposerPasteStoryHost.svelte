<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { resolveStoryReference } from "$lib/components/circleChat/chat/chatReferenceStoryFixtures";
  import CircleChatComposerStoryHost from "./CircleChatComposerStoryHost.svelte";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  setExternalReferenceAdapter({
    resolve: resolveStoryReference,
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    scopeKey: () => "workspace-story",
  });
</script>

<CircleChatComposerStoryHost scenario="empty" {theme} />

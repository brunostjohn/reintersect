<script lang="ts">
  import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { provideZeroEditorData } from "$lib/components/editor/adapters/editorData";
  import ChatStoryRows from "./ChatStoryRows.svelte";
  import {
    resolveStoryReference,
    STORY_BLOCK_MESSAGE,
    STORY_LEAD_MESSAGE,
  } from "./chatReferenceStoryFixtures";

  provideZeroEditorData();
  setExternalReferenceAdapter({
    resolve: resolveStoryReference,
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    scopeKey: () => "workspace-story",
  });
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col pb-6" data-chat-story-rows="">
  <ChatStoryRows rows={[STORY_LEAD_MESSAGE, STORY_BLOCK_MESSAGE]} starts={[]} />
</div>

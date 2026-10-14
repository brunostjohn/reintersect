<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type {
    ComposerStoryConnection,
    ComposerStoryModel,
  } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import {
    COMPOSER_STORY_CONNECTIONS,
    COMPOSER_STORY_MODEL_PROVIDERS,
    storyMentionAdapter,
  } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";
  import ChatMessageEditor from "./ChatMessageEditor.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";

  interface Props {
    content: JSONContent;
    votedPollId?: string;
    model?: ComposerStoryModel;
    connection?: ComposerStoryConnection;
    theme?: StoryTheme;
  }

  const { content, votedPollId, model = "ready", connection = "none", theme }: Props = $props();

  const POLL_QUERY = "polls.byId";
  const MESSAGE_ID = "message-story-edit";

  const editKey = commentEditKey(MESSAGE_ID);
  const storyViews: Readonly<Record<string, unknown>> = {
    "ai.modelProviders": COMPOSER_STORY_MODEL_PROVIDERS[untrack(() => model)],
    "connect.forCircle": COMPOSER_STORY_CONNECTIONS[untrack(() => connection)],
  };

  editDrafts.start(
    editKey,
    untrack(() => content),
  );
  setMentionAdapter(storyMentionAdapter);

  const viewFor = (queryName: string | undefined) => {
    if (queryName === POLL_QUERY && votedPollId !== undefined) {
      return { current: { id: votedPollId, firstVotedAt: 1 }, details: COMPLETE };
    }

    return {
      current: queryName === undefined ? undefined : storyViews[queryName],
      details: COMPLETE,
    };
  };
</script>

<ChatStoryProvider {theme} width="main" {viewFor}>
  <div class="mx-auto w-full max-w-3xl p-6">
    {#if editDrafts.has(editKey)}
      <ChatMessageEditor messageId={MESSAGE_ID} {editKey} />
    {/if}
  </div>
</ChatStoryProvider>

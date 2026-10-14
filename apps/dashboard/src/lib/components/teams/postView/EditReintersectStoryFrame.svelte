<script lang="ts">
  import type { ComposerStoryConnection } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import { createId } from "@paralleldrive/cuid2";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    COMPOSER_STORY_CONNECTIONS,
    COMPOSER_STORY_MODEL_PROVIDERS,
    storyMentionAdapter,
  } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import EditCommentEditor from "./EditCommentEditor.svelte";
  import EditPostEditor from "./EditPostEditor.svelte";

  interface Props {
    kind: "post" | "reply";
    connection?: ComposerStoryConnection;
  }

  const { kind, connection = "none" }: Props = $props();

  const STORY_TEAM_ID = "team-reintersect-edit-story";

  const client = new QueryClient();
  const id = createId();
  const titleEditKey = `${id}-title`;
  const contentEditKey = `${id}-content`;
  const text = (value: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
  });
  const originalContent = text("We will confirm the launch date at standup.");
  const storyViews: Readonly<Record<string, unknown>> = {
    "ai.modelProviders": COMPOSER_STORY_MODEL_PROVIDERS.ready,
    "connect.forCircle": COMPOSER_STORY_CONNECTIONS[untrack(() => connection)],
  };

  editDrafts.start(titleEditKey, text("Launch date"));
  editDrafts.start(contentEditKey, originalContent);
  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, { memberId: "member-story", orgId: "org-story", userId: "user-story" });
  setStoryZero((queryName) => ({
    current: queryName === undefined ? undefined : storyViews[queryName],
    details: COMPLETE,
  }));
  setMentionAdapter(storyMentionAdapter);
  onDestroy(() => {
    editDrafts.cancel(titleEditKey);
    editDrafts.cancel(contentEditKey);
    client.clear();
  });
</script>

<QueryClientProvider {client}>
  <Tooltip.Provider>
    <div class="min-h-72 max-w-2xl bg-background p-6 text-foreground">
      {#if kind === "post"}
        <EditPostEditor
          {originalContent}
          postId={id}
          teamId={STORY_TEAM_ID}
          external={false}
          {titleEditKey}
          {contentEditKey}
        />
      {:else}
        <EditCommentEditor
          {originalContent}
          postId={id}
          teamId={STORY_TEAM_ID}
          commentId={`${id}-reply`}
          editKey={contentEditKey}
        />
      {/if}
    </div>
  </Tooltip.Provider>
</QueryClientProvider>

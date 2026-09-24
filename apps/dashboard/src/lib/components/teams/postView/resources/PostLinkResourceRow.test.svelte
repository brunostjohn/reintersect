<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import { createTiptap, setMentionAdapter, Tiptap } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import PostLinkResourceRow from "./PostLinkResourceRow.svelte";

  interface Props {
    row: PostLinkRowData;
    canManage?: boolean;
    composer?: boolean;
  }

  const { row, canManage = false, composer = true }: Props = $props();

  setIsPhoneContext();
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  provideStoryZero(() => ({ current: undefined, details: STORY_COMPLETE }));

  const target = provideReplyComposerTarget();
  const tiptap = createTiptap({ type: "comments", allowUploads: false });

  const registerComposer: Attachment<HTMLElement> = (element) =>
    target.register({ controller: tiptap, element });

  export const replyContent = () => tiptap.getJSON();
  export const insertAgentConversation = () =>
    target.insertMention({
      itemType: "agentConversation",
      id: "conversation-9",
      text: "Replica drift triage",
      contextLabel: null,
    });
</script>

<Tooltip.Provider>
  <PostLinkResourceRow {row} {canManage} onopen={() => undefined} onunlink={() => undefined} />

  {#if composer}
    <div {@attach registerComposer}>
      <Tiptap controller={tiptap} />
    </div>
  {/if}
</Tooltip.Provider>

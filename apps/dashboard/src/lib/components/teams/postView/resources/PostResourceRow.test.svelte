<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ResourceRow } from "./types";
  import { createTiptap, Tiptap } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import PostResourceRow from "./PostResourceRow.svelte";

  interface Props {
    row: ResourceRow;
    canManage?: boolean;
    composer?: boolean;
  }

  const { row, canManage = false, composer = true }: Props = $props();

  setIsPhoneContext();

  const target = provideReplyComposerTarget();
  const tiptap = createTiptap({ type: "comments", allowUploads: false });

  const registerComposer: Attachment<HTMLElement> = (element) =>
    target.register({ controller: tiptap, element });

  export const replyContent = () => tiptap.getJSON();
</script>

<Tooltip.Provider>
  <PostResourceRow {row} {canManage} onopen={() => undefined} onunlink={() => undefined} />

  {#if composer}
    <div {@attach registerComposer}>
      <Tiptap controller={tiptap} />
    </div>
  {/if}
</Tooltip.Provider>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ResourceRow } from "./types";
  import { createTiptap, Tiptap } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideZeroReferenceData } from "$lib/components/editor/adapters/referenceData";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import PostResourceRow from "./PostResourceRow.svelte";

  interface Props {
    row: ResourceRow;
    canManage?: boolean;
    composer?: boolean;
    referenceResult?: Parameters<typeof provideStoryZero>[0];
  }

  const { row, canManage = false, composer = true, referenceResult }: Props = $props();

  setIsPhoneContext();
  provideStoryZero(() => referenceResult?.() ?? { current: undefined, details: STORY_COMPLETE });
  provideZeroReferenceData();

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

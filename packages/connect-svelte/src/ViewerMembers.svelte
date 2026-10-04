<script lang="ts">
  import type { ViewAuthor } from "./types";
  import { m } from "@reintersect/copy/messages";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerFaceStack from "./ViewerFaceStack.svelte";

  interface Props {
    members: ReadonlyArray<ViewAuthor>;
    count: number;
  }

  const { members, count }: Props = $props();

  const STACK_LIMIT = 5;
</script>

<span class="flex items-center gap-2" title={m.connect_viewer_members_label()}>
  {#if members.length > 0}
    <ViewerFaceStack faces={members} keyOf={({ id }) => id} size="sm" limit={STACK_LIMIT}>
      {#snippet face(member, slot)}
        <ViewerAvatar author={member} sizes={slot.sizes} class={slot.class} />
      {/snippet}
    </ViewerFaceStack>
  {/if}
  <span>{m.connect_viewer_members({ count })}</span>
</span>

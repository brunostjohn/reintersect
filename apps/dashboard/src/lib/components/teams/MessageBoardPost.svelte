<script lang="ts">
  import type { InferOutput } from "$lib/backendClient";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "../ui";
  import { Avatar } from "@reintersect/ui";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number] & {
      pending: true;
    };
  }

  const { post }: Props = $props();
</script>

<div class="rounded-xl bg-muted p-4">
  {#if post.pending}{:else}
    <div class="flex items-center gap-2">
      <Avatar.Root>
        <Avatar.Image src={post.author.user.image} />
        <Avatar.Fallback>{post.author.user.name.slice(0, 2)}</Avatar.Fallback>
      </Avatar.Root>
      <p class="text-sm text-muted-foreground">{post.author.user.name}</p>
    </div>
  {/if}
  <p class="mb-2 text-3xl font-semibold">{post.title}</p>
  <Tiptap json={post.content as JSONContent} editable={false} autofocus={false} />
</div>

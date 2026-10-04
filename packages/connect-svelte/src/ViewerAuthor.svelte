<script lang="ts">
  import type { ViewAuthor } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import AppChip from "./AppChip.svelte";
  import ExternalAuthorSubtitle from "./ExternalAuthorSubtitle.svelte";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerTimestamp from "./ViewerTimestamp.svelte";

  interface Props {
    author: ViewAuthor;
    createdAt: string;
    editedAt?: string | null;
    class?: string;
  }

  const { author, createdAt, editedAt = null, class: className }: Props = $props();
</script>

<div class={cn("flex min-w-0 items-center gap-2", className)}>
  <ViewerAvatar {author} sizes="24px" class="size-6 shrink-0" />
  <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
    <p class="break-words text-sm font-medium leading-none">{author.name}</p>
    {#if author.kind === "app"}
      <AppChip size="row" />
    {/if}
    {#if author.kind === "external" && author.workspaceName !== null}
      <ExternalAuthorSubtitle
        workspaceName={author.workspaceName}
        peerKind={author.peerKind}
        size="row"
      />
    {/if}
    <ViewerTimestamp time={createdAt} />
    {#if editedAt !== null}
      <span class="text-xs leading-none text-muted-foreground">{m.connect_viewer_edited()}</span>
    {/if}
  </div>
</div>

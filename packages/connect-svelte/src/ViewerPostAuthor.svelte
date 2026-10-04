<script lang="ts">
  import type { ViewAuthor } from "./types";
  import { m } from "@reintersect/copy/messages";
  import AppChip from "./AppChip.svelte";
  import ExternalAuthorSubtitle from "./ExternalAuthorSubtitle.svelte";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerTimestamp from "./ViewerTimestamp.svelte";

  interface Props {
    author: ViewAuthor;
    createdAt: string;
    editedAt: string | null;
  }

  const { author, createdAt, editedAt }: Props = $props();
</script>

<div class="flex items-center justify-between gap-2">
  <div class="flex min-w-0 items-center gap-2" data-testid="connect-viewer-post-author">
    <ViewerAvatar {author} sizes="32px" class="size-8 shrink-0" />
    <div class="flex min-w-0 flex-col gap-1">
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <p class="text-sm font-medium leading-none tracking-tighter">{author.name}</p>
        {#if author.kind === "app"}
          <AppChip size="row" />
        {:else if author.kind === "external" && author.workspaceName !== null}
          <ExternalAuthorSubtitle
            workspaceName={author.workspaceName}
            peerKind={author.peerKind}
            size="row"
          />
        {/if}
      </div>
    </div>
  </div>
  <div class="ml-auto flex shrink-0 items-center gap-2">
    <ViewerTimestamp time={createdAt} />
    {#if editedAt !== null}
      <span class="text-xs text-muted-foreground">{m.connect_viewer_edited()}</span>
    {/if}
  </div>
</div>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewAuthor } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import AppChip from "./AppChip.svelte";
  import ExternalAuthorSubtitle from "./ExternalAuthorSubtitle.svelte";
  import ViewerChatTime from "./ViewerChatTime.svelte";

  interface Props {
    author: ViewAuthor;
    time: string;
    href?: string | null;
    children?: Snippet;
  }

  const { author, time, href = null, children }: Props = $props();
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-2">
  <p
    class={cn(
      "min-w-0 max-w-full truncate text-sm font-semibold leading-5",
      author.kind === "agent" && "text-muted-foreground",
    )}
  >
    {author.name}
  </p>
  {#if author.kind === "app"}
    <AppChip size="row" class="shrink-0" />
  {:else if author.kind === "external" && author.workspaceName !== null}
    <ExternalAuthorSubtitle
      workspaceName={author.workspaceName}
      peerKind={author.peerKind}
      size="row"
      class="shrink"
    />
  {/if}
  <ViewerChatTime {time} {href} />
  {@render children?.()}
</div>

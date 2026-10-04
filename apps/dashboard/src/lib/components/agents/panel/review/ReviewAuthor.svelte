<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    children?: Snippet;
  }

  const { children }: Props = $props();

  const me = useZeroQuery(() => queries.people.meMember());
</script>

<div class="flex min-w-0 items-center gap-2 text-[13px]">
  <RowAvatar
    memberId={me.current?.id}
    user={me.current?.user ?? null}
    sizes="24px"
    class="size-6 shrink-0"
  />
  <span class="font-medium text-foreground">{m.agents_review_comment_author()}</span>
  {#if children}
    <span class="ml-auto min-w-0 truncate text-xs text-muted-foreground">
      {@render children()}
    </span>
  {/if}
</div>

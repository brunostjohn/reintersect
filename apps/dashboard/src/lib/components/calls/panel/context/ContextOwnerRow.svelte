<script lang="ts">
  import type { CallContextOwner } from "./types";
  import { personPath } from "@reintersect/effect/schema";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { CONTEXT_GLYPH } from "./contextStyles";

  interface Props {
    owner: CallContextOwner;
    onopen: () => void;
  }

  const { owner, onopen }: Props = $props();
</script>

<a
  href={personPath({ personId: owner.memberId })}
  class="flex min-w-0 items-start gap-1.5 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  onclick={onopen}
>
  <span class={CONTEXT_GLYPH}>
    <AvatarWrapper memberId={owner.memberId} sizes="16px" class="size-4 shrink-0" />
  </span>
  <span class="flex min-w-0 flex-col">
    <span class="font-medium text-foreground">{owner.name}</span>
    <span
      class="mt-0.5 text-[11px] leading-4 text-muted-foreground [overflow-wrap:anywhere] [text-wrap:pretty]"
    >
      {owner.fact}
    </span>
  </span>
</a>

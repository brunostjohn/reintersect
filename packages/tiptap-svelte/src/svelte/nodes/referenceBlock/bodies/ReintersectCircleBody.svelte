<script lang="ts">
  import type { ReintersectCircleReferenceData } from "#svelte/nodes/externalReference/types.ts";
  import Globe from "@lucide/svelte/icons/globe";
  import Link2 from "@lucide/svelte/icons/link-2";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { m } from "@reintersect/copy/messages";
  import {
    REFERENCE_BODY_LINE_CLASS,
    REFERENCE_BODY_META_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    circle: ReintersectCircleReferenceData;
  }

  const { circle }: Props = $props();

  const description = $derived(circle.description?.trim() ?? "");
</script>

<div class="flex min-w-0 items-center gap-2.5" data-reintersect-circle={circle.id}>
  <span
    class="flex size-6 shrink-0 select-none items-center justify-center text-[18px] leading-none"
    aria-hidden="true"
    >{circle.emoji ?? "#"}</span
  >
  <div class="flex min-w-0 flex-1 flex-col gap-1">
    {#if description}
      <p class="line-clamp-2 whitespace-pre-line break-words {REFERENCE_BODY_LINE_CLASS}">
        {description}
      </p>
    {/if}
    <p class={REFERENCE_BODY_META_CLASS} data-reintersect-circle-visibility={circle.visibility}>
      <span class="inline-flex shrink-0 items-center gap-1.5">
        {#if circle.visibility === "private"}
          <LockKeyhole class="size-3 shrink-0" aria-hidden="true" />
          {m.circles_visibility_private()}
        {:else}
          <Globe class="size-3 shrink-0" aria-hidden="true" />
          {m.circles_visibility_public()}
        {/if}
      </span>
      {#if circle.external}
        <span class="inline-flex shrink-0 items-center gap-1.5" data-reintersect-circle-external>
          <Link2 class="size-3 shrink-0" aria-hidden="true" />
          {m.connect_sidebar_external_circle()}
        </span>
      {/if}
    </p>
  </div>
</div>

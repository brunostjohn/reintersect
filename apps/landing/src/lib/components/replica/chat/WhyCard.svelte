<script module lang="ts">
  const META_CLASS = "flex min-w-0 items-center gap-1 text-[11px] font-medium leading-4";

  const LONG_STATUS_LABEL = 32;
</script>

<script lang="ts">
  import type { StoryPhase, StoryWhy } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import AuthorAvatar from "$lib/components/replica/base/AuthorAvatar.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import { authorName, plainText, storyMessage } from "./entries";

  interface Props {
    why: StoryWhy;
    phase: StoryPhase;
  }

  const { why, phase }: Props = $props();

  const cited = $derived(storyMessage(why.messageId));
  const metaBelow = $derived(why.status.length > LONG_STATUS_LABEL);
</script>

<div class="flex flex-col gap-3 p-3" data-status-why="">
  <div
    class={[
      "flex min-w-0 gap-x-3 gap-y-1",
      metaBelow ? "flex-col" : "items-start justify-between",
    ]}
  >
    <p class="flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-5 text-foreground">
      <PhaseGlyph {phase} size={14} class="mt-[3px]" />
      <span class="min-w-0 text-pretty break-words">{why.status}</span>
    </p>

    <p
      class={[
        META_CLASS,
        "text-muted-foreground",
        metaBelow ? "pl-5" : "mt-0.5 max-w-[60%] shrink-0",
      ]}
    >
      <span class="truncate">{why.setBy}</span>
      <span aria-hidden="true">·</span>
      <span class="shrink-0 tabular-nums">{why.time}</span>
    </p>
  </div>

  {#if cited}
    <figure class="flex min-w-0 flex-col gap-2">
      <blockquote
        class="line-clamp-4 border-l-2 border-border pl-2.5 text-[13px] leading-[1.45] text-foreground/90 [text-wrap:pretty]"
      >
        {plainText(cited)}
      </blockquote>

      <figcaption class="{META_CLASS} pl-3 text-muted-foreground">
        <AuthorAvatar author={cited.author} size={16} />
        <span class="ml-0.5 truncate text-foreground/80">{authorName(cited.author)}</span>
        <span aria-hidden="true">·</span>
        <span class="shrink-0 tabular-nums">{why.time}</span>
        <span
          class="-my-1 ml-auto inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-foreground/80"
        >
          {CHROME.jumpToMessage}
          <Icon id="arrow-up-right" size={12} />
        </span>
      </figcaption>
    </figure>
  {/if}
</div>

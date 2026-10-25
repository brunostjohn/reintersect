<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryAuthor } from "$lib/story/types";
  import type { MomentPhases } from "./content";
  import AgentChip from "$lib/components/replica/base/AgentChip.svelte";
  import AuthorAvatar from "$lib/components/replica/base/AuthorAvatar.svelte";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import { authorName } from "$lib/components/replica/chat/entries";

  interface Props {
    author: StoryAuthor;
    time: string;
    conversation?: string;
    phases?: MomentPhases;
    children: Snippet;
  }

  const { author, time, conversation, phases, children }: Props = $props();
</script>

<div class="relative isolate">
  <div class="block px-4 pb-0.5 pt-2">
    <div class="flex gap-3">
      <div class="relative w-8 shrink-0"><AuthorAvatar {author} size={32} /></div>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate text-sm font-semibold leading-5">{authorName(author)}</p>
          <span class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
            {#if author.kind === "reintersect"}
              <AgentChip />
            {/if}
            <p class="shrink-0 text-[0.65rem] leading-none text-muted-foreground">
              <time>{time}</time>
            </p>
          </span>
          {#if conversation && phases}
            <span class="flex min-w-0 flex-1 basis-0 items-center gap-1.5" data-chat-tag="topic">
              <span aria-hidden="true" class="shrink-0 text-xs text-muted-foreground/60">·</span>
              <span
                class="relative inline-flex h-5 min-w-0 max-w-72 shrink items-center gap-1 rounded-sm text-xs font-medium leading-none text-muted-foreground"
              >
                <span class="min-w-0 truncate">{conversation}</span>
              </span>
              <span
                class="relative grid shrink-0 items-center text-xs leading-4 text-muted-foreground [--int-delay:260ms] [&>*]:[grid-area:1/1]"
              >
                <span class="inline-flex" data-int-before>
                  <PhaseGlyph phase={phases.before} size={12} />
                </span>
                <span class="inline-flex" data-int-pop>
                  <PhaseGlyph phase={phases.after} size={12} />
                </span>
              </span>
            </span>
          {/if}
        </div>
        <div class="min-w-0 break-words text-base text-foreground">{@render children()}</div>
      </div>
    </div>
  </div>
</div>

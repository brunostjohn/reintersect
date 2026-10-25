<script lang="ts">
  import type { BoardCardDisplay } from "$lib/components/replica/types";
  import type { PersonId } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import { CHROME, waitingOnLabel } from "$lib/components/replica/base/chrome";
  import FaceStack from "$lib/components/replica/base/FaceStack.svelte";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CONVERSATIONS, PEOPLE } from "$lib/story/fixtures";

  interface Props {
    display: BoardCardDisplay;
    viewer: PersonId;
  }

  const { display, viewer }: Props = $props();

  const card = $derived(display.card);
  const conversation = $derived(CONVERSATIONS[card.conversation]);
  const people = $derived(card.people.slice(0, 3).map((id) => PEOPLE[id]));
  const waiting = $derived.by(() => {
    if (card.phase !== "waiting" || card.waitingOn === undefined) return null;
    if (card.waitingOn === viewer) return CHROME.waitingOnYou;

    return waitingOnLabel(PEOPLE[card.waitingOn].firstName);
  });
</script>

<article
  class="group/card relative flex select-none flex-col gap-1.5 rounded-lg border border-border bg-background p-2.5 shadow-sm dark:bg-muted/70 dark:shadow-none"
  data-board-card={card.conversation}
  data-demo={TARGETS.boardCard(card.conversation)}
>
  <div class="flex min-w-0 items-start gap-1.5">
    <span class="flex h-[18px] shrink-0 items-center">
      <Icon
        id={card.phase === "decided" ? "gavel" : "message-square"}
        size={14}
        class="shrink-0 text-muted-foreground"
      />
    </span>

    <span class="min-w-0 flex-1 rounded-sm text-[13px] font-medium leading-[18px]">
      <span class="block min-w-0 max-w-full text-pretty text-foreground/75">
        <span class="line-clamp-2">{conversation.title}</span>
      </span>
    </span>

    <span
      class="relative z-10 -my-1 -mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground"
    >
      <Icon id="ellipsis" size={16} />
    </span>
  </div>

  <div class="flex min-w-0 items-center gap-2 pt-0.5">
    {#if waiting}
      <span
        class="relative z-10 inline-flex h-5 min-w-0 max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-border pl-1.5 pr-2 text-[11px] font-medium leading-4 text-muted-foreground"
        data-status-chip=""
      >
        <PhaseGlyph phase="waiting" size={12} />
        <span class="min-w-0 truncate">{waiting}</span>
      </span>
    {/if}

    <span class="ml-auto flex shrink-0 items-center gap-2">
      <FaceStack {people} />
      <p class="shrink-0 text-[11px] leading-none tabular-nums text-muted-foreground">
        {card.time}
      </p>
    </span>
  </div>
</article>

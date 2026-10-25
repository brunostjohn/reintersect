<script module lang="ts">
  import type { MessageSegment } from "$lib/story/types";

  interface PlacedSegment {
    readonly key: string;
    readonly segment: MessageSegment;
  }

  export const MENTION_CHIP_CLASS =
    "mention-chip inline-flex h-[1lh] max-w-full -translate-y-[0.1em] items-center gap-1 rounded-md border px-1.5 align-middle font-normal leading-[inherit] no-underline decoration-transparent";

  export const MENTION_REST_CLASS = "border-border/80 bg-muted/80 text-foreground/85";

  const MENTION_SELF_CLASS =
    "border-brand-500/35 bg-brand-500/15 text-brand-800 dark:border-brand-400/40 dark:bg-brand-400/20 dark:text-brand-200";

  const MENTION_LAYER_CLASS = "absolute -inset-px flex items-center gap-1 rounded-md border px-1.5";
</script>

<script lang="ts">
  import type { ViewerHandoff } from "$lib/components/replica/types";
  import type { PersonId, ReferenceId, StoryMessage, StoryPerson } from "$lib/story/types";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import { lerp } from "$lib/components/replica/base/motion";
  import ReferenceChip from "$lib/components/replica/references/ReferenceChip.svelte";
  import { REFERENCES } from "$lib/story/fixtures";
  import { mentionedPerson } from "./entries";

  interface Props {
    message: StoryMessage;
    viewer: PersonId;
    handoff?: ViewerHandoff | null;
    referenceHover?: { reference: ReferenceId; progress: number } | null;
  }

  const { message, viewer, handoff = null, referenceHover = null }: Props = $props();

  const placed = $derived(
    message.body.map(
      (segment, index): PlacedSegment => ({ key: `${message.id}-${index}`, segment }),
    ),
  );

  const hoverFor = (reference: ReferenceId) =>
    referenceHover?.reference === reference ? referenceHover.progress : 0;

  const selfFor = (person: PersonId | undefined) => {
    const now = person === viewer ? 1 : 0;
    if (!handoff || handoff.progress >= 1) return now;

    return lerp([person === handoff.from ? 1 : 0, now], handoff.progress);
  };
</script>

{#snippet personMention(person: StoryPerson)}
  <Avatar {person} size={14} class="ring-0" />
  <span class="truncate">{person.name}</span>
{/snippet}

<div class="min-w-0 break-words text-base text-foreground" data-chat-body={message.id}>
  <p class="leading-[1.5]">
    {#each placed as item (item.key)}
      {#if item.segment.kind === "text"}
        {item.segment.text}
      {:else if item.segment.kind === "mention"}
        {@const person = mentionedPerson(item.segment.label)}
        {@const self = selfFor(person?.id)}
        {#if person && self > 0 && self < 1}
          <span
            class={[MENTION_CHIP_CLASS, "relative border-transparent"]}
            data-mention={person.id}
          >
            <span class="invisible contents">{@render personMention(person)}</span>
            <span
              aria-hidden="true"
              class={[MENTION_LAYER_CLASS, MENTION_REST_CLASS]}
              style:opacity={1 - self}
            >
              {@render personMention(person)}
            </span>
            <span
              aria-hidden="true"
              class={[MENTION_LAYER_CLASS, MENTION_SELF_CLASS]}
              style:opacity={self}
            >
              {@render personMention(person)}
            </span>
          </span>
        {:else}
          <span
            class={[MENTION_CHIP_CLASS, self === 1 ? MENTION_SELF_CLASS : MENTION_REST_CLASS]}
            data-mention={person?.id ?? "reintersect"}
          >
            {#if person}
              {@render personMention(person)}
            {:else}
              <ReintersectMark class="size-3.5 shrink-0" />
              <span class="truncate">{CHROME.reintersect}</span>
            {/if}
          </span>
        {/if}
      {:else}
        <span class="contents">
          <ReferenceChip
            reference={REFERENCES[item.segment.reference]}
            hover={hoverFor(item.segment.reference)}
          />
        </span>
      {/if}
    {/each}
  </p>
</div>

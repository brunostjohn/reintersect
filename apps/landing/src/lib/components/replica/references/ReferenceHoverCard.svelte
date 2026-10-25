<script module lang="ts">
  const SEGMENT_CLASS = "-mx-1.5 -my-1 rounded-md px-1.5 py-1 no-underline";
</script>

<script lang="ts">
  import type { StoryReference } from "$lib/story/types";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { revealStyle } from "$lib/components/replica/machine/motion";
  import { openingMessage, plainText } from "$lib/components/replica/pane/messages";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CONVERSATIONS, circleById, DECISION, NUDGE, PEOPLE } from "$lib/story/fixtures";

  interface Props {
    reference: StoryReference;
    progress: number;
  }

  const { reference, progress }: Props = $props();

  const decided = $derived(reference.glyph === "decision");
  const parent = $derived(
    reference.id === "dropOff" ? CONVERSATIONS.dropOff : CONVERSATIONS[NUDGE.conversation],
  );
  const circle = $derived(circleById(parent.circle));
  const title = $derived(reference.preview?.title ?? reference.label);
  const excerpt = $derived(
    reference.preview?.summary ?? plainText(openingMessage(parent.id)?.body ?? []),
  );
  const contributors = $derived(DECISION.contributors.map((person) => PEOPLE[person]));
</script>

<span
  class="relative z-50 block w-[440px] max-w-[calc(100vw-2rem)] [[data-replica-layout=compact]_&]:w-full rounded-xl border border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg outline-none backdrop-blur-lg backdrop-brightness-75 backdrop-saturate-150"
  style={revealStyle({ progress, rise: -8, scale: 0.95 })}
  data-demo={TARGETS.referenceHover}
>
  <span class="flex flex-col gap-2.5 px-4 pb-3 pt-3.5">
    <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span class={["flex min-w-0 items-center gap-1.5", SEGMENT_CLASS]}>
        <span class="select-none text-[11px] leading-none">{circle.emoji}</span>
        <span class="min-w-0 truncate font-medium">{circle.name}</span>
      </span>
    </span>

    {#if decided}
      <span class={["block w-full text-left", SEGMENT_CLASS]}>
        <span class="block truncate text-[13px] leading-[1.35] text-muted-foreground"
          >{parent.title}</span
        >
        <span class="mt-2 flex gap-2.5">
          <span class="w-[3px] shrink-0 self-stretch rounded-full bg-brand-600"></span>
          <span class="block min-w-0">
            <span
              class="block text-[15px] font-medium leading-[1.3] text-foreground [text-wrap:pretty]"
              >{title}</span
            >
            <span class="mt-1.5 block text-[13px] leading-[1.5] text-muted-foreground">
              <span class="line-clamp-2 max-h-[39px] overflow-hidden whitespace-pre-wrap"
                >{excerpt}</span
              >
            </span>
          </span>
        </span>
      </span>

      <span
        class="flex min-w-0 items-center gap-[7px] whitespace-nowrap text-xs text-muted-foreground/80"
      >
        <span class="flex shrink-0 items-center pl-[5px]">
          {#each contributors as person (person.id)}
            <span
              class="-ml-[5px] flex size-4 shrink-0 rounded-full ring-[1.5px] ring-primary-foreground"
            >
              <Avatar {person} size={16} />
            </span>
          {/each}
        </span>
        <span class="block min-w-0 flex-1 truncate"
          >Based on replies from
          <span class="font-medium text-muted-foreground"
            >{contributors.length}
            {contributors.length === 1 ? "contributor" : "contributors"}</span
          ></span
        >
      </span>
    {:else}
      <span class={["block", SEGMENT_CLASS]}>
        <span class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground"
          >{title}</span
        >
        <span class="mt-1.5 block text-[13px] leading-[1.5] text-muted-foreground">
          <span class="block max-h-[78px] overflow-hidden whitespace-pre-wrap">{excerpt}</span>
        </span>
      </span>
    {/if}
  </span>
</span>

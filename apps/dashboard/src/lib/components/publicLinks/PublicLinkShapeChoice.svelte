<script module lang="ts">
  import Flag from "@lucide/svelte/icons/flag";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";

  const wholeHint = (messageCount: number) =>
    messageCount > 0
      ? m.public_links_dialog_shape_whole_hint_count({ count: messageCount })
      : m.public_links_dialog_shape_whole_hint();

  const OPTIONS = [
    {
      shape: "outcome",
      icon: Flag,
      label: () => m.public_links_dialog_shape_outcome(),
      hint: (_messageCount: number) => m.public_links_dialog_shape_outcome_hint(),
    },
    {
      shape: "whole",
      icon: MessagesSquare,
      label: () => m.public_links_dialog_shape_whole(),
      hint: wholeHint,
    },
  ] as const;
</script>

<script lang="ts">
  import {
    type PublicLinkShape,
    PublicLinkShapeSchema,
  } from "@reintersect/effect/types/publicLink";
  import { RadioGroup } from "@reintersect/ui";
  import { Schema } from "effect";

  interface Props {
    value: PublicLinkShape;
    messageCount: number;
    disabled?: boolean;
    onchange: (shape: PublicLinkShape) => void;
  }

  const { value, messageCount, disabled = false, onchange }: Props = $props();

  const uid = $props.id();

  let group = $state<HTMLElement | null>(null);

  const choose = (next: string) => {
    if (Schema.is(PublicLinkShapeSchema)(next)) onchange(next);
  };

  export const focusChosen = () =>
    group?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
</script>

<div bind:this={group} data-testid="public-link-shape">
  <RadioGroup.Root
    bind:value={() => value, choose}
    aria-label={m.public_links_dialog_shape_label()}
    {disabled}
    class="gap-3"
  >
    {#each OPTIONS as option (option.shape)}
      <label
        for={`${uid}-${option.shape}`}
        class="flex cursor-pointer select-none items-center gap-4"
      >
        <span class="flex min-w-0 flex-1 gap-3">
          <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
            <option.icon class="size-4 text-muted-foreground" />
          </span>
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="text-sm font-medium leading-5">{option.label()}</span>
            <span
              class="text-pretty text-[13px] leading-snug text-muted-foreground"
              data-testid={`public-link-shape-${option.shape}-hint`}
            >
              {option.hint(messageCount)}
            </span>
          </span>
        </span>
        <RadioGroup.Item
          id={`${uid}-${option.shape}`}
          value={option.shape}
          class="shrink-0"
          data-testid={`public-link-shape-${option.shape}`}
        />
      </label>
    {/each}
  </RadioGroup.Root>
</div>

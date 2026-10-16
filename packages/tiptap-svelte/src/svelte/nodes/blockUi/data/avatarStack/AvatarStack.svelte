<script lang="ts">
  import type { AvatarStackAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import { avatarStackView } from "@reintersect/tiptap/isomorphic/blockUiView";
  import * as Popover from "@reintersect/ui/components/Popover";
  import { cn } from "@reintersect/ui/utils";
  import PersonAvatar from "#svelte/nodes/blockUi/data/person/PersonAvatar.svelte";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import { NEUTRAL_CHIP_TEXT_CLASS, TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import {
    BLOCK_UI_FOCUS_RING_CLASS,
    BLOCK_UI_SURFACE_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import AvatarStackPerson from "./AvatarStackPerson.svelte";

  interface Props {
    attrs: Pick<AvatarStackAttrs, "label" | "people">;
  }

  const { attrs }: Props = $props();

  const live = useBlockUiLive();
  const id = $props.id();

  const everyone = new MountWhileOpen(live);

  const view = $derived(avatarStackView(attrs.people));
  const heading = $derived(attrs.label ?? m.common_labels_people());
  const labelId = $derived(`${id}-label`);
  const headingId = $derived(`${id}-heading`);
</script>

<div class="notiptap flex min-w-0 items-center gap-2" data-type="uiAvatarStack">
  <div class="flex shrink-0 items-center gap-1">
    <ul
      class="m-0 flex list-none items-center -space-x-1.5 p-0"
      aria-label={attrs.label === undefined ? heading : undefined}
      aria-labelledby={attrs.label === undefined ? undefined : labelId}
    >
      {#each view.visible as person, index (index)}
        <li class="flex" title={person.name}>
          <PersonAvatar {person} class={cn("size-6", BLOCK_UI_SURFACE_RING_CLASS)} />
          <span class="sr-only">{person.name}</span>
        </li>
      {/each}
    </ul>
    {#if view.hidden.length > 0}
      {#snippet moreTrigger(props: Record<string, unknown>)}
        <button
          {...props}
          type="button"
          class={cn(
            "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 tabular-nums transition-colors hover:bg-foreground/10",
            BLOCK_UI_TYPE.caption,
            TONE_CLASSES.neutral.soft,
            NEUTRAL_CHIP_TEXT_CLASS,
            BLOCK_UI_FOCUS_RING_CLASS,
          )}
          aria-label={m.integration_blocks_data_avatar_stack_show_all({ count: view.hidden.length })}
          data-avatar-stack-more
        >
          {m.integration_blocks_data_avatar_stack_more({ count: view.hidden.length })}
        </button>
      {/snippet}
      {#if live.current}
        <Popover.Root bind:open={everyone.open} onOpenChangeComplete={everyone.settled}>
          <Popover.Trigger>
            {#snippet child({ props })}
              {@render moreTrigger(props)}
            {/snippet}
          </Popover.Trigger>
          {#if everyone.mounted}
            <Popover.Content align="start" class="w-64 p-0">
              <p id={headingId} class={["m-0 px-3 pb-1 pt-3", BLOCK_UI_TYPE.label]}>{heading}</p>
              <ul
                class="m-0 flex max-h-72 list-none flex-col overflow-y-auto p-1.5"
                aria-labelledby={headingId}
              >
                {#each attrs.people as person, index (index)}
                  <li class="min-w-0"><AvatarStackPerson {person} /></li>
                {/each}
              </ul>
            </Popover.Content>
          {/if}
        </Popover.Root>
      {:else}
        {@render moreTrigger({
          "aria-haspopup": "dialog",
          onclick: openWhenLive(live, () => {
            everyone.open = true;
          }),
        })}
      {/if}
    {/if}
  </div>
  {#if attrs.label !== undefined}
    <BlockUiLabel labelRole="meta" id={labelId} text={attrs.label} class={BLOCK_UI_TYPE.meta} />
  {/if}
</div>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { InputModality } from "$lib/composerAutofocus";
  import type { ActivityItem, ActivityMode } from "./types";
  import { on } from "svelte/events";
  import { settle } from "$lib/components/notificationsLab/labMotion";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import { COMPOSER_ESCAPE_EVENT } from "$lib/composerEscape";
  import ActivityBack from "./ActivityBack.svelte";
  import ActivityHeaderActions from "./ActivityHeaderActions.svelte";
  import ActivityPreview from "./ActivityPreview.svelte";
  import ActivityReasonLine from "./ActivityReasonLine.svelte";
  import ActivityThing from "./ActivityThing.svelte";

  interface Props {
    item: ActivityItem;
    mode: ActivityMode;
    entry: InputModality;
    focusRequest: number;
    onact: () => void;
    onsnooze: () => void;
    onback: () => void;
    onescape: () => void;
  }

  const { item, mode, entry, focusRequest, onact, onsnooze, onback, onescape }: Props = $props();

  const live = $derived(mode === "live" && item.target.kind !== "preview");
  const slots = { reason, agentReason, actions, leading };

  const escapeToList: Attachment<HTMLElement> = (node) => {
    const offComposer = on(node, COMPOSER_ESCAPE_EVENT, () => {
      if (entry === "keyboard") onescape();
    });
    const offKeys = on(node, "keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || entry !== "keyboard") return;
      if (event.target instanceof HTMLElement && event.target.isContentEditable) return;

      event.preventDefault();
      onescape();
    });

    return () => {
      offComposer();
      offKeys();
    };
  };
</script>

{#snippet reasonLine(column: boolean)}
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <ActivityReasonLine stack={item.stack} {column} class="flex-1" />
    <div class="flex shrink-0 [@container_activity_(min-width:48rem)]:hidden">
      <ActivityHeaderActions stack={item.stack} compact {onact} {onsnooze} />
    </div>
  </div>
{/snippet}

{#snippet reason()}
  {@render reasonLine(false)}
{/snippet}

{#snippet agentReason()}
  {@render reasonLine(true)}
{/snippet}

{#snippet actions()}
  <div class="hidden shrink-0 [@container_activity_(min-width:48rem)]:flex">
    <ActivityHeaderActions stack={item.stack} {onact} {onsnooze} />
  </div>
{/snippet}

{#snippet leading()}
  <ActivityBack {onback} />
{/snippet}

<div
  class="relative min-h-0 flex-1"
  data-activity-mode={live ? "live" : "preview"}
  {@attach escapeToList}
>
  {#key item.stack.id}
    <div
      class="absolute inset-0 isolate flex flex-col"
      inert={live}
      aria-hidden={live ? "true" : undefined}
    >
      <ActivityPreview stack={item.stack} {slots} />
    </div>
    {#if live}
      <div class="absolute inset-0 z-[1] flex bg-background" in:settle={{ rise: 2 }}>
        <ActivityThing
          target={item.target}
          title={item.stack.title}
          autofocus={entry === "pointer" && shouldAutofocusComposer()}
          {focusRequest}
          {slots}
          onclose={onback}
        />
      </div>
    {/if}
  {/key}
</div>

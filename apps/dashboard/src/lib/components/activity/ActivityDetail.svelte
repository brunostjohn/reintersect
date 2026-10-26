<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { InputModality } from "$lib/composerAutofocus";
  import type { ActivityEntry, ActivityMode, ActivitySnoozeChoice } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { on } from "svelte/events";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import { COMPOSER_ESCAPE_EVENT } from "$lib/composerEscape";
  import ActivityBack from "./ActivityBack.svelte";
  import ActivityHeaderActions from "./ActivityHeaderActions.svelte";
  import ActivityPreview from "./ActivityPreview.svelte";
  import ActivityReasonLine from "./ActivityReasonLine.svelte";
  import ActivityThing from "./ActivityThing.svelte";
  import { activityOpenTarget, showsLiveSource } from "./activityHref";
  import { SETTLE_MS, settle } from "./activityMotion";
  import { useActivityPromise } from "./activityPromise.svelte";
  import { useNamedActivityEntry } from "./activitySubject.svelte";

  interface Props {
    entry: ActivityEntry;
    mode: ActivityMode;
    wide: boolean;
    opened: boolean;
    entryModality: InputModality;
    focusRequest: number;
    onmarkunread: () => void;
    ondelete: () => void;
    onpromisedone: () => void;
    onpromisedrop: () => void;
    onsnooze: (choice: ActivitySnoozeChoice) => void;
    onback: () => void;
    onescape: () => void;
  }

  const {
    entry: source,
    mode,
    wide,
    opened,
    entryModality,
    focusRequest,
    onmarkunread,
    ondelete,
    onpromisedone,
    onpromisedrop,
    onsnooze,
    onback,
    onescape,
  }: Props = $props();

  const named = useNamedActivityEntry(() => source);

  const entry = $derived(named.current);
  const promise = useActivityPromise(() => entry);
  const open = $derived.by(() => {
    const view = promise.current;

    if (view?.href) {
      return {
        href: view.href,
        label: view.source === "call" ? m.activity_open_recap() : m.activity_open_message(),
      };
    }

    return activityOpenTarget(entry);
  });
  const live = $derived(mode === "live" && showsLiveSource(entry));
  const slots = { reason, agentReason, actions, leading };

  let settledId = $state<string | null>(null);

  const covered = $derived(live && settledId === entry.id);
  const liveId = $derived(live ? entry.id : null);

  $effect(() => {
    const id = liveId;

    if (id === null) return;

    const timer = setTimeout(() => (settledId = id), SETTLE_MS);

    return () => {
      clearTimeout(timer);
      settledId = null;
    };
  });

  const escapeToList: Attachment<HTMLElement> = (node) => {
    const offComposer = on(node, COMPOSER_ESCAPE_EVENT, () => {
      if (entryModality === "keyboard") onescape();
    });
    const offKeys = on(node, "keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || entryModality !== "keyboard") return;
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
  <div
    class="flex min-w-0 flex-1 items-center gap-1 [[data-pane-header-bar]_&]:contents"
    data-activity-reason-row=""
  >
    <ActivityReasonLine
      {entry}
      {column}
      class="flex-1 [[data-pane-header-bar]_&]:flex-initial [[data-pane-header-bar]_&]:shrink"
    />
    {#if !wide}
      <div
        class="flex shrink-0 [[data-pane-header-bar]_&]:order-last [[data-pane-header-bar]_&]:ms-auto"
      >
        <ActivityHeaderActions {entry} {open} compact {onmarkunread} {ondelete} {onsnooze} />
      </div>
    {/if}
  </div>
{/snippet}

{#snippet reason()}
  {@render reasonLine(false)}
{/snippet}

{#snippet agentReason()}
  {@render reasonLine(true)}
{/snippet}

{#snippet actions()}
  {#if wide}
    <div class="flex shrink-0">
      <ActivityHeaderActions {entry} {open} {onmarkunread} {ondelete} {onsnooze} />
    </div>
  {/if}
{/snippet}

{#snippet leading()}
  <ActivityBack {onback} />
{/snippet}

<div
  class="relative min-h-0 flex-1"
  data-activity-mode={live ? "live" : "preview"}
  {@attach escapeToList}
>
  {#key entry.id}
    {#if !covered}
      <div
        class="absolute inset-0 isolate flex flex-col"
        data-activity-preview-layer=""
        inert={live}
        aria-hidden={live ? "true" : undefined}
      >
        <ActivityPreview {entry} {slots} underLive={live} {ondelete} />
      </div>
    {/if}
    {#if live}
      <div class="absolute inset-0 z-[1] flex bg-background" in:settle={{ rise: 2 }}>
        <ActivityThing
          {entry}
          {opened}
          autofocus={entryModality === "pointer" && shouldAutofocusComposer()}
          {focusRequest}
          {slots}
          ondone={onpromisedone}
          ondrop={onpromisedrop}
          onclose={onback}
        />
      </div>
    {/if}
  {/key}
</div>

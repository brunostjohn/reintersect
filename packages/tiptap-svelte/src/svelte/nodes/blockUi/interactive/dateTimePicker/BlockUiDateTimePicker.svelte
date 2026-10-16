<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { DateTimePickerAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import {
    compareBlockDates,
    decodeAttrs,
    formatBlockDate,
    formatBoundary,
    parseBlockDate,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import Button from "@reintersect/ui/components/Button";
  import DateTimePicker from "@reintersect/ui/components/DateTimePicker";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import {
    BLOCK_UI_ERROR_CLASS,
    BLOCK_UI_FIELD_CLASS,
    BLOCK_UI_LABEL_CLASS,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import DateTimePickerStandIn from "./DateTimePickerStandIn.svelte";

  interface Props {
    attrs: unknown;
  }

  const { attrs }: Props = $props();

  const session = useIntegrationBlock();
  const form = useBlockUiForm();
  const live = useBlockUiLive();
  const id = $props.id();

  const noteId = `${id}-note`;
  const calendar = new MountWhileOpen(live);

  const field = $derived(Option.getOrUndefined(decodeAttrs(DateTimePickerAttrsSchema, attrs)));
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const writable = $derived(mode.kind === "interactive");
  const dateOnly = $derived(field?.mode === "date");
  const stored = $derived.by(() => {
    if (!field) return undefined;

    return session?.store.has(field.input) ? session.store.option(field.input) : field.value;
  });
  const value = $derived(parseBlockDate(stored) ?? null);
  const min = $derived(parseBlockDate(field?.min));
  const max = $derived(parseBlockDate(field?.max));
  const error = $derived(field ? session?.store.error(field.input) : undefined);

  const describedBy = $derived(
    [
      mode.kind === "cannot-act" ? (form?.noteId ?? noteId) : undefined,
      error ? `${id}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined,
  );

  const rangeError = (next: Date) => {
    if (min && compareBlockDates(next, min, dateOnly) < 0) {
      return m.integration_blocks_interactive_date_too_early({
        date: formatBoundary(min, dateOnly),
      });
    }
    if (max && compareBlockDates(next, max, dateOnly) > 0) {
      return m.integration_blocks_interactive_date_too_late({
        date: formatBoundary(max, dateOnly),
      });
    }
    return undefined;
  };

  const change = (next: Date) => {
    if (!(field && session && writable)) return;

    const problem = rangeError(next);

    session.store.set(field.input, formatBlockDate(next, dateOnly));
    if (problem) session.store.setErrors({ [field.input]: problem });
  };

  const clear = () => {
    if (field && writable) session?.store.set(field.input, null);
  };
</script>

{#if field && mode.kind !== "static"}
  <div class="flex min-w-0 flex-col" data-type="uiDateTimePicker">
    <fieldset
      tabindex="-1"
      class={cn(BLOCK_UI_FIELD_CLASS, "m-0 border-0 p-0 focus:outline-none")}
      aria-describedby={describedBy}
      data-invalid={error ? "" : undefined}
    >
      <legend class={cn("mb-1.5 max-w-full p-0", BLOCK_UI_LABEL_CLASS)}>
        <BlockUiLabel labelRole="field" text={field.label} />
      </legend>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        {#if live.current}
          <DateTimePicker
            id={`${id}-date`}
            bind:open={calendar.open}
            {value}
            onValueChange={change}
            datePlaceholder={m.integration_blocks_interactive_date_placeholder()}
            timeLabel={m.integration_blocks_interactive_time_label()}
            minDate={min}
            disabled={!writable}
            class={cn(dateOnly && "[&_[data-date-field-input]]:hidden")}
          />
        {:else}
          <DateTimePickerStandIn
            id={`${id}-date`}
            {value}
            datePlaceholder={m.integration_blocks_interactive_date_placeholder()}
            disabled={!writable}
            class={cn(dateOnly && "[&_[data-date-field-input]]:hidden")}
            onActivate={openWhenLive(live, () => {
              calendar.open = true;
            })}
          />
        {/if}
        {#if value && !field.required && writable}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-8 px-2.5 text-[13px] text-tone-neutral hover:bg-foreground/[0.05] hover:text-foreground"
            onclick={clear}
          >
            {m.common_actions_clear()}
          </Button>
        {/if}
      </div>
      {#if error}
        <p id={`${id}-error`} class={BLOCK_UI_ERROR_CLASS}>{error}</p>
      {/if}
    </fieldset>
    <ControlFootnote
      {noteId}
      reason={mode.kind === "cannot-act" && !form ? mode.reason : undefined}
    />
  </div>
{/if}

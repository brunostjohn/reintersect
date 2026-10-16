<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { TextInputAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
  import Input from "@reintersect/ui/components/Input";
  import Textarea from "@reintersect/ui/components/Textarea";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import {
    BLOCK_UI_CONTROL_CLASS,
    BLOCK_UI_ERROR_CLASS,
    BLOCK_UI_FIELD_CLASS,
    BLOCK_UI_LABEL_CLASS,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";

  interface Props {
    attrs: unknown;
  }

  const { attrs }: Props = $props();

  const session = useIntegrationBlock();
  const form = useBlockUiForm();
  const id = $props.id();

  const noteId = `${id}-note`;

  const field = $derived(Option.getOrUndefined(decodeAttrs(TextInputAttrsSchema, attrs)));
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const writable = $derived(mode.kind === "interactive");
  const value = $derived(field ? (session?.store.text(field.input) ?? field.value ?? "") : "");
  const error = $derived(field ? session?.store.error(field.input) : undefined);
  const nearLimit = $derived(
    field?.maxLength !== undefined && value.length >= Math.floor(field.maxLength * 0.8),
  );

  const describedBy = $derived(
    [
      mode.kind === "cannot-act" ? (form?.noteId ?? noteId) : undefined,
      error ? `${id}-error` : undefined,
      nearLimit ? `${id}-count` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined,
  );

  const update = (next: string) => {
    if (field && writable) session?.store.set(field.input, next);
  };
</script>

{#if field && mode.kind !== "static"}
  <div class="flex min-w-0 flex-col" data-type="uiTextInput">
    <div class={BLOCK_UI_FIELD_CLASS}>
      <div class="flex min-w-0 items-baseline justify-between gap-2">
        <!-- biome-ignore lint/a11y/noLabelWithoutControl: BlockUiLabel renders the label text -->
        <label for={`${id}-input`} class={cn("min-w-0", BLOCK_UI_LABEL_CLASS)}>
          <BlockUiLabel labelRole="field" text={field.label} />
        </label>
        {#if nearLimit && field.maxLength !== undefined}
          <span id={`${id}-count`} class="shrink-0 text-xs tabular-nums text-tone-neutral">
            {m.integration_blocks_interactive_text_count({
              count: value.length,
              max: field.maxLength,
            })}
          </span>
        {/if}
      </div>
      {#if field.multiline}
        <Textarea
          id={`${id}-input`}
          {value}
          placeholder={field.placeholder}
          maxlength={field.maxLength}
          rows={3}
          disabled={!writable}
          aria-required={field.required ? "true" : undefined}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={describedBy}
          class={cn(BLOCK_UI_CONTROL_CLASS, "h-auto min-h-[4.5rem] resize-y py-1.5 leading-[1.45]")}
          oninput={(event) => update(event.currentTarget.value)}
        />
      {:else}
        <Input
          id={`${id}-input`}
          {value}
          placeholder={field.placeholder}
          maxlength={field.maxLength}
          disabled={!writable}
          aria-required={field.required ? "true" : undefined}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={describedBy}
          class={BLOCK_UI_CONTROL_CLASS}
          oninput={(event) => update(event.currentTarget.value)}
        />
      {/if}
      {#if error}
        <p id={`${id}-error`} class={BLOCK_UI_ERROR_CLASS}>{error}</p>
      {/if}
    </div>
    <ControlFootnote
      {noteId}
      reason={mode.kind === "cannot-act" && !form ? mode.reason : undefined}
    />
  </div>
{/if}

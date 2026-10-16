<script lang="ts">
  import type { SearchOutcome } from "#svelte/nodes/blockUi/context/index.ts";
  import { m } from "@reintersect/copy/messages";
  import { SelectAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import { decodeAttrs, optionLabel } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Option, Predicate } from "effect";
  import { SvelteMap } from "svelte/reactivity";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import { SharedDraft } from "#svelte/nodes/blockUi/interactive/sharedDraft.svelte.ts";
  import {
    BLOCK_UI_ERROR_CLASS,
    BLOCK_UI_FIELD_CLASS,
    BLOCK_UI_LABEL_CLASS,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import OptionsSelect from "./OptionsSelect.svelte";
  import SearchSelect from "./SearchSelect.svelte";

  interface Props {
    attrs: unknown;
  }

  const { attrs }: Props = $props();

  const session = useIntegrationBlock();
  const form = useBlockUiForm();
  const id = $props.id();

  const noteId = `${id}-note`;
  const searchFailed: SearchOutcome = { status: "failed" };
  const feedback = new DispatchFeedback();
  const searchedLabels = new SvelteMap<string, string>();
  const shared = new SharedDraft<string | null>(() => session?.block?.revision);

  const select = $derived(Option.getOrUndefined(decodeAttrs(SelectAttrsSchema, attrs)));
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const writable = $derived(mode.kind === "interactive");
  const error = $derived(select && form ? session?.store.error(select.input) : undefined);

  const value = $derived.by(() => {
    if (!select) return null;
    if (mode.kind === "static") return select.scope === "shared" ? (select.value ?? null) : null;
    if (form) return session?.store.option(select.input) ?? select.value ?? null;
    if (select.scope === "viewer") {
      const own = session?.viewerValue(select.input);

      return Predicate.isString(own) ? own : null;
    }
    return shared.current === undefined ? (select.value ?? null) : shared.current;
  });

  const valueLabel = $derived(
    value === null
      ? undefined
      : (optionLabel(select?.options ?? [], value) ??
          searchedLabels.get(value) ??
          (value === select?.value ? select.selectedLabel : undefined) ??
          value),
  );

  const describedBy = $derived(
    [
      mode.kind === "cannot-act" ? (form?.noteId ?? noteId) : undefined,
      error ? `${id}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined,
  );

  const commit = async (next: string) => {
    if (!(select && session && writable)) return;
    if (form) {
      session.store.set(select.input, next);
      return;
    }
    if (select.scope === "viewer") session.setViewerValue(select.input, next);
    else shared.set(next);
    if (!select.onChange) return;

    feedback.clear();
    const outcome = await session.dispatch(select.onChange.ref, { [select.input]: next });
    feedback.report(outcome);
    if (outcome.status === "failed" && select.scope === "shared") shared.clear();
  };

  const search = (query: string) =>
    session && select?.search
      ? session.search(select.search.ref, query)
      : Promise.resolve(searchFailed);
</script>

{#if select && mode.kind === "static"}
  {#if valueLabel}
    <div class={BLOCK_UI_FIELD_CLASS} data-type="uiSelect">
      <BlockUiLabel labelRole="field" text={select.label} class={BLOCK_UI_LABEL_CLASS} />
      <span class="break-words text-[13px] text-foreground/85">{valueLabel}</span>
    </div>
  {/if}
{:else if select}
  <div class="flex min-w-0 flex-col" data-type="uiSelect">
    <div class={BLOCK_UI_FIELD_CLASS}>
      <!-- biome-ignore lint/a11y/noLabelWithoutControl: BlockUiLabel renders the label text -->
      <label for={`${id}-trigger`} class={BLOCK_UI_LABEL_CLASS}>
        <BlockUiLabel labelRole="field" text={select.label} />
      </label>
      {#if select.search}
        <SearchSelect
          id={`${id}-trigger`}
          {value}
          {valueLabel}
          placeholder={select.placeholder ?? m.integration_blocks_interactive_select_placeholder()}
          disabled={!writable}
          {describedBy}
          invalid={error !== undefined}
          suggestions={select.options ?? []}
          {search}
          onChange={(option) => {
            searchedLabels.set(option.value, option.label);
            void commit(option.value);
          }}
        />
      {:else}
        <OptionsSelect
          id={`${id}-trigger`}
          options={select.options ?? []}
          {value}
          {valueLabel}
          placeholder={select.placeholder ?? m.integration_blocks_interactive_select_placeholder()}
          disabled={!writable}
          {describedBy}
          invalid={error !== undefined}
          onChange={(next) => void commit(next)}
        />
      {/if}
      {#if error}
        <p id={`${id}-error`} class={BLOCK_UI_ERROR_CLASS}>{error}</p>
      {/if}
    </div>
    <ControlFootnote
      {feedback}
      {noteId}
      reason={mode.kind === "cannot-act" && !form ? mode.reason : undefined}
    />
  </div>
{/if}

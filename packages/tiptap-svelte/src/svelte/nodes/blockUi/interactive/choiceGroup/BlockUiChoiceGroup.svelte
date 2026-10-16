<script lang="ts">
  import type { ChoiceOptionView } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { ChoiceInputs } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    ChoiceAttrsSchema,
    ChoiceGroupAttrsSchema,
  } from "@reintersect/tiptap/isomorphic/blockUi";
  import {
    choiceAppearance,
    choiceResults,
    decodeAttrs,
    pendingChoiceResults,
    selectionOf,
    toggleSelection,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import { SharedDraft } from "#svelte/nodes/blockUi/interactive/sharedDraft.svelte.ts";
  import {
    BLOCK_UI_ERROR_CLASS,
    BLOCK_UI_LABEL_CLASS,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { POLL_FOOTER_BUTTON_CLASS } from "#svelte/nodes/poll/visual.ts";
  import ChoiceChips from "./ChoiceChips.svelte";
  import ChoiceList from "./ChoiceList.svelte";
  import ChoiceSegments from "./ChoiceSegments.svelte";

  interface Props {
    attrs: unknown;
    choices: ReadonlyArray<unknown>;
  }

  const { attrs, choices }: Props = $props();

  const session = useIntegrationBlock();
  const form = useBlockUiForm();
  const id = $props.id();

  const noteId = `${id}-note`;
  const feedback = new DispatchFeedback();
  const shared = new SharedDraft<ReadonlyArray<string>>(() => session?.block?.revision);

  const group = $derived(Option.getOrUndefined(decodeAttrs(ChoiceGroupAttrsSchema, attrs)));
  const choiceAttrs = $derived(
    Array.filterMap(choices, (choice) => decodeAttrs(ChoiceAttrsSchema, choice)),
  );
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const writable = $derived(mode.kind === "interactive");
  const viewerScoped = $derived(group?.scope === "viewer" && form === undefined);
  const error = $derived(group && form ? session?.store.error(group.input) : undefined);

  const selected = $derived.by(() => {
    if (!group) return [];
    if (mode.kind === "static") return group.scope === "shared" ? (group.value ?? []) : [];
    if (form) return session?.store.choices(group.input) ?? group.value ?? [];
    if (group.scope === "viewer") return selectionOf(session?.viewerValue(group.input));
    return shared.current ?? group.value ?? [];
  });

  const resultsOptions = $derived(
    group && {
      choices: choiceAttrs,
      source: group.results,
      tallies: session?.tallies(group.input),
      anonymous: group.anonymous === true,
      multiple: group.multiple === true,
      final: session?.block?.final === true,
      viewer: session?.viewer,
      selected: viewerScoped && mode.kind !== "static" ? selected : undefined,
    },
  );
  const loaded = $derived(resultsOptions && choiceResults(resultsOptions));
  const reserved = $derived(
    loaded === undefined && resultsOptions ? pendingChoiceResults(resultsOptions) : undefined,
  );
  const results = $derived(loaded ?? reserved);
  const resultsPending = $derived(loaded === undefined && reserved !== undefined);

  const options = $derived(
    Array.map(
      choiceAttrs,
      (choice): ChoiceOptionView => ({
        value: choice.value,
        label: choice.label,
        description: choice.description,
        result: results?.byValue[choice.value],
      }),
    ),
  );

  const appearance = $derived(
    group &&
      choiceAppearance({
        preferred: group.appearance,
        labels: Array.map(choiceAttrs, (choice) => choice.label),
      }),
  );

  const describedBy = $derived(
    [
      mode.kind === "cannot-act" ? (form?.noteId ?? noteId) : undefined,
      error ? `${id}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined,
  );

  const canClear = $derived(
    writable && group?.clearable === true && group.multiple !== true && selected.length > 0,
  );

  const commit = async (next: ReadonlyArray<string>) => {
    if (!(group && session && writable)) return;
    if (form) {
      session.store.set(group.input, next);
      return;
    }
    if (group.scope === "viewer") session.setViewerValue(group.input, next);
    else shared.set(next);
    if (!group.onChange) return;

    feedback.clear();
    const outcome = await session.dispatch(group.onChange.ref, { [group.input]: next });
    feedback.report(outcome);
    if (outcome.status === "failed" && group.scope === "shared") shared.clear();
  };

  const inputs = $derived<ChoiceInputs | undefined>(
    mode.kind === "static" || !group
      ? undefined
      : {
          name: `${id}-${group.input}`,
          multiple: group.multiple === true,
          invalid: error !== undefined,
          onToggle: (value, checked) => {
            void commit(
              toggleSelection({ selected, value, checked, multiple: group.multiple === true }),
            );
          },
        },
  );
</script>

{#if group && options.length > 0}
  <div class="flex min-w-0 flex-col" data-type="uiChoiceGroup" data-appearance={appearance}>
    <fieldset
      class="m-0 min-w-0 border-0 p-0"
      disabled={inputs !== undefined && !writable}
      aria-describedby={describedBy}
    >
      <legend class={cn("mb-2 max-w-full p-0", BLOCK_UI_LABEL_CLASS)}>
        <BlockUiLabel labelRole="field" text={group.label} />
      </legend>
      {#if appearance === "segmented"}
        <ChoiceSegments {options} {selected} {inputs} {resultsPending} />
      {:else if appearance === "chips"}
        <ChoiceChips {options} {selected} {inputs} {resultsPending} />
      {:else}
        <ChoiceList {options} {selected} {inputs} {resultsPending} />
      {/if}
    </fieldset>
    {#if results?.respondents !== undefined || canClear}
      <div class="mt-1.5 flex min-h-7 items-center gap-2 text-xs text-tone-neutral">
        {#if results?.respondents !== undefined}
          <span
            class={cn("tabular-nums", resultsPending && "invisible")}
            aria-hidden={resultsPending ? "true" : undefined}
            >{m.integration_blocks_interactive_choice_respondents({
              count: results.respondents,
            })}</span
          >
        {/if}
        {#if canClear}
          <button
            type="button"
            class={cn(POLL_FOOTER_BUTTON_CLASS, "-mr-1.5 ml-auto")}
            onclick={() => void commit([])}
          >
            {m.common_actions_clear()}
          </button>
        {/if}
      </div>
    {/if}
    {#if error}
      <p id={`${id}-error`} class={cn(BLOCK_UI_ERROR_CLASS, "mt-1.5")}>{error}</p>
    {/if}
    <ControlFootnote
      {feedback}
      {noteId}
      reason={mode.kind === "cannot-act" && !form ? mode.reason : undefined}
    />
  </div>
{/if}

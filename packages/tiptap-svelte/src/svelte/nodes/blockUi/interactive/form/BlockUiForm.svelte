<script lang="ts">
  import type { FormFieldSpec } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { FlowChildren } from "#svelte/nodes/blockUi/primitives/flow.ts";
  import { FormAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import {
    ANATOMY_SPACE,
    decodeAttrs,
    fieldDefaults,
    flowEntries,
    missingFields,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Array, Option, Record } from "effect";
  import { tick } from "svelte";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { provideActionScope } from "#svelte/nodes/blockUi/frame/primary.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import { STATIC_MODE } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import { useSlotTypeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
  import { setBlockUiForm } from "./formContext";

  interface Props {
    attrs: unknown;
    fields: ReadonlyArray<FormFieldSpec>;
    flow: FlowChildren;
  }

  const { attrs, fields, flow }: Props = $props();

  const session = useIntegrationBlock();
  const slotTypeOf = useSlotTypeOf();
  const id = $props.id();

  const noteId = `${id}-note`;
  const feedback = new DispatchFeedback();
  let submitting = $state(false);

  const form = $derived(Option.getOrUndefined(decodeAttrs(FormAttrsSchema, attrs)));
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const names = $derived(Array.map(fields, (field) => field.name));
  const entries = $derived(
    Array.map(flowEntries({ children: flow.nodes, slotTypeOf }), (entry) =>
      entry.type === "uiActions" ? { ...entry, space: ANATOMY_SPACE.bodyToFormZone } : entry,
    ),
  );

  provideActionScope("form");
  setBlockUiForm({
    noteId,
    feedback,
    get submitting() {
      return submitting;
    },
  });

  const showFieldErrors = async (
    element: HTMLFormElement,
    errors: { readonly [name: string]: string },
  ) => {
    const unknown = Record.filter(errors, (_, name) => !names.includes(name));

    session?.store.setErrors(Record.filter(errors, (_, name) => names.includes(name)));
    Option.match(Array.head(Record.values(unknown)), {
      onNone: () => undefined,
      onSome: (text) => feedback.fail(text),
    });
    await tick();
    element.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus();
  };

  const submit = async (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const { currentTarget: element } = event;

    event.preventDefault();

    if (!(session?.writable && form) || submitting) return;

    const { store } = session;
    const missing = missingFields(fields, (field) => store.valueOr(field.name, field.initial));

    feedback.clear();
    if (!Record.isEmptyRecord(missing)) {
      await showFieldErrors(element, missing);
      return;
    }

    submitting = true;
    const outcome = await session.dispatch(form.action.ref, store.collect(fieldDefaults(fields)));
    submitting = false;

    if (outcome.status === "failed") {
      feedback.report(outcome);
      return;
    }
    if (outcome.fieldErrors && !Record.isEmptyRecord(outcome.fieldErrors)) {
      feedback.report(outcome);
      await showFieldErrors(element, outcome.fieldErrors);
      return;
    }

    store.reset(names);
    feedback.report(outcome);
  };
</script>

{#if form && mode.kind !== "static"}
  <form
    class="flex min-w-0 flex-col"
    novalidate
    aria-busy={submitting ? "true" : undefined}
    data-type="uiForm"
    onsubmit={submit}
  >
    <BlockUiFlow {entries} children={flow.configs} />
    <ControlFootnote
      {feedback}
      {noteId}
      reason={mode.kind === "cannot-act" ? mode.reason : undefined}
    />
  </form>
{/if}

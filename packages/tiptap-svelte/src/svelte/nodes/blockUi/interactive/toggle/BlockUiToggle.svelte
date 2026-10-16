<script lang="ts">
  import { ToggleAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
  import Switch from "@reintersect/ui/components/Switch";
  import { cn } from "@reintersect/ui/utils";
  import { Option, Predicate } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import { SharedDraft } from "#svelte/nodes/blockUi/interactive/sharedDraft.svelte.ts";
  import {
    BLOCK_UI_ERROR_CLASS,
    BLOCK_UI_HINT_CLASS,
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
  const feedback = new DispatchFeedback();
  const shared = new SharedDraft<boolean>(() => session?.block?.revision);

  const toggle = $derived(Option.getOrUndefined(decodeAttrs(ToggleAttrsSchema, attrs)));
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const writable = $derived(mode.kind === "interactive");
  const error = $derived(toggle && form ? session?.store.error(toggle.input) : undefined);

  const checked = $derived.by(() => {
    if (!toggle) return false;
    if (form) return session?.store.flag(toggle.input) ?? toggle.value ?? false;
    if (toggle.scope === "viewer") {
      const own = session?.viewerValue(toggle.input);

      return Predicate.isBoolean(own) ? own : (toggle.value ?? false);
    }
    return shared.current ?? toggle.value ?? false;
  });

  const describedBy = $derived(
    [
      toggle?.description ? `${id}-description` : undefined,
      mode.kind === "cannot-act" ? (form?.noteId ?? noteId) : undefined,
      error ? `${id}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined,
  );

  const commit = async (next: boolean) => {
    if (!(toggle && session && writable)) return;
    if (form) {
      session.store.set(toggle.input, next);
      return;
    }
    if (toggle.scope === "viewer") session.setViewerValue(toggle.input, next);
    else shared.set(next);
    if (!toggle.onChange) return;

    feedback.clear();
    const outcome = await session.dispatch(toggle.onChange.ref, { [toggle.input]: next });
    feedback.report(outcome);
    if (outcome.status === "failed" && toggle.scope === "shared") shared.clear();
  };
</script>

{#if toggle && mode.kind !== "static"}
  <div class="flex min-w-0 flex-col" data-type="uiToggle">
    <div class="flex min-w-0 items-center justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-0.5">
        <!-- biome-ignore lint/a11y/noLabelWithoutControl: BlockUiLabel renders the label text -->
        <label for={`${id}-switch`} class={BLOCK_UI_LABEL_CLASS}>
          <BlockUiLabel labelRole="field" text={toggle.label} />
        </label>
        {#if toggle.description}
          <BlockUiLabel
            labelRole="description"
            as="p"
            id={`${id}-description`}
            text={toggle.description}
            class={BLOCK_UI_HINT_CLASS}
          />
        {/if}
      </div>
      <Switch
        id={`${id}-switch`}
        {checked}
        disabled={!writable}
        aria-describedby={describedBy}
        aria-invalid={error ? "true" : undefined}
        onCheckedChange={(next) => void commit(next)}
      />
    </div>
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

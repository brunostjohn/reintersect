<script lang="ts">
  import type { ButtonPresentation } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { ButtonAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import { buttonPresentation, decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import Button from "@reintersect/ui/components/Button";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { cn, mergeProps } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import { useBlockUiSections } from "#svelte/nodes/blockUi/frame/sections.svelte.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import CopyStatus from "#svelte/nodes/blockUi/interactive/feedback/CopyStatus.svelte";
  import { useCopyFeedback } from "#svelte/nodes/blockUi/interactive/feedback/copyFeedback.ts";
  import {
    DispatchFeedback,
    useControlGroup,
  } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import ControlGlyph from "#svelte/nodes/blockUi/interactive/icon/ControlGlyph.svelte";
  import {
    BLOCK_UI_BUTTON_VARIANT,
    blockUiButtonClass,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import { isButtonVisible } from "./visibility.ts";

  interface Props {
    attrs: unknown;
    presentation?: ButtonPresentation;
    class?: string;
  }

  const { attrs, presentation, class: className }: Props = $props();

  const session = useIntegrationBlock();
  const group = useControlGroup();
  const form = useBlockUiForm();
  const sections = useBlockUiSections();
  const live = useBlockUiLive();
  const id = $props.id();

  const feedback = group?.feedback ?? new DispatchFeedback();
  const noteId = group?.noteId ?? `${id}-note`;
  const confirming = new MountWhileOpen();
  let busy = $state(false);

  const button = $derived(Option.getOrUndefined(decodeAttrs(ButtonAttrsSchema, attrs)));
  const look = $derived(
    presentation ?? (button && buttonPresentation({ attrs: button, context: "row" })),
  );
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const kind = $derived(button?.buttonType);
  const visible = $derived(
    button !== undefined &&
      isButtonVisible({ buttonType: button.buttonType, mode, inForm: form !== undefined }),
  );
  const blocked = $derived((kind === "action" || kind === "submit") && mode.kind === "cannot-act");
  const working = $derived(busy || (kind === "submit" && form?.submitting === true));
  const sectionHandle = $derived(button?.buttonType === "toggle" ? button.section : undefined);
  const expanded = $derived(sectionHandle ? sections?.isOpen(sectionHandle) : undefined);
  const describedBy = $derived(blocked ? (form?.noteId ?? noteId) : undefined);

  const copied = useCopyFeedback(() => button?.label ?? "");

  const dispatch = async () => {
    if (!(session && button?.buttonType === "action")) return;

    busy = true;
    feedback.clear();
    const outcome = await session.dispatch(button.action.ref);
    busy = false;
    feedback.report(outcome);
  };

  const activate = async (event: MouseEvent) => {
    if (blocked || working) {
      event.preventDefault();
      return;
    }
    if (button?.buttonType === "copy") {
      await copied.run(() => copyTextToClipboard(button.copy)).catch(() => undefined);
      return;
    }
    if (button?.buttonType === "toggle") {
      sections?.toggle(button.section);
      return;
    }
    if (button?.buttonType !== "action") return;
    if (button.confirm) {
      confirming.open = true;
      return;
    }
    await dispatch();
  };
</script>

{#snippet content()}
  <ControlGlyph
    busy={working}
    copy={kind === "copy" ? copied.status : "idle"}
    icon={button?.icon}
  />
  {#if button?.iconOnly}
    <span class="sr-only">{button.label}</span>
  {:else if button}
    <BlockUiLabel labelRole="action" text={button.label} class="min-w-0" />
  {/if}
  {#if kind === "link"}
    <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
  {/if}
  {#if kind === "toggle" && !button?.iconOnly}
    <ChevronDown
      class={cn(
        "transition-transform duration-200 motion-reduce:transition-none",
        expanded && "rotate-180",
      )}
      aria-hidden="true"
    />
  {/if}
{/snippet}

{#snippet control(triggerProps: Record<string, unknown>)}
  {#if look}
    <Button
      {...mergeProps(triggerProps, {
        onclick: activate,
      })}
      type={kind === "submit" ? "submit" : "button"}
      href={button?.buttonType === "link" ? button.href : undefined}
      target={kind === "link" ? "_blank" : undefined}
      rel={kind === "link" ? "noopener noreferrer" : undefined}
      variant={BLOCK_UI_BUTTON_VARIANT[look.role]}
      class={cn(
        blockUiButtonClass({
          role: look.role,
          size: look.size,
          iconOnly: button?.iconOnly === true,
        }),
        className,
      )}
      aria-disabled={blocked ? "true" : undefined}
      aria-busy={working ? "true" : undefined}
      aria-describedby={describedBy}
      aria-expanded={expanded}
      aria-controls={sectionHandle && sections?.has(sectionHandle)
        ? sections.regionId(sectionHandle)
        : undefined}
      data-type="uiButton"
      data-role={look.role}
    >
      {@render content()}
    </Button>
  {/if}
{/snippet}

{#if button && visible}
  <span class="inline-flex min-w-0 max-w-full flex-col items-start">
    {#if button.iconOnly && mode.kind !== "static" && live.current}
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            {@render control(props)}
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom">{button.label}</Tooltip.Content>
      </Tooltip.Root>
    {:else}
      {@render control({ title: button.iconOnly ? button.label : undefined })}
    {/if}
    {#if kind === "copy"}
      <CopyStatus status={copied.status} />
    {/if}
    {#if !group && kind === "action"}
      <ControlFootnote
        {feedback}
        {noteId}
        reason={blocked && mode.kind === "cannot-act" ? mode.reason : undefined}
      />
    {/if}
  </span>
  {#if button.buttonType === "action" && button.confirm && confirming.mounted}
    <ConfirmDialog
      spec={button.confirm}
      label={button.label}
      destructive={button.intent === "destructive"}
      bind:open={confirming.open}
      onSettled={confirming.settled}
      onConfirm={dispatch}
    />
  {/if}
{/if}

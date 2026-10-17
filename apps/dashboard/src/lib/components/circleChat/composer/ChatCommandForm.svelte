<script lang="ts">
  import type { CommandOptionEntry, IntegrationCommandOption } from "@reintersect/tiptap-svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import type { AppCommandForm } from "./appCommandForm.svelte";
  import type { CommandCaret } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { CommandOptionPicker, IntegrationAppMark } from "@reintersect/tiptap-svelte";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { tick } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade, fly } from "svelte/transition";
  import { commandLabel } from "$lib/components/circleChat/apps/invocations/appInvocationText";
  import { isTypedOption } from "./appCommandForm.svelte";
  import ChatCommandSlot from "./ChatCommandSlot.svelte";

  interface Props {
    form: AppCommandForm;
    onRun: () => void;
    onCancel: () => void;
  }

  const { form, onRun, onCancel }: Props = $props();

  const formId = $props.id();
  const listId = `${formId}-values`;
  const aboutId = `${formId}-about`;
  const slots: ReturnType<typeof ChatCommandSlot>[] = $state([]);

  let chip = $state<HTMLElement>();
  let picker = $state<ReturnType<typeof CommandOptionPicker>>();
  let focusedIndex = $state<number | null>(null);

  const command = $derived(commandLabel(form.pick.command.name));
  const app = $derived({
    name: form.pick.app.name,
    iconUrl: form.pick.app.iconUrl,
    iconSrcset: form.pick.app.iconSrcset,
  });
  const active = $derived(focusedIndex === null ? undefined : form.visible[focusedIndex]);
  const activeText = $derived(active === undefined ? "" : form.textOf(active.name));
  const activeLabel = $derived(active === undefined ? undefined : form.acceptedLabel(active.name));
  const listed = $derived(focusedIndex !== null && (picker?.hasRows() ?? false));
  const motion = $derived(prefersReducedMotion.current ? 0 : 1);

  const flagged = (option: IntegrationCommandOption) =>
    form.rejection?.option === option.name ||
    (form.problem?.option === option.name && form.textOf(option.name).trim() !== "");

  const ariaOf = (option: IntegrationCommandOption, index: number): HTMLInputAttributes => {
    const current = index === focusedIndex;

    return {
      role: "combobox",
      "aria-autocomplete": isTypedOption(option) ? "none" : "list",
      "aria-expanded": current && listed,
      "aria-controls": current && listed ? listId : undefined,
      "aria-activedescendant": current ? picker?.activeOptionId() : undefined,
      "aria-describedby": current ? aboutId : undefined,
    };
  };

  const focusSlot = (index: number, caret: CommandCaret = "end") => {
    const slot = slots[index];

    if (slot) slot.focus(caret);
    else chip?.focus();
  };

  const problemIndex = () => form.visible.findIndex(({ name }) => name === form.problem?.option);

  const slotIndexOf = (target: EventTarget | null) =>
    target instanceof HTMLElement && target.dataset.commandSlot !== undefined
      ? Number(target.dataset.commandSlot)
      : undefined;

  const caretOf = (target: EventTarget | null) => {
    if (!(target instanceof HTMLInputElement)) return { start: true, end: true };

    const { selectionStart, selectionEnd, value } = target;

    return {
      start: selectionStart === 0 && selectionEnd === 0,
      end: selectionStart === value.length && selectionEnd === value.length,
    };
  };

  const submit = (index: number) => {
    if (form.problem === undefined) onRun();
    else focusSlot(index + 1 < form.visible.length ? index + 1 : problemIndex());
  };

  const back = async (index: number) => {
    const option = form.visible[index];

    if (option === undefined || (option.required && index === 0)) {
      onCancel();
      return;
    }

    if (!option.required) form.remove(option.name);

    await tick();
    focusSlot(index - 1);
  };

  const keyAction = (event: KeyboardEvent, index: number) => {
    const { start, end } = caretOf(event.target);
    const option = form.visible[index];
    const empty = option === undefined || form.textOf(option.name) === "";

    if (event.key === "Enter" && !event.shiftKey) return () => submit(index);
    if (event.key === "Escape") return onCancel;
    if (event.key === "Backspace" && empty && start) return () => void back(index);
    if (event.key === "ArrowLeft" && start && index >= 0) return () => focusSlot(index - 1);
    if (event.key === "ArrowRight" && end && index + 1 < form.visible.length) {
      return () => focusSlot(index + 1, "start");
    }

    return undefined;
  };

  const keydown = (event: KeyboardEvent) => {
    const index = slotIndexOf(event.target);

    if (index === undefined || event.defaultPrevented || event.isComposing) return;
    if (picker?.onKeyDown(event)) return;

    const action = keyAction(event, index);

    if (action === undefined) return;

    event.preventDefault();
    action();
  };

  const track = (element: HTMLElement) => {
    const listeners = [
      on(element, "keydown", keydown),
      on(element, "focusin", (event) => {
        focusedIndex = slotIndexOf(event.target) ?? focusedIndex;
      }),
      on(element, "focusout", (event) => {
        const next = event.relatedTarget;

        if (!(next instanceof Node && element.contains(next))) focusedIndex = null;
      }),
    ];

    return () => {
      for (const off of listeners) off();
    };
  };

  const keepFocus = (element: HTMLElement) =>
    on(element, "mousedown", (event) => event.preventDefault());

  const accept = (entry: CommandOptionEntry) => {
    if (active === undefined || focusedIndex === null) return;

    const next = focusedIndex + 1;

    form.accept(active.name, { label: entry.label, value: entry.value });
    if (next < form.visible.length) focusSlot(next);
  };

  const add = async (option: IntegrationCommandOption) => {
    form.add(option.name);
    await tick();
    focusSlot(form.visible.findIndex(({ name }) => name === option.name));
  };

  export const focus = () => {
    const problem = problemIndex();

    focusSlot(problem === -1 ? 0 : problem);
  };
</script>

<div class="min-w-0" {@attach track}>
  {#if focusedIndex !== null}
    <div
      class={cn(COMPACT_MENU_CONTENT_CLASS, "absolute bottom-[calc(100%+0.5rem+1px)] -left-px flex max-h-[min(24rem,45dvh)] w-[calc(100%+2px)] flex-col overflow-hidden p-0")}
      data-command-panel=""
      data-vaul-no-drag
      {@attach keepFocus}
      in:fly={{ y: 6, duration: 160 * motion, easing: cubicOut }}
      out:fade={{ duration: 100 * motion }}
    >
      {#key active?.name}
        <CommandOptionPicker
          bind:this={picker}
          app={form.pick.app}
          command={form.pick.command}
          option={active}
          query={activeText}
          selected={activeLabel}
          more={form.hidden}
          {listId}
          {aboutId}
          onPick={accept}
          onAdd={(option) => void add(option)}
        />
      {/key}
    </div>
  {/if}

  <fieldset
    aria-label={m.app_commands_form_label({ command, app: app.name })}
    class="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 px-2 pt-2 pb-1.5"
    data-command-form={form.pick.command.name}
  >
    <span
      bind:this={chip}
      tabindex="-1"
      data-command-slot="-1"
      class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-muted-foreground/[0.07] px-2 text-xs font-medium leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-8"
    >
      <span aria-hidden="true" class="text-muted-foreground">/</span>
      <IntegrationAppMark {app} size="chip" />
      <span class="text-foreground">{form.pick.command.name}</span>
    </span>

    {#each form.visible as option, index (option.name)}
      <ChatCommandSlot
        bind:this={slots[index]}
        {form}
        {option}
        {index}
        flagged={flagged(option)}
        aria={ariaOf(option, index)}
      />
    {/each}
  </fieldset>

  {#if form.rejection}
    <p role="alert" class="px-2.5 pb-1 text-xs leading-4 text-destructive">
      {form.rejection.message}
    </p>
  {/if}
</div>

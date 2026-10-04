<script lang="ts">
  import type { PollEditorProps } from "./types";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Clock from "@lucide/svelte/icons/clock";
  import GripVertical from "@lucide/svelte/icons/grip-vertical";
  import Plus from "@lucide/svelte/icons/plus";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import Checkbox from "@reintersect/ui/components/Checkbox";
  import DateTimePicker from "@reintersect/ui/components/DateTimePicker";
  import { cn } from "@reintersect/ui/utils";
  import { tick } from "svelte";
  import { animateReorder, createOptionDrag } from "./optionReorder";
  import { moveItem } from "./reorderMath";
  import { reveal } from "./reveal";
  import {
    POLL_FOOTER_BUTTON_CLASS,
    POLL_FRAME_CLASS,
    POLL_ICON_BUTTON_CLASS,
    POLL_ROW_CLASS,
    POLL_RULE_CLASS,
  } from "./visual";

  const {
    attrs,
    onChange,
    onExit,
    onUndo,
    autoFocus = false,
    published = false,
  }: PollEditorProps = $props();

  let root = $state<HTMLFieldSetElement>();
  let list = $state<HTMLDivElement>();
  let touched = $state(false);
  // svelte-ignore state_referenced_locally
  let settingsOpen = $state(attrs.closesAt !== null);
  const duplicate = $derived(
    new Set(attrs.options.map((option) => option.label.trim().toLowerCase())).size !==
      attrs.options.length,
  );
  const optionsInvalid = $derived(
    attrs.options.length < 2 || attrs.options.some((option) => !option.label.trim()) || duplicate,
  );

  const focusField = async (id: string, atEnd = false) => {
    await tick();
    const input = root?.querySelector<HTMLInputElement>(`[data-poll-field="${id}"]`);
    input?.focus();
    if (atEnd) input?.setSelectionRange(input.value.length, input.value.length);
  };

  const addOption = () => {
    if (attrs.options.length >= 20) return;
    const id = createId();
    onChange({ options: [...attrs.options, { id, label: "" }] });
    void focusField(id);
  };

  const reorderOptions = (from: number, to: number) =>
    onChange({ options: moveItem({ items: attrs.options, from, to }) });

  const startDrag = createOptionDrag({ list: () => list, onMove: reorderOptions });

  const moveOption = (index: number, direction: number) => {
    const target = index + direction;
    const option = attrs.options[index];
    if (!option || target < 0 || target >= attrs.options.length) return;
    void animateReorder({ list, reorder: () => reorderOptions(index, target) }).then(() =>
      focusField(option.id),
    );
  };

  const removeOption = (id: string) => {
    const index = attrs.options.findIndex((option) => option.id === id);
    const options = attrs.options.filter((option) => option.id !== id);
    onChange({ options });
    void focusField(options[Math.min(index, options.length - 1)]?.id ?? "question");
  };

  const removeEmptyOption = (index: number) => {
    const previous = index === 0 ? "question" : attrs.options[index - 1].id;
    onChange({ options: attrs.options.filter((_, position) => position !== index) });
    void focusField(previous, true);
  };

  const claim = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const nudgeOption = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= attrs.options.length) return;
    const { id } = attrs.options[index];
    reorderOptions(index, target);
    void focusField(id);
  };

  const optionShortcut = (event: KeyboardEvent, index: number) => {
    if (index < 0) return false;
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      claim(event);
      nudgeOption(index, event.key === "ArrowUp" ? -1 : 1);
      return true;
    }
    if (event.key !== "Backspace" || attrs.options[index].label !== "") return false;
    if (attrs.options.length <= 2) return false;
    claim(event);
    removeEmptyOption(index);
    return true;
  };

  const advanceFrom = (field: string, index: number) => {
    if (field === "question") {
      void focusField(attrs.options[0]?.id ?? "question");
      return;
    }
    const next = attrs.options[index + 1];
    if (next) void focusField(next.id);
    else if (attrs.options[index]?.label.trim()) addOption();
  };

  const keydown = (event: KeyboardEvent) => {
    if (event.isComposing) {
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") {
      claim(event);
      onExit?.();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && onUndo) {
      claim(event);
      onUndo(event.shiftKey);
      return;
    }
    const field =
      event.target instanceof HTMLInputElement && event.target.type === "text"
        ? event.target.dataset.pollField
        : undefined;
    const index = attrs.options.findIndex((option) => option.id === field);
    if (optionShortcut(event, index) || event.key !== "Enter") return;
    event.stopPropagation();
    if (field === undefined) return;
    event.preventDefault();
    advanceFrom(field, index);
  };

  const listenToKeys = (element: HTMLFieldSetElement) => {
    element.addEventListener("keydown", keydown);
    return () => element.removeEventListener("keydown", keydown);
  };

  const focusOnMount = (element: HTMLInputElement) => {
    if (autoFocus) element.focus();
  };
</script>

<fieldset
  bind:this={root}
  data-type="poll"
  data-anchor-skip
  data-poll-id={attrs.id}
  data-poll={JSON.stringify(attrs)}
  class={POLL_FRAME_CLASS}
  aria-label={m.editor_poll_title()}
  {@attach listenToKeys}
  onfocusout={(event) => {
    const next = event.relatedTarget;
    if (!(next instanceof Element) || root?.contains(next) || next.closest("[data-date-time-picker]")) {
      return;
    }
    touched = true;
  }}
>
  <div class="px-4 pb-3 pt-3">
    <label class="sr-only" for={`${attrs.id}-question`}>{m.editor_poll_question()}</label>
    <input
      id={`${attrs.id}-question`}
      data-poll-field="question"
      type="text"
      maxlength={300}
      value={attrs.question}
      placeholder={m.editor_poll_question_placeholder()}
      aria-invalid={touched && !attrs.question.trim()}
      class="-mx-1.5 block w-[calc(100%+0.75rem)] rounded-md border-0 bg-transparent px-1.5 py-0.5 text-[15px] font-medium leading-[1.3] text-foreground transition-colors placeholder:text-muted-foreground/80 hover:bg-foreground/[0.04] focus:bg-foreground/[0.05] focus:outline-none"
      oninput={(event) => onChange({ question: event.currentTarget.value })}
      {@attach focusOnMount}
    >
    {#if touched && !attrs.question.trim()}
      <p class="m-0 mt-1 text-[13px] text-destructive">{m.editor_poll_required_question()}</p>
    {:else if !published}
      <p class="m-0 mt-1 text-[13px] text-muted-foreground">{m.editor_poll_preview()}</p>
    {/if}
  </div>
  <div bind:this={list} class="space-y-1.5 px-4">
    {#each attrs.options as option, index (option.id)}
      <div
        data-poll-row={option.id}
        class={cn(
          POLL_ROW_CLASS,
          "group py-1 pl-1 pr-1 transition-colors focus-within:bg-foreground/[0.06] focus-within:ring-1 focus-within:ring-inset focus-within:ring-foreground/20",
        )}
      >
        <button
          type="button"
          tabindex="-1"
          draggable="false"
          class="-mr-1.5 inline-flex h-8 w-6 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-md text-muted-foreground transition-[color,background-color] hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing group-data-[dragging]:text-foreground [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-8"
          aria-label={m.editor_poll_reorder({ number: index + 1 })}
          onpointerdown={(event) => startDrag(event, index)}
        >
          <GripVertical class="size-3.5" aria-hidden="true" />
        </button>
        <span
          class={cn(
            "size-4 shrink-0 border border-foreground/30",
            attrs.allowMultiple ? "rounded-[4px]" : "rounded-full",
          )}
          aria-hidden="true"
        ></span>
        <label class="sr-only" for={option.id}>{m.editor_poll_option({ number: index + 1 })}</label>
        <input
          id={option.id}
          data-poll-field={option.id}
          type="text"
          maxlength={200}
          value={option.label}
          placeholder={m.editor_poll_option({ number: index + 1 })}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          class="min-w-0 flex-1 self-stretch border-0 bg-transparent p-0 text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
          oninput={(event) => onChange({ options: attrs.options.map((value) => value.id === option.id ? { ...value, label: event.currentTarget.value } : value) })}
        >
        <span
          class="flex shrink-0 items-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
        >
          <button
            type="button"
            tabindex="-1"
            class={POLL_ICON_BUTTON_CLASS}
            disabled={index === 0}
            aria-label={m.editor_poll_move_up({ number: index + 1 })}
            onclick={() => moveOption(index, -1)}
          >
            <ArrowUp class="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabindex="-1"
            class={POLL_ICON_BUTTON_CLASS}
            disabled={index === attrs.options.length - 1}
            aria-label={m.editor_poll_move_down({ number: index + 1 })}
            onclick={() => moveOption(index, 1)}
          >
            <ArrowDown class="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabindex="-1"
            class={POLL_ICON_BUTTON_CLASS}
            disabled={attrs.options.length <= 2}
            aria-label={m.editor_poll_remove_option({ number: index + 1 })}
            onclick={() => removeOption(option.id)}
          >
            <X class="size-3.5" aria-hidden="true" />
          </button>
        </span>
      </div>
    {/each}
    <button
      type="button"
      class={cn(
        POLL_ROW_CLASS,
        "w-full bg-transparent text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
      )}
      disabled={attrs.options.length >= 20}
      onclick={addOption}
    >
      <Plus class="size-4 shrink-0" aria-hidden="true" />{m.editor_poll_add_option()}
    </button>
  </div>
  {#if touched && optionsInvalid}
    <p class="m-0 mt-1.5 px-4 text-[13px] text-destructive">{m.editor_poll_required_options()}</p>
  {/if}
  <div
    class={cn(
      "mt-3 flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-t py-1 pl-4 pr-2.5",
      POLL_RULE_CLASS,
    )}
  >
    <div class="flex min-h-8 items-center gap-2 [@media(pointer:coarse)]:min-h-10">
      <Checkbox
        id={`${attrs.id}-multiple`}
        checked={attrs.allowMultiple}
        onCheckedChange={(checked) => onChange({ allowMultiple: checked })}
      />
      <label for={`${attrs.id}-multiple`} class="cursor-pointer text-[13px] text-foreground/85"
        >{m.editor_poll_multiple()}</label
      >
    </div>
    {#if !published}
      <button
        type="button"
        class={cn(POLL_FOOTER_BUTTON_CLASS, "ml-auto")}
        aria-expanded={settingsOpen}
        aria-controls={`${attrs.id}-settings`}
        onclick={() => (settingsOpen = !settingsOpen)}
      >
        <Clock class="size-3.5" aria-hidden="true" />
        {m.editor_poll_settings()}
        <ChevronDown
          class={cn(
            "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
            settingsOpen && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
    {/if}
  </div>
  {#if !published && settingsOpen}
    <div
      id={`${attrs.id}-settings`}
      transition:reveal
      class={cn(
        "grid gap-1.5 border-t px-4 py-3",
        POLL_RULE_CLASS,
      )}
    >
      <label for={`${attrs.id}-deadline`} class="text-xs font-medium text-foreground/85"
        >{m.editor_poll_deadline()}</label
      >
      <div class="flex flex-wrap items-center gap-2">
        <DateTimePicker
          id={`${attrs.id}-deadline`}
          value={attrs.closesAt === null ? null : new Date(attrs.closesAt)}
          minDate={new Date()}
          datePlaceholder={m.editor_poll_deadline_pick()}
          timeLabel={m.editor_poll_deadline_time()}
          onValueChange={(date) => onChange({ closesAt: date.getTime() })}
        />
        {#if attrs.closesAt !== null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-8 px-2.5 text-[13px] text-muted-foreground hover:bg-foreground/[0.05]"
            onclick={() => onChange({ closesAt: null })}
          >
            {m.common_actions_clear()}
          </Button>
        {/if}
      </div>
      <p id={`${attrs.id}-deadline-hint`} class="m-0 text-xs text-muted-foreground">
        {m.editor_poll_deadline_hint({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
      </p>
    </div>
  {/if}
</fieldset>

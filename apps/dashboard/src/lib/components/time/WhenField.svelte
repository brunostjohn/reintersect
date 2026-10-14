<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { WhenPick } from "./types";
  import CornerDownLeft from "@lucide/svelte/icons/corner-down-left";
  import { m } from "@reintersect/copy/messages";
  import { cn, IsPhone } from "@reintersect/ui";
  import { Duration } from "effect";
  import { untrack } from "svelte";
  import { formatWhen, parseWhen } from "./whenTime";

  interface Props {
    max: Duration.DurationInput;
    label: string;
    placeholder: string;
    tooFar: string;
    now?: () => number;
    initialText?: string;
    class?: string;
    pick: Snippet<[WhenPick]>;
    children?: Snippet;
  }

  const {
    max,
    label,
    placeholder,
    tooFar,
    now = Date.now,
    initialText = "",
    class: className,
    pick,
    children,
  }: Props = $props();

  const statusId = $props.id();
  const isPhone = new IsPhone();

  const OPTION_SELECTOR = '[role="menuitem"]:not([data-disabled]), button:not(:disabled)';
  const PASS_THROUGH_KEYS: ReadonlySet<string> = new Set(["Escape", "Tab"]);

  let text = $state(untrack(() => initialText));
  let nowMs = $state(untrack(() => now()));
  let root = $state<HTMLFieldSetElement | null>(null);
  let input = $state<HTMLInputElement | null>(null);
  let pickRow = $state<HTMLDivElement | null>(null);

  const parsed = $derived(parseWhen(text, { now: nowMs, maxMs: Duration.toMillis(max) }));
  const preview = $derived(parsed.status === "ready" ? formatWhen(parsed.untilMs, nowMs) : "");
  const refused = $derived(
    parsed.status === "past" || parsed.status === "tooFar" || parsed.status === "unparsed",
  );

  const options = () => Array.from(root?.querySelectorAll<HTMLElement>(OPTION_SELECTOR) ?? []);

  const inputFocused = () => input !== null && input.ownerDocument.activeElement === input;

  const focusInput = () => input?.focus({ preventScroll: true });

  const autofocus: Attachment<HTMLInputElement> = (node) => {
    if (untrack(() => isPhone.current)) return;

    const frame = requestAnimationFrame(() => node.focus({ preventScroll: true }));

    return () => cancelAnimationFrame(frame);
  };

  const isTypedCharacter = (event: KeyboardEvent) =>
    event.key.length === 1 &&
    event.key !== " " &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey;

  const onInputKeydown = (event: KeyboardEvent) => {
    if (PASS_THROUGH_KEYS.has(event.key) && !event.isComposing) return;

    event.stopPropagation();

    if (event.key === "ArrowDown") {
      event.preventDefault();
      options()[0]?.focus();
    }

    if (event.key !== "Enter" || event.isComposing) return;

    event.preventDefault();

    if (parsed.status === "ready") pickRow?.querySelector<HTMLElement>(OPTION_SELECTOR)?.click();
  };

  const onOptionKeydown = (event: KeyboardEvent) => {
    if (event.target === input) return;

    if (event.key === "ArrowUp" && event.target === options()[0]) {
      event.preventDefault();
      event.stopPropagation();
      focusInput();
      return;
    }

    if (!isTypedCharacter(event)) return;

    event.stopPropagation();
    focusInput();
  };

  const holdFocusOnMove = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && inputFocused()) event.preventDefault();
  };

  const holdFocusOnLeave = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.target !== root && inputFocused()) {
      event.stopPropagation();
    }
  };

  const focusOnEnter = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || isPhone.current) return;
    if (root?.contains(root.ownerDocument.activeElement)) return;

    focusInput();
  };
</script>

{#snippet pickContent()}
  <span class="min-w-0 flex-1 truncate font-medium tabular-nums">{preview}</span>
  <CornerDownLeft class="ml-3 text-muted-foreground max-md:hidden" aria-hidden="true" />
{/snippet}

{#snippet note(message: string)}
  <p
    class="flex min-h-8 items-center px-2 text-xs leading-5 text-muted-foreground max-md:min-h-10 max-md:px-3 max-md:text-base"
  >
    {message}
  </p>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<fieldset
  bind:this={root}
  aria-label={label}
  class={cn(
    "m-0 flex w-56 min-w-0 max-w-full flex-col border-0 p-0 max-md:w-full max-md:min-w-56 [&_[role=menuitem]:hover]:bg-muted/50",
    className
  )}
  data-when-field=""
  onkeydown={onOptionKeydown}
  onpointermovecapture={holdFocusOnMove}
  onpointerleavecapture={holdFocusOnLeave}
  onpointerenter={focusOnEnter}
>
  <input
    bind:this={input}
    bind:value={text}
    {@attach autofocus}
    type="text"
    oninput={() => (nowMs = now())}
    onkeydown={onInputKeydown}
    aria-label={label}
    aria-describedby={statusId}
    aria-invalid={refused || undefined}
    {placeholder}
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    enterkeyhint="done"
    class="mb-1 h-8 w-full rounded-lg border border-card-foreground/10 bg-transparent px-2 text-xs text-primary outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring/60 max-md:h-11 max-md:px-3 max-md:text-base"
  >

  <div id={statusId} bind:this={pickRow} aria-live="polite">
    {#if parsed.status === "ready"}
      {@render pick({ untilMs: parsed.untilMs, content: pickContent })}
    {:else if parsed.status === "past"}
      {@render note(m.common_time_past())}
    {:else if parsed.status === "tooFar"}
      {@render note(tooFar)}
    {:else if parsed.status === "unparsed"}
      {@render note(m.common_time_unparsed())}
    {/if}
  </div>

  {@render children?.()}
</fieldset>

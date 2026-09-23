<script lang="ts">
  import type { Component } from "svelte";
  import type { ArrowDirection } from "./terminalKeys";
  import type { TerminalKeyTarget } from "./types.ts";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { cn } from "@reintersect/ui";
  import { arrowSequence, ESCAPE_SEQUENCE, INTERRUPT_SEQUENCE, TAB_SEQUENCE } from "./terminalKeys";

  interface Props {
    terminal: TerminalKeyTarget;
    disabled?: boolean;
  }

  interface ArrowKey {
    readonly direction: ArrowDirection;
    readonly label: string;
    readonly icon: Component;
  }

  interface KeyOptions {
    readonly onpress: () => void;
    readonly label?: string;
    readonly ariaLabel?: string;
    readonly pressed?: boolean;
    readonly icon?: Component;
  }

  const { terminal, disabled = false }: Props = $props();

  const arrows: ReadonlyArray<ArrowKey> = [
    { direction: "left", label: "Left arrow", icon: ArrowLeft },
    { direction: "up", label: "Up arrow", icon: ArrowUp },
    { direction: "down", label: "Down arrow", icon: ArrowDown },
    { direction: "right", label: "Right arrow", icon: ArrowRight },
  ];

  const keyClass =
    "inline-flex h-9 min-w-9 shrink-0 touch-manipulation items-center justify-center rounded-md bg-muted/50 px-2 font-mono text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted disabled:opacity-50";

  const pressedKeyClass = cn(keyClass, "aria-pressed:bg-foreground aria-pressed:text-background");

  const keepTerminalFocus = (event: PointerEvent) => event.preventDefault();
</script>

{#snippet key({ onpress, label, ariaLabel, pressed, icon: Icon }: KeyOptions)}
  <button
    aria-label={ariaLabel}
    aria-pressed={pressed}
    class={pressed === undefined ? keyClass : pressedKeyClass}
    {disabled}
    onclick={onpress}
    onpointerdown={keepTerminalFocus}
    type="button"
  >
    {#if Icon}
      <Icon aria-hidden="true" class="size-4" />
    {:else}
      {label}
    {/if}
  </button>
{/snippet}

<div
  aria-label="Terminal keys"
  class="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-t border-border/70 bg-background px-2"
  role="toolbar"
>
  {@render key({
    label: "Esc",
    ariaLabel: "Escape",
    onpress: () => terminal.input(ESCAPE_SEQUENCE),
  })}
  {@render key({ label: "Tab", onpress: () => terminal.input(TAB_SEQUENCE) })}
  {@render key({
    label: "Ctrl",
    pressed: terminal.stickyCtrl,
    onpress: () => terminal.toggleStickyCtrl(),
  })}

  {#each arrows as arrow (arrow.direction)}
    {@render key({
      ariaLabel: arrow.label,
      icon: arrow.icon,
      onpress: () =>
        terminal.input(arrowSequence(arrow.direction, terminal.applicationCursorKeys)),
    })}
  {/each}

  {@render key({
    label: "^C",
    ariaLabel: "Control C",
    onpress: () => terminal.input(INTERRUPT_SEQUENCE),
  })}
  {@render key({ label: "Paste", onpress: () => terminal.paste() })}
</div>

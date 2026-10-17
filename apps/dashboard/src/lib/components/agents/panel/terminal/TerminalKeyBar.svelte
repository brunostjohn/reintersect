<script lang="ts">
  import type { Component } from "svelte";
  import type { ArrowDirection } from "./terminalKeys";
  import type { TerminalKeyTarget } from "./types.ts";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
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
    { direction: "left", label: m.agents_terminal_key_left_arrow(), icon: ArrowLeft },
    { direction: "up", label: m.agents_terminal_key_up_arrow(), icon: ArrowUp },
    { direction: "down", label: m.agents_terminal_key_down_arrow(), icon: ArrowDown },
    { direction: "right", label: m.agents_terminal_key_right_arrow(), icon: ArrowRight },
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
  aria-label={m.agents_terminal_keys_label()}
  class="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-t border-border/70 bg-background px-2"
  role="toolbar"
>
  {@render key({
    label: m.agents_terminal_key_esc(),
    ariaLabel: m.agents_terminal_key_escape(),
    onpress: () => terminal.input(ESCAPE_SEQUENCE),
  })}
  {@render key({ label: m.agents_terminal_key_tab(), onpress: () => terminal.input(TAB_SEQUENCE) })}
  {@render key({
    label: m.agents_terminal_key_ctrl(),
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
    // i18n-ignore: terminal control-character glyph
    label: "^C",
    ariaLabel: m.agents_terminal_key_control_c(),
    onpress: () => terminal.input(INTERRUPT_SEQUENCE),
  })}
  {@render key({ label: m.agents_terminal_key_paste(), onpress: () => terminal.paste() })}
</div>

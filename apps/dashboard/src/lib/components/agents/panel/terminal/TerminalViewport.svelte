<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { cn } from "@reintersect/ui/utils";
  import "@xterm/xterm/css/xterm.css";

  interface Props {
    label: string;
    attachment: Attachment<HTMLElement>;
    fixed?: boolean;
  }

  const { label, attachment, fixed = false }: Props = $props();
</script>

<div
  aria-label={label}
  class={cn("terminal-viewport relative min-h-0 flex-1 px-2 pt-2", fixed && "overflow-auto pb-2")}
  role="application"
>
  <div {@attach attachment} class={fixed ? "h-max w-max" : "h-full w-full"}></div>
</div>

<style>
  /* biome-ignore-all lint/complexity/noImportantStyles: xterm writes these values inline from its theme and its bundled stylesheet */
  .terminal-viewport :global(.xterm) {
    height: 100%;
  }

  .terminal-viewport :global(.xterm .xterm-viewport) {
    background-color: transparent;
  }

  .terminal-viewport :global(.xterm .xterm-scrollable-element) {
    background-color: transparent !important;
  }

  .terminal-viewport :global(.xterm .xterm-scrollable-element > .scrollbar.vertical) {
    width: 10px !important;
  }

  .terminal-viewport :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider) {
    box-sizing: border-box !important;
    width: 10px !important;
    border: 2px solid transparent !important;
    border-radius: 9999px !important;
    background-color: hsl(var(--muted-foreground) / 0.3) !important;
    background-clip: padding-box !important;
  }

  .terminal-viewport
    :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider:hover) {
    background-color: hsl(var(--muted-foreground) / 0.5) !important;
  }

  .terminal-viewport
    :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider.active) {
    background-color: hsl(var(--muted-foreground) / 0.6) !important;
  }
</style>

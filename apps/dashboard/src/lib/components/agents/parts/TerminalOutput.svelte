<script lang="ts">
  import type { TerminalOutputChunk } from "./terminalWriter";
  import { m } from "@reintersect/copy/messages";
  import { mode } from "mode-watcher";
  import { TerminalSession } from "./terminalSession.svelte";
  import "@xterm/xterm/css/xterm.css";

  interface Props {
    output?: string;
    chunks?: ReadonlyArray<TerminalOutputChunk>;
  }

  const { output = "", chunks = [] }: Props = $props();

  const session = new TerminalSession();
  const band = $derived(session.hoverBand);
  const scheme = $derived(mode.current);

  $effect(() => {
    session.setOutput(output);
  });

  $effect(() => {
    session.setChunks(chunks);
  });

  $effect(() => {
    void scheme;

    const frame = requestAnimationFrame(() => session.applyTheme());

    return () => cancelAnimationFrame(frame);
  });
</script>

<div
  aria-label={m.agents_activity_command_output_label()}
  class="terminal-output relative overflow-hidden px-3 py-2"
  data-command-output
  data-overflow-above={session.overflowAbove ? "" : undefined}
  data-overflow-below={session.overflowBelow ? "" : undefined}
  onpointerleave={() => session.pointerLeft()}
  onpointermove={(event) => session.pointerMoved(event)}
  role="log"
>
  {#if band}
    <div
      aria-hidden="true"
      class="terminal-hover-band"
      style:transform={`translateY(${band.top}px) scaleY(${band.height})`}
    ></div>
  {/if}
  <div
    {@attach session.attachment}
    class="terminal-surface"
    style:height={`${session.rows * session.rowHeight}px`}
  ></div>
</div>

<style>
  /* biome-ignore-all lint/complexity/noImportantStyles: xterm writes these values inline from its theme and its bundled stylesheet */
  @property --terminal-fade-top {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  @property --terminal-fade-bottom {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  .terminal-output {
    mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 var(--terminal-fade-top),
      #000 calc(100% - var(--terminal-fade-bottom)),
      transparent
    );
  }

  .terminal-output[data-overflow-above] {
    --terminal-fade-top: 28px;
  }

  .terminal-output[data-overflow-below] {
    --terminal-fade-bottom: 28px;
  }

  .terminal-output :global(.xterm) {
    height: 100%;
    user-select: text;
  }

  .terminal-output :global(.xterm .xterm-viewport) {
    background-color: transparent;
    overflow: hidden;
  }

  .terminal-output :global(.xterm .xterm-scrollable-element) {
    background-color: transparent !important;
  }

  .terminal-output :global(.xterm .xterm-scrollable-element > .scrollbar.vertical) {
    width: 10px !important;
  }

  .terminal-output :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider) {
    box-sizing: border-box !important;
    width: 10px !important;
    border: 2px solid transparent !important;
    border-radius: 9999px !important;
    background-color: hsl(var(--muted-foreground) / 0.3) !important;
    background-clip: padding-box !important;
  }

  .terminal-output :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider:hover) {
    background-color: hsl(var(--muted-foreground) / 0.5) !important;
  }

  .terminal-output
    :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider.active) {
    background-color: hsl(var(--muted-foreground) / 0.6) !important;
  }

  .terminal-hover-band {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    height: 1px;
    transform-origin: top;
    background-color: currentColor;
    opacity: 0.05;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .terminal-output {
      transition:
        --terminal-fade-top 150ms ease-out,
        --terminal-fade-bottom 150ms ease-out;
    }

    .terminal-hover-band {
      transition: transform 60ms linear;
    }
  }

  @media (hover: none) {
    .terminal-hover-band {
      display: none;
    }
  }
</style>

import type { Attachment } from "svelte/attachments";
import type { TerminalOutputChunk } from "./terminalWriter";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { untrack } from "svelte";
import { TerminalHoverBand } from "./terminalHoverBand.svelte";
import { resolveTerminalScheme, resolveTerminalTheme } from "./terminalTheme";
import { createTerminalWriter } from "./terminalWriter";

const RESIZE_EPSILON_PX = 0.5;
export const MIN_TERMINAL_ROWS = 2;
export const MAX_TERMINAL_ROWS = 14;
export const TERMINAL_FALLBACK_ROW_HEIGHT = 18;
export const STICK_SLACK_ROWS = 1;

const TERMINAL_FONT_FAMILY =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

const containWheelScroll = (event: WheelEvent) => {
  if (!event.ctrlKey) event.preventDefault();

  return true;
};

export class TerminalSession {
  #terminal: Terminal | undefined;
  #fitAddon: FitAddon | undefined;
  #surface: HTMLElement | undefined;
  #wrapper: HTMLElement | undefined;
  #appliedTheme: string | undefined;
  #output = "";
  #chunks: ReadonlyArray<TerminalOutputChunk> = [];
  #following = true;
  #observedWidth = 0;
  #rows = $state(MIN_TERMINAL_ROWS);
  #rowHeight = $state(TERMINAL_FALLBACK_ROW_HEIGHT);
  #overflowAbove = $state(false);
  #overflowBelow = $state(false);

  #hover = new TerminalHoverBand({
    rowHeight: () => this.#rowHeight,
    frame: () => this.#hoverFrame(),
  });

  #writer = createTerminalWriter({
    write: (data, done) => this.#terminal?.write(data, done),
    reset: () => {
      this.#following = true;
      this.#terminal?.reset();
    },
    settle: () => {
      this.#settle();
      this.#measure();
    },
  });

  readonly attachment: Attachment<HTMLElement> = (node) =>
    untrack(() => {
      const terminal = new Terminal({
        convertEol: true,
        cursorInactiveStyle: "none",
        disableStdin: true,
        fontFamily: TERMINAL_FONT_FAMILY,
        fontSize: 12,
        lineHeight: 1.5,
        screenReaderMode: true,
        scrollback: 100_000,
        theme: resolveTerminalTheme(node),
      });
      const fitAddon = new FitAddon();

      this.#terminal = terminal;
      this.#fitAddon = fitAddon;
      this.#surface = node;
      this.#wrapper = node.parentElement ?? node;

      terminal.attachCustomWheelEventHandler(containWheelScroll);
      terminal.loadAddon(fitAddon);
      terminal.open(node);

      const subscriptions = [
        terminal.onScroll(() => {
          this.#syncFollowing();
          this.#syncOverflow();
          this.#hover.refresh();
        }),
        terminal.onResize(() => this.#hover.clear()),
      ];

      const observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? 0;
        if (Math.abs(width - this.#observedWidth) < RESIZE_EPSILON_PX) return;

        this.#observedWidth = width;
        this.#hover.invalidate();
        this.#fit();
        this.#measure();
      });
      observer.observe(node);

      this.#fit();
      this.#measure();
      this.#writer.setOutput(this.#output);
      this.#writer.appendChunks(this.#chunks);

      return () => {
        this.#hover.clear();
        observer.disconnect();
        for (const subscription of subscriptions) subscription.dispose();
        terminal.dispose();
        this.#writer.clear();
        this.#terminal = undefined;
        this.#fitAddon = undefined;
        this.#surface = undefined;
        this.#wrapper = undefined;
        this.#appliedTheme = undefined;
        this.#following = true;
      };
    });

  get rows() {
    return this.#rows;
  }

  get rowHeight() {
    return this.#rowHeight;
  }

  get hoverBand() {
    return this.#hover.rect;
  }

  get overflowAbove() {
    return this.#overflowAbove;
  }

  get overflowBelow() {
    return this.#overflowBelow;
  }

  setOutput(output: string) {
    this.#output = output;
    if (this.#terminal) this.#writer.setOutput(output);
  }

  setChunks(chunks: ReadonlyArray<TerminalOutputChunk>) {
    this.#chunks = chunks;
    if (this.#terminal) this.#writer.appendChunks(chunks);
  }

  applyTheme() {
    const terminal = this.#terminal;
    const surface = this.#surface;
    if (!(terminal && surface)) return;

    const theme = resolveTerminalTheme(surface);
    const signature = `${resolveTerminalScheme(surface)}|${theme.background}|${theme.foreground}`;
    if (signature === this.#appliedTheme) return;

    this.#appliedTheme = signature;
    terminal.options.theme = theme;
  }

  pointerMoved(event: PointerEvent) {
    this.#hover.pointerMoved(event);
  }

  pointerLeft() {
    this.#hover.clear();
  }

  #settle() {
    if (this.#following) this.#terminal?.scrollToBottom();
  }

  #syncFollowing() {
    const terminal = this.#terminal;
    if (!terminal) return;

    const buffer = terminal.buffer.active;
    this.#following = buffer.viewportY >= buffer.baseY - STICK_SLACK_ROWS;
  }

  #syncOverflow() {
    const buffer = this.#terminal?.buffer.active;

    this.#overflowAbove = buffer !== undefined && buffer.viewportY > 0;
    this.#overflowBelow = buffer !== undefined && buffer.viewportY < buffer.baseY;
  }

  #fit() {
    const proposed = this.#fitAddon?.proposeDimensions();
    if (!proposed || Number.isNaN(proposed.cols)) return;

    this.#resize(proposed.cols, this.#rows);
  }

  #resize(cols: number, rows: number) {
    const terminal = this.#terminal;
    if (!terminal || (terminal.cols === cols && terminal.rows === rows)) return;

    const wasFollowing = this.#following;
    terminal.resize(cols, rows);

    if (wasFollowing) terminal.scrollToBottom();
    else this.#syncFollowing();
  }

  #measure() {
    const terminal = this.#terminal;
    if (!terminal) return;

    const buffer = terminal.buffer.active;
    const content = buffer.baseY + buffer.cursorY + (buffer.cursorX > 0 ? 1 : 0);
    const row = terminal.element?.querySelector<HTMLElement>(".xterm-rows > div");
    const height = row ? Number.parseFloat(row.style.height) : Number.NaN;

    this.#rows = Math.min(MAX_TERMINAL_ROWS, Math.max(MIN_TERMINAL_ROWS, content));
    this.#rowHeight = Number.isFinite(height) ? height : TERMINAL_FALLBACK_ROW_HEIGHT;
    this.#resize(terminal.cols, this.#rows);
    this.#syncOverflow();
  }

  #hoverFrame() {
    const terminal = this.#terminal;
    const wrapper = this.#wrapper;
    const rowsElement = terminal?.element?.querySelector(".xterm-rows");
    if (!(terminal && wrapper && rowsElement)) return undefined;

    const buffer = terminal.buffer.active;

    return { rowsElement, wrapper, rows: terminal.rows, viewportY: buffer.viewportY, buffer };
  }
}

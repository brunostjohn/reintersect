import type { TerminalDimensions } from "@reintersect/effect/codingTerminal";
import type { TerminalSurfaceOptions } from "./types.ts";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import {
  applyTerminalTheme,
  reflowWhenTerminalFontLoads,
  resolveTerminalTheme,
  TERMINAL_FONT_FAMILY,
} from "$lib/components/agents/parts/terminalTheme";

const measuredRowHeight = (terminal: Terminal) => {
  const row = terminal.element?.querySelector<HTMLElement>(".xterm-rows > div");
  const height = row ? Number.parseFloat(row.style.height) : Number.NaN;

  return Number.isFinite(height) && height > 0 ? height : undefined;
};

export class TerminalSurface {
  readonly terminal: Terminal;
  readonly #node: HTMLElement;
  readonly #fitAddon = new FitAddon();
  readonly #fixed: TerminalDimensions | undefined;
  readonly #onMeasured: () => void;
  readonly #subscriptions: ReadonlyArray<{ dispose: () => void }>;
  readonly #observer: ResizeObserver;
  #appliedTheme: string | undefined;
  #measured = false;
  #fitFrame = 0;

  constructor(options: TerminalSurfaceOptions) {
    const { node, fixed } = options;
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: TERMINAL_FONT_FAMILY,
      fontSize: 12,
      lineHeight: 1.2,
      minimumContrastRatio: 4.5,
      scrollOnUserInput: true,
      scrollback: 10_000,
      theme: resolveTerminalTheme(node),
      ...fixed,
    });

    this.terminal = terminal;
    this.#node = node;
    this.#fixed = fixed;
    this.#onMeasured = options.onMeasured;

    terminal.attachCustomKeyEventHandler(options.onKey);
    if (fixed === undefined) terminal.loadAddon(this.#fitAddon);
    terminal.open(node);

    this.#subscriptions = [
      terminal.onData(options.onData),
      terminal.onBinary(options.onBinary),
      terminal.onResize(options.onResize),
      reflowWhenTerminalFontLoads({ terminal, reflow: () => this.scheduleFit() }),
    ];
    this.#observer = new ResizeObserver(() => this.scheduleFit());
    if (fixed === undefined) this.#observer.observe(node);
  }

  get measured() {
    return this.#measured;
  }

  get dimensions() {
    return { cols: this.terminal.cols, rows: this.terminal.rows };
  }

  get applicationCursorKeys() {
    return this.terminal.modes.applicationCursorKeysMode;
  }

  applyTheme() {
    this.#appliedTheme = applyTerminalTheme({
      terminal: this.terminal,
      node: this.#node,
      applied: this.#appliedTheme,
    });
  }

  setInputEnabled(enabled: boolean) {
    this.terminal.options.disableStdin = !enabled;
    this.terminal.options.cursorBlink = enabled;
  }

  scheduleFit() {
    if (this.#fixed !== undefined) return this.#markMeasured();
    if (this.#fitFrame !== 0) return;

    this.#fitFrame = requestAnimationFrame(() => {
      this.#fitFrame = 0;
      this.fitNow();
    });
  }

  fitNow() {
    if (this.#fixed !== undefined) return this.#markMeasured();

    const { terminal } = this;
    const node = this.#node;
    const proposed = this.#fitAddon.proposeDimensions();
    if (node.clientWidth === 0) return;
    if (!proposed || Number.isNaN(proposed.cols)) return;

    const rowHeight = measuredRowHeight(terminal);
    const rows = rowHeight === undefined ? proposed.rows : node.clientHeight / rowHeight;
    const cols = Math.max(2, proposed.cols);
    const fittedRows = Math.max(1, Math.floor(rows));
    if (terminal.cols !== cols || terminal.rows !== fittedRows) terminal.resize(cols, fittedRows);

    this.#markMeasured();
  }

  #markMeasured() {
    if (this.#measured) return;

    this.#measured = true;
    this.#onMeasured();
  }

  dispose() {
    this.#observer.disconnect();
    for (const subscription of this.#subscriptions) subscription.dispose();
    cancelAnimationFrame(this.#fitFrame);
    this.#fitFrame = 0;
    this.terminal.dispose();
  }
}

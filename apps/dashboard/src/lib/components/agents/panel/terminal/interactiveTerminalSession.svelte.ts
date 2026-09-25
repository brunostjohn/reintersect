import type { Attachment } from "svelte/attachments";
import type {
  TerminalCloseReason,
  TerminalConnectionOutcome,
  TerminalConnectionPhase,
  TerminalFrameWriter,
  TerminalKeyTarget,
  TerminalSessionOptions,
  TerminalTransport,
  TerminalTransportHandle,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { watch } from "runed";
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { encodeBinaryInput, encodeInput, encodeResize } from "./terminalFrames";
import { controlCharacterFor, isTerminalToggleShortcut } from "./terminalKeys";
import { TerminalOutputBuffer } from "./terminalOutputBuffer";
import { TerminalSurface } from "./terminalSurface";

export const RESIZE_DEBOUNCE_MS = 120;

const DEFAULT_DIMENSIONS = { cols: 80, rows: 24 };

export interface InteractiveTerminalSessionOptions extends TerminalSessionOptions {
  readonly transport: TerminalTransport;
}

export class InteractiveTerminalSession implements TerminalKeyTarget {
  readonly #options: InteractiveTerminalSessionOptions;
  #surface: TerminalSurface | undefined;
  #handle: TerminalTransportHandle | undefined;
  #write: TerminalFrameWriter | undefined;
  #generation = 0;
  #armed = false;
  #active = false;
  #suspended = false;
  #focusPending = false;
  #hasConnected = false;
  #resizeTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #output = new TerminalOutputBuffer((bytes, done) =>
    this.#surface?.terminal.write(bytes, done),
  );
  #connection = $state<TerminalConnectionPhase>("idle");
  #closeReason = $state<TerminalCloseReason | null>(null);
  #exitCode = $state<number | null>(null);
  #stickyCtrl = $state(false);

  constructor(options: InteractiveTerminalSessionOptions) {
    this.#options = options;

    watch(
      () => options.sandboxState(),
      (state) => {
        if (state === "Running") this.#connectIfReady();
        else this.#reset();
      },
    );
  }

  readonly attachment: Attachment<HTMLElement> = (node) =>
    untrack(() => {
      const surface = new TerminalSurface({
        node,
        onKey: (event) => this.#handleKey(event),
        onData: (data) => this.#sendInput(data),
        onBinary: (data) => this.#write?.(encodeBinaryInput(data)),
        onResize: () => this.#scheduleResize(),
        onMeasured: () => this.#connectIfReady(),
      });

      this.#surface = surface;
      surface.fitNow();
      this.#flushFocus();

      return () => {
        clearTimeout(this.#resizeTimer);
        this.#reset();
        surface.dispose();
        this.#surface = undefined;
        this.#hasConnected = false;
      };
    });

  get connection() {
    return this.#connection;
  }

  get closeReason() {
    return this.#closeReason;
  }

  get exitCode() {
    return this.#exitCode;
  }

  get stickyCtrl() {
    return this.#stickyCtrl;
  }

  get applicationCursorKeys() {
    return this.#surface?.applicationCursorKeys ?? false;
  }

  arm() {
    this.#armed = true;
    this.#connectIfReady();
  }

  setActive(active: boolean) {
    this.#active = active;
    if (!active) return;

    this.#surface?.scheduleFit();
    this.#flushFocus();
  }

  focus() {
    this.#focusPending = true;
    this.#flushFocus();
  }

  start() {
    this.#suspended = false;
    this.#connectIfReady();
  }

  stop() {
    this.#suspended = true;
    this.#reset();
  }

  restart() {
    this.stop();
    this.start();
  }

  dispose() {
    this.#reset();
    this.#armed = false;
  }

  input(sequence: string) {
    this.#surface?.terminal.input(sequence, true);
  }

  toggleStickyCtrl() {
    this.#stickyCtrl = !this.#stickyCtrl;
  }

  paste() {
    const surface = this.#surface;
    if (!surface) return;

    void navigator.clipboard.readText().then(
      (text) => surface.terminal.paste(text),
      () => {
        toast(m.agents_terminal_clipboard_blocked());
      },
    );
  }

  applyTheme() {
    this.#surface?.applyTheme();
  }

  #connectIfReady() {
    untrack(() => {
      const conversationId = this.#options.conversationId();
      if (this.#handle || this.#connection !== "idle" || this.#suspended) return;
      if (!(this.#armed && this.#surface?.measured) || conversationId === undefined) return;
      if (this.#options.sandboxState() !== "Running") return;

      this.#open(conversationId);
    });
  }

  #open(conversationId: string) {
    this.#generation += 1;
    const generation = this.#generation;
    const current = () => generation === this.#generation;

    this.#connection = "connecting";
    this.#closeReason = null;
    this.#exitCode = null;
    this.#handle = this.#options.transport({
      conversationId,
      tabId: this.#options.tabId,
      dimensions: () => this.#dimensions(),
      onReady: (write) => {
        if (current()) this.#handleReady(write);
      },
      onOutput: (bytes) => {
        if (current()) this.#output.push(bytes);
      },
      onExit: (code) => {
        if (current()) this.#exitCode = code;
      },
      onRetrying: () => {
        if (!current()) return;

        this.#write = undefined;
        this.#connection = "retrying";
      },
      onClosed: (outcome) => {
        if (current()) this.#handleClosed(outcome);
      },
    });
  }

  #handleReady(write: TerminalFrameWriter) {
    if (this.#hasConnected) this.#surface?.terminal.reset();

    this.#hasConnected = true;
    this.#write = write;
    this.#connection = "connected";
  }

  #handleClosed(outcome: TerminalConnectionOutcome) {
    this.#handle = undefined;
    this.#write = undefined;

    if (outcome.kind === "exhausted") {
      this.#connection = "exhausted";
      return;
    }

    this.#connection = "closed";
    this.#closeReason = outcome.reason;
  }

  #reset() {
    this.#generation += 1;
    this.#handle?.stop();
    this.#handle = undefined;
    this.#write = undefined;
    this.#output.clear();
    this.#connection = "idle";
    this.#closeReason = null;
    this.#exitCode = null;
    this.#stickyCtrl = false;
  }

  #dimensions() {
    return this.#surface?.dimensions ?? DEFAULT_DIMENSIONS;
  }

  #handleKey(event: KeyboardEvent) {
    if (isTerminalToggleShortcut(event)) return false;
    if (!this.#stickyCtrl || event.type !== "keydown") return true;
    if (event.ctrlKey || event.metaKey || event.altKey) return true;

    const control = controlCharacterFor(event.key);
    if (control === undefined) return true;

    event.preventDefault();
    this.#stickyCtrl = false;
    this.#surface?.terminal.input(control, true);

    return false;
  }

  #sendInput(data: string) {
    const control = this.#stickyCtrl && data.length === 1 ? controlCharacterFor(data) : undefined;
    if (control !== undefined) this.#stickyCtrl = false;

    this.#write?.(encodeInput(control ?? data));
  }

  #scheduleResize() {
    clearTimeout(this.#resizeTimer);
    if (this.#connection !== "connected") return;

    this.#resizeTimer = setTimeout(() => {
      if (this.#connection === "connected") this.#write?.(encodeResize(this.#dimensions()));
    }, RESIZE_DEBOUNCE_MS);
  }

  #flushFocus() {
    const surface = this.#surface;
    if (!(this.#focusPending && this.#active && surface)) return;

    this.#focusPending = false;
    surface.terminal.focus();
  }
}

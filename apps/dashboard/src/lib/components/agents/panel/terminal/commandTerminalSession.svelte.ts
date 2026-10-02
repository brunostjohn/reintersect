import type { Attachment } from "svelte/attachments";
import type {
  CommandTerminalSessionOptions,
  CommandTerminalTransportHandle,
  TerminalKeyTarget,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { watch } from "runed";
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { canAttachCommandTerminal } from "$lib/components/agents/panel/commandTerminal";
import { pasteClipboard, StickyCtrl } from "./terminalKeyInput.svelte";
import { TerminalOutputBuffer } from "./terminalOutputBuffer";
import { TerminalSurface } from "./terminalSurface";

export const COMMAND_TERMINAL_DIMENSIONS = { cols: 120, rows: 40 };

const encoder = new TextEncoder();

export class CommandTerminalSession implements TerminalKeyTarget {
  readonly #options: CommandTerminalSessionOptions;
  readonly #ctrl = new StickyCtrl();
  readonly #output = new TerminalOutputBuffer((bytes, done) =>
    this.#surface?.terminal.write(bytes, done),
  );
  readonly #acceptsInput = $derived.by(() => {
    const command = this.#options.command();

    return this.#options.canWrite() && command !== undefined && canAttachCommandTerminal(command);
  });
  readonly #outputCursor = $derived.by(() => this.#options.command()?.outputCursor);
  #surface: TerminalSurface | undefined;
  #handle: CommandTerminalTransportHandle | undefined;
  #generation = 0;
  #active = false;
  #focusPending = false;
  #missing = $state(false);
  #outputFailed = $state(false);

  constructor(options: CommandTerminalSessionOptions) {
    this.#options = options;

    watch(
      () => options.target(),
      () => this.#openIfReady(),
    );
    watch(
      () => this.#outputCursor,
      (cursor) => {
        if (cursor !== undefined) this.#handle?.follow(cursor);
      },
    );
    watch(
      () => this.#acceptsInput,
      (accepts) => {
        this.#surface?.setInputEnabled(accepts);
        if (!accepts) this.#ctrl.release();
      },
    );
  }

  readonly attachment: Attachment<HTMLElement> = (node) =>
    untrack(() => {
      const surface = new TerminalSurface({
        node,
        fixed: COMMAND_TERMINAL_DIMENSIONS,
        onKey: (event) => this.#ctrl.handleKey(event, (sequence) => this.input(sequence)),
        onData: (data) => this.#send(this.#ctrl.translate(data)),
        onBinary: () => undefined,
        onResize: () => undefined,
        onMeasured: () => undefined,
      });

      surface.setInputEnabled(this.#acceptsInput);
      this.#surface = surface;
      this.#openIfReady();
      this.#flushFocus();

      return () => {
        this.#close();
        surface.dispose();
        this.#surface = undefined;
      };
    });

  get acceptsInput() {
    return this.#acceptsInput;
  }

  get missing() {
    return this.#missing;
  }

  get outputFailed() {
    return this.#outputFailed;
  }

  get stickyCtrl() {
    return this.#ctrl.pressed;
  }

  get applicationCursorKeys() {
    return this.#surface?.applicationCursorKeys ?? false;
  }

  setActive(active: boolean) {
    this.#active = active;
    this.#flushFocus();
  }

  focus() {
    this.#focusPending = true;
    this.#flushFocus();
  }

  retry() {
    const cursor = this.#outputCursor;

    this.#outputFailed = false;
    if (cursor !== undefined) this.#handle?.follow(cursor);
  }

  input(sequence: string) {
    this.#surface?.terminal.input(sequence, true);
  }

  toggleStickyCtrl() {
    this.#ctrl.toggle();
  }

  paste() {
    if (this.#surface) pasteClipboard(this.#surface.terminal);
  }

  applyTheme() {
    this.#surface?.applyTheme();
  }

  dispose() {
    this.#close();
  }

  #openIfReady() {
    untrack(() => {
      const target = this.#options.target();
      if (this.#handle || !this.#surface || target === undefined) return;

      this.#generation += 1;
      const generation = this.#generation;
      const current = () => generation === this.#generation;

      this.#missing = false;
      this.#outputFailed = false;
      this.#handle = this.#options.transport({
        ...target,
        onOutput: (content) => {
          if (current()) this.#output.push(encoder.encode(content));
        },
        onMissing: () => {
          if (current()) this.#missing = true;
        },
        onOutputFailed: () => {
          if (current()) this.#outputFailed = true;
        },
        onInputFailed: () => {
          if (current()) toast(m.agents_activity_command_input_failed());
        },
      });

      const cursor = this.#outputCursor;
      if (cursor !== undefined) this.#handle.follow(cursor);
    });
  }

  #close() {
    this.#generation += 1;
    this.#handle?.stop();
    this.#handle = undefined;
    this.#output.clear();
    this.#ctrl.release();
  }

  #send(data: string) {
    if (this.#acceptsInput) this.#handle?.write(data);
  }

  #flushFocus() {
    const surface = this.#surface;
    if (!(this.#focusPending && this.#active && surface)) return;

    this.#focusPending = false;
    surface.terminal.focus();
  }
}

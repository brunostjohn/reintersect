export const OUTPUT_BACKPRESSURE_BYTES = 4 * 1024 * 1024;

export type TerminalOutputSink = (bytes: Uint8Array, done: () => void) => void;

const concatBytes = (chunks: ReadonlyArray<Uint8Array>) => {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  chunks.reduce((offset, chunk) => {
    joined.set(chunk, offset);
    return offset + chunk.length;
  }, 0);

  return joined;
};

export class TerminalOutputBuffer {
  readonly #sink: TerminalOutputSink;
  #pendingBytes = 0;
  #backlog: Uint8Array[] = [];
  #frame = 0;

  constructor(sink: TerminalOutputSink) {
    this.#sink = sink;
  }

  push(bytes: Uint8Array) {
    if (this.#backlog.length > 0 || this.#pendingBytes >= OUTPUT_BACKPRESSURE_BYTES) {
      this.#backlog.push(bytes);
      this.#scheduleFlush();
      return;
    }

    this.#write(bytes);
  }

  clear() {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#pendingBytes = 0;
    this.#backlog = [];
  }

  #write(bytes: Uint8Array) {
    this.#pendingBytes += bytes.length;
    this.#sink(bytes, () => {
      this.#pendingBytes -= bytes.length;
    });
  }

  #scheduleFlush() {
    if (this.#frame !== 0) return;

    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#flush();
    });
  }

  #flush() {
    if (this.#pendingBytes >= OUTPUT_BACKPRESSURE_BYTES) {
      this.#scheduleFlush();
      return;
    }

    const batch = concatBytes(this.#backlog);
    this.#backlog = [];
    this.#write(batch);
  }
}

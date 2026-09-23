import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OUTPUT_BACKPRESSURE_BYTES, TerminalOutputBuffer } from "./terminalOutputBuffer";

const frames: Array<() => void> = [];

const runFrame = () => {
  const frame = frames.shift();
  if (!frame) throw new Error("no animation frame is scheduled");

  frame();
};

beforeEach(() => {
  frames.length = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const createSink = () => {
  const writes: Uint8Array[] = [];
  const pending: Array<() => void> = [];
  const buffer = new TerminalOutputBuffer((bytes, done) => {
    writes.push(bytes);
    pending.push(done);
  });

  return { buffer, pending, writes };
};

describe("TerminalOutputBuffer", () => {
  it("writes output straight through below the backpressure limit", () => {
    const { buffer, writes } = createSink();

    buffer.push(new Uint8Array([1]));
    buffer.push(new Uint8Array([2]));

    expect(writes).toEqual([new Uint8Array([1]), new Uint8Array([2])]);
    expect(frames).toHaveLength(0);
  });

  it("batches output per frame once the parser falls behind", () => {
    const { buffer, pending, writes } = createSink();

    buffer.push(new Uint8Array(OUTPUT_BACKPRESSURE_BYTES));
    buffer.push(new Uint8Array([7]));
    buffer.push(new Uint8Array([8]));
    expect(writes).toHaveLength(1);

    runFrame();
    expect(writes).toHaveLength(1);

    pending.shift()?.();
    runFrame();
    expect(writes.at(-1)).toEqual(new Uint8Array([7, 8]));
  });

  it("drops the backlog when cleared", () => {
    const { buffer, writes } = createSink();

    buffer.push(new Uint8Array(OUTPUT_BACKPRESSURE_BYTES));
    buffer.push(new Uint8Array([7]));
    buffer.clear();
    buffer.push(new Uint8Array([9]));

    expect(writes.at(-1)).toEqual(new Uint8Array([9]));
  });
});

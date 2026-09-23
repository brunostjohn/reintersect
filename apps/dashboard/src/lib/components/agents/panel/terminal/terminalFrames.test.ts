import { TERMINAL_CLOSE_CODES } from "@reintersect/effect/codingTerminal";
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import {
  closeReasonOf,
  decodeControlFrame,
  encodeBinaryInput,
  encodeInput,
  encodePing,
  encodeResize,
  encodeStart,
} from "./terminalFrames";

describe("terminal frame encoding", () => {
  it("encodes start, resize and ping as JSON text frames", () => {
    expect(JSON.parse(encodeStart({ cols: 80, rows: 24 }))).toEqual({
      type: "start",
      cols: 80,
      rows: 24,
    });
    expect(JSON.parse(encodeResize({ cols: 120, rows: 40 }))).toEqual({
      type: "resize",
      cols: 120,
      rows: 40,
    });
    expect(JSON.parse(encodePing())).toEqual({ type: "ping" });
  });

  it("encodes typed input as UTF-8 bytes", () => {
    expect(Array.from(encodeInput("é\r"))).toEqual([0xc3, 0xa9, 0x0d]);
  });

  it("encodes binary input one byte per character code", () => {
    expect(Array.from(encodeBinaryInput("\x1b[M\xff"))).toEqual([0x1b, 0x5b, 0x4d, 0xff]);
  });
});

describe("decodeControlFrame", () => {
  it("decodes exit and pong frames", () => {
    expect(decodeControlFrame('{"type":"exit","code":2}')).toEqual(
      Either.right({ type: "exit", code: 2 }),
    );
    expect(decodeControlFrame('{"type":"pong"}')).toEqual(Either.right({ type: "pong" }));
  });

  it("rejects unknown frames and malformed JSON", () => {
    expect(Either.isLeft(decodeControlFrame('{"type":"start"}'))).toBe(true);
    expect(Either.isLeft(decodeControlFrame("not json"))).toBe(true);
  });
});

describe("closeReasonOf", () => {
  it.each([
    [TERMINAL_CLOSE_CODES.protocolError, "protocol"],
    [TERMINAL_CLOSE_CODES.sandboxNotRunning, "sandbox_not_running"],
    [TERMINAL_CLOSE_CODES.sessionChanged, "session_changed"],
    [TERMINAL_CLOSE_CODES.leaseLost, "lease_lost"],
    [TERMINAL_CLOSE_CODES.upstreamUnavailable, "upstream_unavailable"],
    [TERMINAL_CLOSE_CODES.tabClosed, "tab_closed"],
    [TERMINAL_CLOSE_CODES.superseded, "superseded"],
    [TERMINAL_CLOSE_CODES.idle, "idle"],
    [TERMINAL_CLOSE_CODES.capacity, "capacity"],
  ])("maps application close code %i to %s", (code, reason) => {
    expect(closeReasonOf(code, "")).toBe(reason);
  });

  it("maps a normal close with an exit reason to exit", () => {
    expect(closeReasonOf(1000, "exit:1")).toBe("exit");
  });

  it("treats a normal close without an exit reason as transient", () => {
    expect(closeReasonOf(1000, "")).toBe("transient");
  });

  it("treats abnormal and unknown codes as transient", () => {
    expect(closeReasonOf(1006, "")).toBe("transient");
    expect(closeReasonOf(1011, "exit:1")).toBe("transient");
    expect(closeReasonOf(4999, "")).toBe("transient");
  });
});

import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  SandboxWakeResponse,
  TERMINAL_CLOSE_CODES,
  TerminalClientFrame,
  TerminalServerFrame,
  terminalSocketPath,
  terminalTmuxSession,
} from "./codingTerminal";

const decodeClientFrame = Schema.decodeUnknownEither(Schema.parseJson(TerminalClientFrame));
const decodeServerFrame = Schema.decodeUnknownEither(Schema.parseJson(TerminalServerFrame));

describe("terminal client frames", () => {
  it("decodes start, resize and ping frames", () => {
    expect(decodeClientFrame('{"type":"start","cols":120,"rows":40}')).toStrictEqual(
      Either.right({ type: "start", cols: 120, rows: 40 }),
    );
    expect(decodeClientFrame('{"type":"resize","cols":2,"rows":1}')).toStrictEqual(
      Either.right({ type: "resize", cols: 2, rows: 1 }),
    );
    expect(decodeClientFrame('{"type":"ping"}')).toStrictEqual(Either.right({ type: "ping" }));
  });

  it("accepts the dimension bounds and rejects anything outside them", () => {
    expect(Either.isRight(decodeClientFrame('{"type":"start","cols":500,"rows":300}'))).toBe(true);

    const rejected = [
      '{"type":"start","cols":1,"rows":40}',
      '{"type":"start","cols":501,"rows":40}',
      '{"type":"resize","cols":80,"rows":0}',
      '{"type":"resize","cols":80,"rows":301}',
      '{"type":"resize","cols":80.5,"rows":24}',
      '{"type":"start","cols":80}',
    ];

    expect(rejected.filter((frame) => Either.isRight(decodeClientFrame(frame)))).toStrictEqual([]);
  });

  it("rejects unknown frame types and malformed JSON", () => {
    expect(Either.isLeft(decodeClientFrame('{"type":"input","data":"ls"}'))).toBe(true);
    expect(Either.isLeft(decodeClientFrame('{"type":"exit","code":0}'))).toBe(true);
    expect(Either.isLeft(decodeClientFrame("not json"))).toBe(true);
  });
});

describe("terminal server frames", () => {
  it("decodes exit and pong frames", () => {
    expect(decodeServerFrame('{"type":"exit","code":130}')).toStrictEqual(
      Either.right({ type: "exit", code: 130 }),
    );
    expect(decodeServerFrame('{"type":"pong"}')).toStrictEqual(Either.right({ type: "pong" }));
  });

  it("rejects non-integer exit codes and unknown frame types", () => {
    expect(Either.isLeft(decodeServerFrame('{"type":"exit","code":1.5}'))).toBe(true);
    expect(Either.isLeft(decodeServerFrame('{"type":"ping"}'))).toBe(true);
  });
});

describe("terminal identifiers", () => {
  it("names the tmux session after the tab", () => {
    expect(terminalTmuxSession("tab_123")).toBe("rei-tab_123");
  });

  it("builds the relay socket path", () => {
    expect(terminalSocketPath({ conversationId: "conv_1", tabId: "tab_2" })).toBe(
      "/chat/conv_1/terminal/tab_2",
    );
  });

  it("keeps application close codes in the 4000 range and unique", () => {
    const codes = Object.values(TERMINAL_CLOSE_CODES);

    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((code) => code >= 4000 && code < 5000)).toBe(true);
  });
});

describe("sandbox wake response", () => {
  it("accepts only provisioning and running states", () => {
    const decode = Schema.decodeUnknownEither(SandboxWakeResponse);

    expect(decode({ state: "Provisioning" })).toStrictEqual(
      Either.right({ state: "Provisioning" }),
    );
    expect(Either.isLeft(decode({ state: "Stopped" }))).toBe(true);
  });
});

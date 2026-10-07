/** biome-ignore-all lint/suspicious/noBitwiseOperators: WebSocket masking and frame flags are bit operations */

import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  closeCodeOf,
  closePayload,
  decodeWebSocketChunk,
  EMPTY_WEBSOCKET_DECODER,
  encodeWebSocketFrame,
  WEBSOCKET_OPCODES,
} from "#testFixtures/discordEmulator/gatewayFrames";

const MASK = Buffer.from([0x11, 0x22, 0x33, 0x44]);

const FINAL_BIT = 0x80;

const MASK_BIT = 0x80;

const masked = (frame: Buffer) =>
  Buffer.concat([
    Buffer.from([frame[0], frame[1] | MASK_BIT]),
    MASK,
    frame.subarray(2).map((byte, index) => byte ^ MASK[index % MASK.length]),
  ]);

const unfinished = (frame: Buffer) =>
  Buffer.concat([Buffer.from([frame[0] & ~FINAL_BIT]), frame.subarray(1)]);

describe("WebSocket frames", () => {
  it("round-trips short, medium and long payloads", () => {
    const payloads = Array.map([5, 300, 70_000], (length) => Buffer.alloc(length, "a"));
    const stream = Buffer.concat(
      Array.map(payloads, (payload) => encodeWebSocketFrame(WEBSOCKET_OPCODES.text, payload)),
    );

    const [decoder, frames] = decodeWebSocketChunk(EMPTY_WEBSOCKET_DECODER, stream);

    expect(decoder.pending).toHaveLength(0);
    expect(Array.map(frames, ({ payload }) => payload.length)).toStrictEqual([5, 300, 70_000]);
    expect(Array.map(frames, ({ opcode }) => opcode)).toStrictEqual([1, 1, 1]);
  });

  it("waits for the rest of a frame split across chunks", () => {
    const frame = encodeWebSocketFrame(WEBSOCKET_OPCODES.text, Buffer.from("hello gateway"));

    const [waiting, none] = decodeWebSocketChunk(EMPTY_WEBSOCKET_DECODER, frame.subarray(0, 4));
    const [done, frames] = decodeWebSocketChunk(waiting, frame.subarray(4));

    expect(none).toStrictEqual([]);
    expect(done.pending).toHaveLength(0);
    expect(Array.map(frames, ({ payload }) => payload.toString())).toStrictEqual(["hello gateway"]);
  });

  it("joins fragments and lets a control frame through in between", () => {
    const first = encodeWebSocketFrame(WEBSOCKET_OPCODES.text, Buffer.from("hel"));
    const last = encodeWebSocketFrame(WEBSOCKET_OPCODES.continuation, Buffer.from("lo"));
    const ping = encodeWebSocketFrame(WEBSOCKET_OPCODES.ping, Buffer.from("p"));

    const [, frames] = decodeWebSocketChunk(
      EMPTY_WEBSOCKET_DECODER,
      Buffer.concat([unfinished(first), ping, last]),
    );

    expect(Array.map(frames, ({ opcode, payload }) => [opcode, payload.toString()])).toStrictEqual([
      [WEBSOCKET_OPCODES.ping, "p"],
      [WEBSOCKET_OPCODES.text, "hello"],
    ]);
  });

  it("reads close codes from a close frame", () => {
    const [, frames] = decodeWebSocketChunk(
      EMPTY_WEBSOCKET_DECODER,
      Buffer.concat([
        encodeWebSocketFrame(WEBSOCKET_OPCODES.close, closePayload(4004)),
        encodeWebSocketFrame(WEBSOCKET_OPCODES.close, Buffer.alloc(0)),
      ]),
    );

    expect(Array.map(frames, closeCodeOf)).toMatchObject([
      { _tag: "Some", value: 4004 },
      { _tag: "None" },
    ]);
  });

  it("unmasks client frames", () => {
    const frame = encodeWebSocketFrame(WEBSOCKET_OPCODES.text, Buffer.from("identify"));

    const [, frames] = decodeWebSocketChunk(EMPTY_WEBSOCKET_DECODER, masked(frame));

    expect(Array.map(frames, ({ payload }) => payload.toString())).toStrictEqual(["identify"]);
  });
});

/** biome-ignore-all lint/suspicious/noBitwiseOperators: WebSocket frames are bit-packed */

import { createHash } from "node:crypto";
import { Array, Match, Option } from "effect";

const WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const FINAL_BIT = 0x80;

const MASK_BIT = 0x80;

const OPCODE_BITS = 0x0f;

const LENGTH_BITS = 0x7f;

const SHORT_LENGTH_LIMIT = 126;

const MEDIUM_LENGTH_MARKER = 126;

const LONG_LENGTH_MARKER = 127;

const MEDIUM_LENGTH_LIMIT = 65_536;

const HEADER_BYTES = 2;

const MASK_BYTES = 4;

const CLOSE_CODE_BYTES = 2;

const LONG_LENGTH_BYTES = 8;

const BYTE = 0xff;

export const WEBSOCKET_OPCODES = {
  continuation: 0,
  text: 1,
  binary: 2,
  close: 8,
  ping: 9,
  pong: 10,
} as const;

export interface WebSocketFrame {
  readonly final: boolean;
  readonly opcode: number;
  readonly payload: Buffer;
}

export interface WebSocketDecoder {
  readonly pending: Buffer;
  readonly opcode: number;
  readonly fragments: ReadonlyArray<Buffer>;
}

type Fragments = Pick<WebSocketDecoder, "opcode" | "fragments">;

export const EMPTY_WEBSOCKET_DECODER: WebSocketDecoder = {
  pending: Buffer.alloc(0),
  opcode: WEBSOCKET_OPCODES.continuation,
  fragments: [],
};

export const upgradeResponse = (key: string) =>
  [
    "HTTP/1.1 101 Switching Protocols",
    "Upgrade: websocket",
    "Connection: Upgrade",
    `Sec-WebSocket-Accept: ${createHash("sha1").update(`${key}${WEBSOCKET_GUID}`).digest("base64")}`,
    "",
    "",
  ].join("\r\n");

const extendedLengthBytes = (short: number) =>
  Match.value(short).pipe(
    Match.when(MEDIUM_LENGTH_MARKER, () => 2),
    Match.when(LONG_LENGTH_MARKER, () => LONG_LENGTH_BYTES),
    Match.orElse(() => 0),
  );

const readFrame = (buffer: Buffer): Option.Option<readonly [WebSocketFrame, Buffer]> => {
  if (buffer.length < HEADER_BYTES) return Option.none();

  const short = buffer[1] & LENGTH_BITS;
  const maskBytes = (buffer[1] & MASK_BIT) === MASK_BIT ? MASK_BYTES : 0;
  const maskOffset = HEADER_BYTES + extendedLengthBytes(short);

  if (buffer.length < maskOffset) return Option.none();

  const length = Match.value(short).pipe(
    Match.when(MEDIUM_LENGTH_MARKER, () => buffer.readUInt16BE(HEADER_BYTES)),
    Match.when(LONG_LENGTH_MARKER, () => Number(buffer.readBigUInt64BE(HEADER_BYTES))),
    Match.orElse(() => short),
  );
  const payloadOffset = maskOffset + maskBytes;
  const end = payloadOffset + length;

  if (buffer.length < end) return Option.none();

  const mask = buffer.subarray(maskOffset, payloadOffset);
  const masked = buffer.subarray(payloadOffset, end);
  const payload =
    maskBytes === 0 ? masked : masked.map((byte, index) => byte ^ mask[index % MASK_BYTES]);

  return Option.some([
    {
      final: (buffer[0] & FINAL_BIT) === FINAL_BIT,
      opcode: buffer[0] & OPCODE_BITS,
      payload: Buffer.from(payload),
    },
    buffer.subarray(end),
  ]);
};

const readFrames = (
  buffer: Buffer,
  frames: ReadonlyArray<WebSocketFrame> = [],
): readonly [ReadonlyArray<WebSocketFrame>, Buffer] =>
  Option.match(readFrame(buffer), {
    onNone: () => [frames, buffer] as const,
    onSome: ([frame, rest]) => readFrames(rest, [...frames, frame]),
  });

const assemble = (
  { opcode, fragments }: Fragments,
  frame: WebSocketFrame,
): readonly [Fragments, Option.Option<WebSocketFrame>] => {
  if (frame.opcode >= WEBSOCKET_OPCODES.close) return [{ opcode, fragments }, Option.some(frame)];

  const started = frame.opcode === WEBSOCKET_OPCODES.continuation ? opcode : frame.opcode;
  const collected = [...fragments, frame.payload];

  return frame.final
    ? [
        { opcode: WEBSOCKET_OPCODES.continuation, fragments: [] },
        Option.some({ final: true, opcode: started, payload: Buffer.concat(collected) }),
      ]
    : [{ opcode: started, fragments: collected }, Option.none()];
};

export const decodeWebSocketChunk = (
  decoder: WebSocketDecoder,
  chunk: Buffer,
): readonly [WebSocketDecoder, ReadonlyArray<WebSocketFrame>] => {
  const [frames, pending] = readFrames(Buffer.concat([decoder.pending, chunk]));
  const [assembled, messages] = Array.mapAccum(
    frames,
    { opcode: decoder.opcode, fragments: decoder.fragments },
    assemble,
  );

  return [{ ...assembled, pending }, Array.getSomes(messages)];
};

const lengthHeader = (length: number) => {
  if (length < SHORT_LENGTH_LIMIT) return [length];
  if (length < MEDIUM_LENGTH_LIMIT) return [MEDIUM_LENGTH_MARKER, length >> 8, length & BYTE];

  return [
    LONG_LENGTH_MARKER,
    ...Array.makeBy(LONG_LENGTH_BYTES, (index) =>
      Number((BigInt(length) >> BigInt(8 * (LONG_LENGTH_BYTES - 1 - index))) & BigInt(BYTE)),
    ),
  ];
};

export const encodeWebSocketFrame = (opcode: number, payload: Buffer) =>
  Buffer.concat([Buffer.from([FINAL_BIT | opcode, ...lengthHeader(payload.length)]), payload]);

export const closePayload = (code: number) => Buffer.from([code >> 8, code & BYTE]);

export const closeCodeOf = ({ payload }: WebSocketFrame) =>
  payload.length >= CLOSE_CODE_BYTES ? Option.some(payload.readUInt16BE(0)) : Option.none();

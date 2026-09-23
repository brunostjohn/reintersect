import type { TerminalCloseReason } from "./types.ts";
import {
  TERMINAL_CLOSE_CODES,
  type TerminalClientFrame,
  type TerminalDimensions,
  TerminalServerFrame,
} from "@reintersect/effect/codingTerminal";
import { Schema } from "effect";

const NORMAL_CLOSE_CODE = 1000;
const EXIT_REASON_PATTERN = /^exit:-?\d+$/u;

const encoder = new TextEncoder();

const CLOSE_REASONS_BY_CODE: ReadonlyMap<number, TerminalCloseReason> = new Map([
  [TERMINAL_CLOSE_CODES.protocolError, "protocol"],
  [TERMINAL_CLOSE_CODES.sandboxNotRunning, "sandbox_not_running"],
  [TERMINAL_CLOSE_CODES.sessionChanged, "session_changed"],
  [TERMINAL_CLOSE_CODES.leaseLost, "lease_lost"],
  [TERMINAL_CLOSE_CODES.upstreamUnavailable, "upstream_unavailable"],
  [TERMINAL_CLOSE_CODES.tabClosed, "tab_closed"],
  [TERMINAL_CLOSE_CODES.superseded, "superseded"],
  [TERMINAL_CLOSE_CODES.idle, "idle"],
  [TERMINAL_CLOSE_CODES.capacity, "capacity"],
]);

const encodeControl = (frame: TerminalClientFrame) => JSON.stringify(frame);

export const encodeStart = ({ cols, rows }: TerminalDimensions) =>
  encodeControl({ type: "start", cols, rows });

export const encodeResize = ({ cols, rows }: TerminalDimensions) =>
  encodeControl({ type: "resize", cols, rows });

export const encodePing = () => encodeControl({ type: "ping" });

export const encodeInput = (data: string) => encoder.encode(data);

export const encodeBinaryInput = (data: string) =>
  Uint8Array.from(data, (character) => character.charCodeAt(0));

export const decodeControlFrame = Schema.decodeUnknownEither(Schema.parseJson(TerminalServerFrame));

export const closeReasonOf = (code: number, reason: string) => {
  if (code === NORMAL_CLOSE_CODE && EXIT_REASON_PATTERN.test(reason)) return "exit";

  return CLOSE_REASONS_BY_CODE.get(code) ?? "transient";
};

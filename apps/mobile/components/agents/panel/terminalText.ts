import type { TaskOutputChunk } from "./types";
import { Array, Option, pipe } from "effect";

const ESCAPE = String.fromCharCode(27);
const BELL = String.fromCharCode(7);

const OSC_SEQUENCE = new RegExp(`${ESCAPE}\\][^${BELL}${ESCAPE}]*(?:${BELL}|${ESCAPE}\\\\)`, "g");
const CSI_SEQUENCE = new RegExp(`${ESCAPE}\\[[0-?]*[ -/]*[@-~]`, "g");
const SINGLE_ESCAPE = new RegExp(`${ESCAPE}[@-Z\\\\-_]`, "g");
const TRAILING_NEWLINES = /\n+$/u;
const TRAILING_RETURN = /\r$/u;

export const MAX_TERMINAL_LINES = 400;

const stripEscapes = (text: string) =>
  text.replace(OSC_SEQUENCE, "").replace(CSI_SEQUENCE, "").replace(SINGLE_ESCAPE, "");

const settleCarriageReturns = (line: string) =>
  Option.getOrElse(Array.last(line.replace(TRAILING_RETURN, "").split("\r")), () => "");

export const terminalText = (chunks: ReadonlyArray<TaskOutputChunk>) =>
  pipe(
    stripEscapes(chunks.map(({ content }) => content).join("")).replace(TRAILING_NEWLINES, ""),
    (text) => text.split("\n"),
    Array.map(settleCarriageReturns),
    Array.takeRight(MAX_TERMINAL_LINES),
    Array.join("\n"),
  );
